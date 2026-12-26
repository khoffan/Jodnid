"""คาดการณ์ยอดใช้จ่ายสิ้นเดือน และสรุปตัวเลขรายเดือนสำหรับให้ LLM เขียนคำแนะนำ"""

import calendar
import re
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from sqlmodel import Session, select

from model.models import Categories, Transactions, UserBudget

# รายการที่ยอดถึงเกณฑ์นี้ถือเป็นก้อนครั้งเดียว (ค่าเช่า ตั๋วเครื่องบิน) ไม่เอาไปคูณเป็นอัตรารายวัน
# วัดจาก prod 2026-11: ค่ามัธยฐานต่อรายการ 55 บาท, P99 ≈ 1,300 บาท
ONE_OFF_AMOUNT = 1000.0
# ย้อนหลังกี่วันเพื่อหาอัตราใช้จ่ายต่อวัน — 4 สัปดาห์เต็ม วันธรรมดา/วันหยุดจึงสมดุล
RATE_LOOKBACK_DAYS = 28
UNCATEGORIZED = "ทั่วไป"


def _month_range(month: int, year: int) -> tuple[datetime, datetime]:
    start = datetime(year, month, 1)
    return start, datetime(year + month // 12, month % 12 + 1, 1)


def _baht(amount: float) -> int:
    """ตัวเลขที่ส่งให้ LLM เป็นบาทเต็ม — ส่งทศนิยมไป มันจะพิมพ์ 4,425.95 ออกมาให้ผู้ใช้"""
    return int(round(amount))


def _normalize_item(name: str) -> str:
    """รวมชื่อที่ผู้ใช้พิมพ์ต่างกันนิดหน่อย เช่น "ค่าข้าว" / "ข้าว", "ค่าเซเว่น" / "เซเว่น" """
    text = re.sub(r"\s+", " ", (name or "").strip().lower())
    return re.sub(r"^ค่า\s*", "", text) or text


def _expense_rows(session: Session, user_id: str, start: datetime, end: datetime):
    """(amount, item_name, วันที่, parent category id หรือ None) ของรายจ่ายในช่วง [start, end)"""
    rows = session.exec(
        select(
            Transactions.amount,
            Transactions.item_name,
            Transactions.transaction_date,
            Categories.id,
            Categories.parent_id,
        )
        .join(Categories, Transactions.category_id == Categories.id, isouter=True)
        .where(
            Transactions.user_id == user_id,
            Transactions.transaction_type == "expense",
            Transactions.transaction_date >= start,
            Transactions.transaction_date < end,
        )
    ).all()
    # ตัดงบที่ parent category เสมอ — ให้ตรงกับ save_transaction / sync_user_budgets
    return [(float(a), name, when, parent_id or cat_id) for a, name, when, cat_id, parent_id in rows]


def _category_labels(session: Session, ids: List[int]) -> Dict[int, Categories]:
    if not ids:
        return {}
    cats = session.exec(select(Categories).where(Categories.id.in_(ids))).all()
    return {c.id: c for c in cats}


class DBManagerForecast:
    @staticmethod
    def get_month_forecast(
        session: Session, user_id: str, now: Optional[datetime] = None
    ) -> Dict[str, Any]:
        """
        คาดยอดสิ้นเดือนรายหมวด = ยอดเดือนนี้ถึงตอนนี้ + อัตรารายวัน × จำนวนวันที่เหลือ

        อัตรารายวันคิดจาก RATE_LOOKBACK_DAYS วันล่าสุด (หรือเท่าที่มีถ้าเพิ่งเริ่มใช้)
        และไม่นับรายการที่ยอด >= ONE_OFF_AMOUNT เพราะเป็นก้อนครั้งเดียว ไม่ได้เกิดทุกวัน
        ยอดใช้ไปคิดจาก Transactions จริง ไม่ใช่ `current_spent` (ซึ่งอาจเพี้ยนจนกว่า cron จะซ่อม)

        status ต่อหมวด: "over" เกินงบแล้ว / "at_risk" คาดว่าจะเกิน / "ok" / "no_budget"
        """
        now = now or datetime.now()
        month_start, next_month = _month_range(now.month, now.year)
        days_in_month = calendar.monthrange(now.year, now.month)[1]
        # วันนี้ยังไม่จบ แต่นับว่าใช้ไปแล้วตามที่จด → คาดเฉพาะวันที่เหลือหลังจากวันนี้
        days_left = days_in_month - now.day

        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        lookback_start = today_start - timedelta(days=RATE_LOOKBACK_DAYS - 1)
        tomorrow = today_start + timedelta(days=1)
        rows = _expense_rows(session, user_id, min(month_start, lookback_start), tomorrow)

        # ผู้ใช้ใหม่ที่มีประวัติไม่ถึง 28 วัน หารด้วยจำนวนวันที่มีจริง ไม่งั้นอัตราจะต่ำเกินจริง
        first_tx = session.exec(
            select(Transactions.transaction_date)
            .where(Transactions.user_id == user_id, Transactions.transaction_type == "expense")
            .order_by(Transactions.transaction_date)
            .limit(1)
        ).first()
        rate_days = RATE_LOOKBACK_DAYS
        if first_tx is not None:
            history_days = (today_start.date() - first_tx.date()).days + 1
            rate_days = max(1, min(RATE_LOOKBACK_DAYS, history_days))

        spent: Dict[Optional[int], float] = {}
        recent: Dict[Optional[int], float] = {}
        for amount, _name, when, cat_id in rows:
            if when >= month_start:
                spent[cat_id] = spent.get(cat_id, 0.0) + amount
            if when >= lookback_start and amount < ONE_OFF_AMOUNT:
                recent[cat_id] = recent.get(cat_id, 0.0) + amount

        budgets = {
            b.category_id: float(b.amount)
            for b in session.exec(
                select(UserBudget).where(
                    UserBudget.user_id == user_id,
                    UserBudget.month == now.month,
                    UserBudget.year == now.year,
                )
            ).all()
        }

        keys = set(spent) | set(recent) | set(budgets)
        labels = _category_labels(session, [k for k in keys if k is not None])
        categories = []
        for key in keys:
            cat = labels.get(key)
            cat_spent = round(spent.get(key, 0.0), 2)
            daily_rate = recent.get(key, 0.0) / rate_days
            projected = round(cat_spent + daily_rate * days_left, 2)
            budget = budgets.get(key)
            if budget is None:
                status = "no_budget"
            elif cat_spent > budget:
                status = "over"
            elif projected > budget:
                status = "at_risk"
            else:
                status = "ok"
            categories.append(
                {
                    "category_id": key,
                    "name": cat.name if cat else UNCATEGORIZED,
                    "icon": (cat.icon if cat else None) or "📊",
                    "spent": cat_spent,
                    "daily_rate": round(daily_rate, 2),
                    "projected": projected,
                    "budget": budget,
                    "status": status,
                }
            )
        categories.sort(key=lambda c: c["projected"], reverse=True)

        total_budget = sum(budgets.values())
        return {
            "month": now.month,
            "year": now.year,
            "days_in_month": days_in_month,
            "days_left": days_left,
            "rate_days": rate_days,
            "total_spent": round(sum(c["spent"] for c in categories), 2),
            "total_projected": round(sum(c["projected"] for c in categories), 2),
            "total_budget": total_budget or None,
            "categories": categories,
        }

    @staticmethod
    def get_users_with_budget(session: Session, month: int, year: int) -> List[str]:
        return list(
            session.exec(
                select(UserBudget.user_id)
                .where(UserBudget.month == month, UserBudget.year == year)
                .distinct()
            ).all()
        )

    @staticmethod
    def get_month_insight_stats(
        session: Session, user_id: str, month: int, year: int
    ) -> Dict[str, Any]:
        """ตัวเลขสรุปของเดือน (คำนวณที่นี่ทั้งหมด) เพื่อให้ LLM แค่เรียบเรียง ไม่ต้องคิดเลขเอง"""
        start, end = _month_range(month, year)
        prev_month, prev_year = (12, year - 1) if month == 1 else (month - 1, year)
        prev_start, _ = _month_range(prev_month, prev_year)
        rows = _expense_rows(session, user_id, prev_start, end)
        this_month = [r for r in rows if r[2] >= start]
        last_month = [r for r in rows if r[2] < start]

        budgets = {
            b.category_id: float(b.amount)
            for b in session.exec(
                select(UserBudget).where(
                    UserBudget.user_id == user_id,
                    UserBudget.month == month,
                    UserBudget.year == year,
                )
            ).all()
        }

        def by_category(items) -> Dict[Optional[int], float]:
            out: Dict[Optional[int], float] = {}
            for amount, _n, _w, cat_id in items:
                out[cat_id] = out.get(cat_id, 0.0) + amount
            return out

        cur, prev = by_category(this_month), by_category(last_month)
        labels = _category_labels(session, [k for k in set(cur) | set(budgets) if k is not None])
        categories = [
            {
                "name": labels[k].name if k in labels else UNCATEGORIZED,
                "spent": _baht(cur.get(k, 0.0)),
                "budget": budgets.get(k),
                "last_month": _baht(prev.get(k, 0.0)),
            }
            for k in set(cur) | set(budgets)
        ]
        categories.sort(key=lambda c: c["spent"], reverse=True)

        repeated: Dict[str, Dict[str, float]] = {}
        for amount, name, _w, _c in this_month:
            entry = repeated.setdefault(_normalize_item(name), {"count": 0, "total": 0.0})
            entry["count"] += 1
            entry["total"] += amount
        top_repeated = sorted(
            ({"item": k, "count": v["count"], "total": _baht(v["total"])}
             for k, v in repeated.items() if v["count"] >= 3),
            key=lambda x: x["total"],
            reverse=True,
        )[:5]

        largest = sorted(this_month, key=lambda r: r[0], reverse=True)[:3]
        return {
            "month": month,
            "year": year,
            "total_spent": _baht(sum(r[0] for r in this_month)),
            "last_month_total": _baht(sum(r[0] for r in last_month)),
            "transaction_count": len(this_month),
            "active_days": len({r[2].date() for r in this_month}),
            "total_budget": sum(budgets.values()) or None,
            "categories": categories,
            "top_repeated": top_repeated,
            "largest": [{"item": r[1], "amount": _baht(r[0])} for r in largest],
        }
