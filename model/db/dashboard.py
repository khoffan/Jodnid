"""รวมยอดสำหรับหน้าสรุปและ Flex รายวัน/รายเดือน"""

from datetime import datetime

from sqlmodel import Session, and_, desc, extract, select

from helper.logger import get_logger
from model.models import Categories, Transactions, UserBudget


class DBManagerDashboard:
    @staticmethod
    def get_dashboard_data(
        session: Session,
        user_id: str,
        type: str = "monthly",
        day: int = None,
        month: int = None,
        year: int = None,
    ):
        try:
            now = datetime.now()

            target_month = int(month) if month else now.month
            target_year = int(year) if year else now.year
            target_day = int(day) if day else now.day
            # สร้างเงื่อนไขพื้นฐาน (Filter by User)
            filters = [Transactions.user_id == user_id]

            if type == "daily":
                # --- Logic สำหรับรายวัน ---
                # กรองเฉพาะ วัน/เดือน/ปี ปัจจุบัน
                filters.append(extract("day", Transactions.transaction_date) == target_day)
                filters.append(extract("month", Transactions.transaction_date) == target_month)
                filters.append(extract("year", Transactions.transaction_date) == target_year)
            else:
                filters.append(extract("month", Transactions.transaction_date) == target_month)
                filters.append(extract("year", Transactions.transaction_date) == target_year)

            # 1. ดึงข้อมูล Transactions พร้อมหมวดหมู่ (เรียงลำดับใหม่ล่าสุดขึ้นก่อน)
            statement = (
                select(Transactions, Categories)
                .join(Categories, isouter=True)
                .where(and_(*filters))
                .order_by(Transactions.transaction_date.desc())  # เอาล่าสุดขึ้นก่อน
            )
            results = session.exec(statement).all()

            budget_statement = select(UserBudget).where(
                UserBudget.user_id == user_id,
                UserBudget.month == target_month,
                UserBudget.year == target_year,
            )
            budget_results = session.exec(budget_statement).all()
            total_budget = sum(budget.amount for budget in budget_results)
            remaining_budget = total_budget - sum(budget.current_spent for budget in budget_results)

            # 2. คำนวณยอดรวมและ Summary
            summary_by_cat = {}
            category_icons = {}
            total_amount = 0
            total_income = 0

            for tx, cat in results:
                # ยอดรวมและสรุปรายหมวดคือ "ยอดใช้จ่าย" รายรับแยกนับไว้ต่างหาก
                if tx.transaction_type != "expense":
                    total_income += tx.amount
                    continue
                cat_name = cat.name if cat else "ทั่วไป"
                summary_by_cat[cat_name] = summary_by_cat.get(cat_name, 0) + tx.amount
                category_icons[cat_name] = cat.icon if cat and cat.icon else "🏷️"
                total_amount += tx.amount

            return {
                "total_amount": total_amount,
                "summary": summary_by_cat,
                "category_icons": category_icons,
                "total_income": total_income,
                "total_budget": total_budget,
                "remaining_budget": remaining_budget,
                # จำนวนรายการทั้งหมดในช่วงนี้ — "transactions" ด้านล่างส่งแค่ 10 รายการล่าสุด
                "transaction_count": len(results),
                "transactions": [
                    {
                        "item": tx.item_name,
                        "amount": tx.amount,
                        "type": tx.transaction_type,
                        "date": tx.transaction_date.strftime(
                            "%H:%M" if type == "daily" else "%d/%m/%Y"
                        ),  # ถ้ารายวันโชว์เป็นเวลาแทน
                        "icon": cat.icon if cat else "✨",
                        "category": cat.name if cat else "ทั่วไป",
                    }
                    for tx, cat in results[:10]
                ],
            }
        except Exception as e:
            get_logger().error(
                module="db_dashboard",
                message=f"get_dashboard_data failed: {e}",
                user_id=user_id,
            )
            return {"total_amount": 0, "summary": {}, "transactions": []}

    @staticmethod
    def get_monthly_trend(
        session: Session, user_id: str, months: int = 6, now: datetime | None = None
    ) -> dict:
        """ยอดรับ/จ่ายย้อนหลัง N เดือน (เก่า→ใหม่) + รายจ่ายแยกหมวดแม่ สำหรับกราฟเทียบเดือน"""
        now = now or datetime.now()
        keys = []
        y, m = now.year, now.month
        for _ in range(months):
            keys.append((y, m))
            y, m = (y - 1, 12) if m == 1 else (y, m - 1)
        keys.reverse()
        start = datetime(keys[0][0], keys[0][1], 1)
        end = datetime(now.year + now.month // 12, now.month % 12 + 1, 1)

        rows = session.exec(
            select(Transactions, Categories)
            .join(Categories, Transactions.category_id == Categories.id, isouter=True)
            .where(
                Transactions.user_id == user_id,
                Transactions.transaction_date >= start,
                Transactions.transaction_date < end,
            )
        ).all()

        buckets = {k: {"expense": 0.0, "income": 0.0, "by_category": {}} for k in keys}
        parent_ids = set()
        for tx, cat in rows:
            b = buckets.get((tx.transaction_date.year, tx.transaction_date.month))
            if b is None:
                continue
            if tx.transaction_type == "income":
                b["income"] += tx.amount
                continue
            b["expense"] += tx.amount
            # หมวดลูกรวมขึ้นแม่ เหมือนการตัดงบ
            cid = (cat.parent_id or cat.id) if cat else None
            key = str(cid) if cid else "none"
            b["by_category"][key] = b["by_category"].get(key, 0.0) + tx.amount
            if cid:
                parent_ids.add(cid)

        cats = session.exec(select(Categories).where(Categories.id.in_(parent_ids))).all() if parent_ids else []
        return {
            "months": [
                {
                    "year": y,
                    "month": m,
                    "expense": round(b["expense"], 2),
                    "income": round(b["income"], 2),
                    "by_category": {k: round(v, 2) for k, v in b["by_category"].items()},
                }
                for (y, m), b in buckets.items()
            ],
            "categories": [{"id": str(c.id), "name": c.name, "icon": c.icon} for c in cats],
        }
