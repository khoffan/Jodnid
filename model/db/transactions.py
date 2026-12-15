"""บันทึก / ยืนยัน / ยกเลิก รายการรับ-จ่าย และไฟล์แนบ"""

import csv
import io
import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from sqlalchemy import case, update
from sqlmodel import Session, col, func, or_, select

from helper.logger import get_logger
from model.db.billable import select_billable_items
from model.db.categories import DBManagerCategories
from model.models import Attachments, Categories, Transactions, UserBudget


def _resolve_transaction_date(raw_date: Any, now: datetime) -> datetime:
    """แปลง `date` ที่ผู้ใช้กรอก (เช่น "2026-09-20" จากหน้า web) เป็น datetime

    ค่าว่าง / อ่านไม่ออก / อยู่ในอนาคต (เช่นปี พ.ศ. 2569) → ใช้เวลาปัจจุบัน
    ถ้ามาแค่วันที่ จะเติมเวลาปัจจุบันให้ เพื่อให้เรียงลำดับในวันเดียวกันได้
    """
    if not raw_date:
        return now
    try:
        text = str(raw_date).strip()
        parsed = datetime.fromisoformat(text)
        if len(text) == 10:
            parsed = datetime.combine(parsed.date(), now.time())
        parsed = parsed.replace(tzinfo=None)
    except (TypeError, ValueError):
        return now
    return now if parsed > now else parsed


class DBManagerTransactions:
    @staticmethod
    def undo_transaction(session: Session, user_id: str, undo_token: str):
        try:
            statement = select(Transactions).where(
                Transactions.user_id == user_id,
                Transactions.undo_token == undo_token,
            )
            transactions = session.exec(statement).all()
            if not transactions:
                return False

            budget_updates = {}
            for transaction in transactions:
                parent_id = None
                if transaction.category_id and transaction.category:
                    parent_id = (
                        transaction.category.parent_id
                        if transaction.category.parent_id
                        else transaction.category.id
                    )
                elif transaction.category_id:
                    parent_id = transaction.category_id

                # รายรับไม่เคยถูกตัดงบ จึงไม่ต้องคืนงบ
                if parent_id and transaction.transaction_type == "expense":
                    key = (
                        parent_id,
                        transaction.transaction_date.month,
                        transaction.transaction_date.year,
                    )
                    budget_updates[key] = budget_updates.get(key, 0.0) + transaction.amount

                session.delete(transaction)

            for (parent_id, month, year), amount_to_reduce in budget_updates.items():
                budget_statement = select(UserBudget).where(
                    UserBudget.user_id == user_id,
                    UserBudget.category_id == parent_id,
                    UserBudget.month == month,
                    UserBudget.year == year,
                )
                budget = session.exec(budget_statement).first()
                if budget:
                    DBManagerTransactions._add_spent(session, budget.id, -amount_to_reduce)

            session.commit()
            return True
        except Exception as e:
            get_logger().error(
                module="db_transactions",
                message=f"undo_transaction failed: {e}",
                user_id=user_id,
            )
            return False

    # บันทึกรายการเข้าตารางจริง + ตัดงบที่หมวดแม่
    @staticmethod
    def save_transaction(
        session: Session,
        user_id: str = None,
        edit: bool = False,
        items: List[Dict[str, Any]] = None,
        skip_confirm: bool = False,
        attachment_id: str = None,
        undo_token: str = None,
        grand_total: float = None,
    ):
        current_user_id = user_id

        # 1. ดึงหมวด "อื่นๆ" ของระบบ (Global Fallback)
        statement_other = select(Categories).where(
            Categories.name == "อื่นๆ",
            Categories.parent_id.is_(None),
            Categories.user_id.is_(None),  # 🔒 ดึงเฉพาะของส่วนกลางเท่านั้น
        )
        default_parent = session.exec(statement_other).first()
        if not default_parent:
            default_parent = Categories(name="อื่นๆ", icon="✨", user_id=None)
            session.add(default_parent)
            session.flush()

        total_amount = 0.0
        item_count = 0
        updated_budgets_info = []
        processed_parent_ids = set()
        now = datetime.now()
        batch_undo_token = undo_token or str(uuid.uuid4())

        raw_data = items

        # เผื่อผู้เรียกส่งก้อน dict เต็มๆ มาแทนที่จะแกะ transactions ออกมาก่อน
        if isinstance(raw_data, dict):
            if grand_total is None:
                grand_total = raw_data.get("grand_total")
            raw_data = raw_data.get("transactions", [])

        # ยึด grand_total เป็นตัวตัดสินว่าจะบวกยอด VAT ที่แยกบรรทัดหรือไม่ (ดู select_billable_items)
        billable_items, total_matched = select_billable_items(raw_data, grand_total)

        new_tx = None

        for item in billable_items:

            raw_cat_name = str(item.get("category", "อื่นๆ"))
            target_cat = DBManagerTransactions._find_category(session, raw_cat_name, current_user_id)
            # 3. ถ้า AI ดื้อหรือหลุดพิมพ์หมวดหมู่นอกเหนือจากที่สั่ง ให้หลุดเข้า "อื่นๆ" ของระบบ
            if not target_cat:
                target_cat = default_parent

            # หา Parent ID เพื่อใช้ตัดงบ (กรณีในอนาคตมี Sub-category)
            parent_id = target_cat.parent_id if target_cat.parent_id else target_cat.id

            # 4. บันทึก Transaction
            amount = float(item.get("amount", 0))
            # LLM ส่ง type เป็น "expense" / "tax" มา — มีแค่หน้า web ที่ส่ง "income" ได้
            tx_type = "income" if item.get("type") == "income" else "expense"
            tx_date = _resolve_transaction_date(item.get("date"), now)
            new_tx = Transactions(
                user_id=current_user_id,
                amount=amount,
                item_name=item.get("item") or item.get("receiver") or item.get("note") or "ไม่ระบุรายการ",
                transaction_type=tx_type,
                category_id=target_cat.id,
                transaction_date=tx_date,
                source_type=item.get("source_type", "text"),
                is_confirmed=not skip_confirm,
                attachment_id=attachment_id,
                undo_token=batch_undo_token,
            )
            session.add(new_tx)

            # 5. อัปเดต UserBudget (ตัดงบที่ Parent ของเดือนที่รายการเกิดจริง) — รายรับไม่ตัดงบ
            budget = None
            if tx_type == "expense":
                statement_b = select(UserBudget).where(
                    UserBudget.user_id == current_user_id,
                    UserBudget.category_id == parent_id,
                    UserBudget.month == tx_date.month,
                    UserBudget.year == tx_date.year,
                )
                budget = session.exec(statement_b).first()
            if budget:
                DBManagerTransactions._add_spent(session, budget.id, amount)
                processed_parent_ids.add(budget.id)

            total_amount += amount
            item_count += 1

        session.commit()

        # 6. ดึงข้อมูล Budget ที่อัปเดตแล้วส่งกลับ (หน้าเว็บเตือนหมวดที่เกินงบ)
        for b_id in processed_parent_ids:
            b = session.get(UserBudget, b_id)
            if b:
                updated_budgets_info.append(
                    {
                        "category_name": b.category.name,
                        "amount": b.amount,
                        "current_spent": b.current_spent,
                        "icon": b.category.icon,
                    }
                )

        return {
            "current_transaction_id": new_tx.id if new_tx else None,
            "undo_token": batch_undo_token,
            "count": item_count,
            "total": total_amount,
            "budgets": updated_budgets_info,
            # False = ผลรวมไม่ตรงกับ grand_total ที่อ่านได้จากสลิป ควรให้ผู้ใช้ตรวจสอบ
            "total_matched": total_matched,
        }

    @staticmethod
    def _find_category(session: Session, raw_name: str, user_id: str) -> Optional[Categories]:
        """หาหมวดจากชื่อที่ AI/หน้าเว็บส่งมา (ของส่วนกลาง + ของผู้ใช้คนนี้) — ไม่เจอคืน None"""
        raw_name = raw_name.strip()
        # AI ชอบส่ง "🍔 อาหารและเครื่องดื่ม" มา → เอาคำสุดท้ายหลังช่องว่างเป็นชื่อหมวด
        clean_name = raw_name.split(" ")[-1].strip() or "อื่นๆ"
        return session.exec(
            select(Categories).where(
                Categories.name == clean_name,
                or_(Categories.user_id.is_(None), Categories.user_id == user_id),
            )
        ).first()

    @staticmethod
    def recategorize_batch(
        session: Session, user_id: str, undo_token: str, categories: Dict[str, str]
    ) -> int:
        """ย้ายหมวดรายการในชุดที่บันทึกไปแล้ว (จัดหมวดเบื้องหลังของช่องพิมพ์เร็ว) คืนจำนวนที่ย้าย

        แตะเฉพาะรายการที่ยังอยู่หมวด "อื่นๆ" — ถ้าผู้ใช้แก้หมวดเองหรือกดเลิกทำไปก่อน AI ตอบ จะไม่ทับ
        ย้ายงบผ่าน `_adjust_budget` (คืนงบหมวดเดิม แล้วตัดหมวดใหม่)
        """
        rows = session.exec(
            select(Transactions, Categories)
            .join(Categories, Transactions.category_id == Categories.id)
            .where(Transactions.user_id == user_id, Transactions.undo_token == undo_token)
        ).all()
        moved = 0
        for tx, current in rows:
            raw = categories.get(tx.item_name)
            if raw is None or current.name != "อื่นๆ":
                continue
            target = DBManagerTransactions._find_category(session, raw, user_id)
            if not target or target.id == tx.category_id:
                continue
            DBManagerTransactions._adjust_budget(session, tx, -1)
            tx.category_id = target.id
            DBManagerTransactions._adjust_budget(session, tx, +1)
            session.add(tx)
            moved += 1
        session.commit()
        return moved

    @staticmethod
    def find_recent_scan_duplicate(
        session: Session, user_id: str, total: float, now: Optional[datetime] = None, days: int = 7
    ) -> Optional[Dict[str, Any]]:
        """ชุดรายการจากรูป (มีไฟล์แนบ) ที่ยอดรวมเท่ากับ `total` ภายใน `days` วันที่ผ่านมา — ไว้เตือนสลิปซ้ำ

        เทียบทั้งชุด (undo_token เดียวกัน) เพราะใบเสร็จหลายบรรทัดถูกแยกเป็นหลายแถว และส่วนลดถูกกระจายไปแล้ว
        ผลรวมของชุดจึงเท่ากับยอดสุทธิของใบ — เป็นแค่คำเตือน จ่ายยอดเท่ากันซ้ำได้จริง ไม่บล็อกการบันทึก
        """
        if not total or total <= 0:
            return None
        since = (now or datetime.now()) - timedelta(days=days)
        batch_total = func.sum(Transactions.amount)
        row = session.exec(
            select(
                func.min(Transactions.item_name),
                func.count(),
                batch_total,
                func.max(Transactions.transaction_date),
            )
            .where(
                Transactions.user_id == user_id,
                col(Transactions.attachment_id).is_not(None),
                col(Transactions.undo_token).is_not(None),
                Transactions.transaction_date >= since,
            )
            .group_by(Transactions.undo_token)
            .having(func.abs(batch_total - total) < 0.01)
            .order_by(func.max(Transactions.transaction_date).desc())
        ).first()
        if not row:
            return None
        item_name, count, amount, date = row
        return {"item_name": item_name, "count": count, "total": round(amount, 2), "date": date}

    @staticmethod
    def get_batch_categories(
        session: Session, user_id: str, undo_token: str
    ) -> List[Dict[str, Any]]:
        """หมวดปัจจุบันของรายการในชุดเดียวกัน — หน้าเว็บถามซ้ำเพื่ออัปเดต badge หลัง AI จัดหมวดเสร็จ"""
        rows = session.exec(
            select(Transactions, Categories)
            .join(Categories, Transactions.category_id == Categories.id)
            .where(Transactions.user_id == user_id, Transactions.undo_token == undo_token)
        ).all()
        return [
            {
                "item_name": tx.item_name,
                "category_name": cat.name,
                "category_icon": cat.icon or "🏷️",
            }
            for tx, cat in rows
        ]

    # --- 3. จุดเข้าที่ route/รายการประจำเรียก (กันไม่ให้ exception หลุดไปถึงผู้ใช้) ---
    @staticmethod
    def confirm_and_save_transaction(
        session: Session,
        user_id: str = None,
        edit: bool = False,
        items: List[Dict[str, Any]] = None,
        attachment_id: str = None,
        skip_confirm: bool = False,
        undo_token: str = None,
        grand_total: float = None,
    ):
        try:
            if items is None:
                return False
            return DBManagerTransactions.save_transaction(
                session=session,
                user_id=user_id,
                edit=edit,
                items=items,
                skip_confirm=skip_confirm,
                attachment_id=attachment_id,
                undo_token=undo_token,
                grand_total=grand_total,
            )
        except Exception as e:
            get_logger().error(
                module="db_transactions",
                message=f"confirm_and_save_transaction failed: {e}",
                user_id=user_id,
            )
            return False

    @staticmethod
    def create_attachment_record(
        session: Session, user_id: str, file_path: str, file_type: str = "image/jpeg"
    ):
        try:
            new_attachment = Attachments(
                id=str(uuid.uuid4()),
                user_id=user_id,
                file_path=file_path,  # ควรเป็น Relative Path
                file_type=file_type,
            )
            session.add(new_attachment)
            session.commit()
            session.refresh(new_attachment)
            return new_attachment.id
        except Exception as e:
            get_logger().error(
                module="db_transactions",
                message=f"create_attachment_record failed: {e}",
                user_id=user_id,
            )
            return None

    @staticmethod
    def owns_attachment(session: Session, attachment_id: str, user_id: str) -> bool:
        """attachment_id ที่ client ส่งมาต้องเป็นรูปของผู้ใช้คนนั้นเอง"""
        attachment = session.get(Attachments, attachment_id)
        return attachment is not None and attachment.user_id == user_id

    @staticmethod
    def _adjust_budget(session: Session, tx: Transactions, sign: int) -> None:
        """ปรับ `current_spent` ตามรายการนี้: sign=+1 ตัดงบ, -1 คืนงบ (ไม่ต่ำกว่า 0)

        ตัดที่หมวดแม่ของเดือนที่รายการเกิดจริง เหมือนตอนบันทึก — รายรับ/ไม่มีหมวด ไม่แตะงบ
        """
        if tx.transaction_type != "expense" or not tx.category_id:
            return
        category = session.get(Categories, tx.category_id)
        if not category:
            return
        budget = session.exec(
            select(UserBudget).where(
                UserBudget.user_id == tx.user_id,
                UserBudget.category_id == (category.parent_id or category.id),
                UserBudget.month == tx.transaction_date.month,
                UserBudget.year == tx.transaction_date.year,
            )
        ).first()
        if budget:
            DBManagerTransactions._add_spent(session, budget.id, sign * tx.amount)

    @staticmethod
    def _add_spent(session: Session, budget_id: int, delta: float) -> None:
        """บวก/ลบ `current_spent` ใน DB ตรงๆ (ไม่ต่ำกว่า 0)

        ห้ามอ่านค่ามาบวกใน Python แล้วเขียนกลับ — route เป็น def รันขนานใน threadpool
        บันทึกพร้อมกันสองคำขอจะเขียนทับกันจนยอดหาย (lost update)
        """
        new_spent = UserBudget.current_spent + delta
        session.execute(
            update(UserBudget)
            .where(UserBudget.id == budget_id)
            .values(current_spent=case((new_spent < 0, 0.0), else_=new_spent))
            .execution_options(synchronize_session=False)
        )

    @staticmethod
    def _transaction_view(tx: Transactions, category: Optional[Categories]) -> Dict[str, Any]:
        return {
            "id": tx.id,
            "item_name": tx.item_name,
            "amount": tx.amount,
            "transaction_type": tx.transaction_type,
            "transaction_date": tx.transaction_date.isoformat(),
            "source_type": tx.source_type,
            "category_id": tx.category_id,
            "category_name": category.name if category else "ไม่มีหมวดหมู่",
            "category_icon": category.icon if category and category.icon else "🏷️",
        }

    @staticmethod
    def get_user_transactions(
        session: Session,
        user_id: str,
        month: int,
        year: int,
        category_id: Optional[int] = None,
        limit: Optional[int] = 50,
        offset: int = 0,
        q: Optional[str] = None,
        min_amount: Optional[float] = None,
        max_amount: Optional[float] = None,
        all_time: bool = False,
    ) -> Dict[str, Any]:
        """ประวัติรายการของผู้ใช้ในเดือนหนึ่ง (ใหม่สุดก่อน) + จำนวนทั้งหมด + ยอดรับ/จ่ายของทั้งเดือน

        ใช้ outer join เพื่อไม่ให้รายการที่ไม่มีหมวดหายไป และกรองหมวดแม่แล้วรวมหมวดลูกด้วย
        ค้นหา: `q` ตรงกับชื่อรายการหรือชื่อหมวด, ช่วงยอด, `all_time` = ไม่จำกัดเดือน
        """
        filters = [Transactions.user_id == user_id]
        if not all_time:
            month_start = datetime(year, month, 1)
            next_month = datetime(year + month // 12, month % 12 + 1, 1)
            filters += [
                Transactions.transaction_date >= month_start,
                Transactions.transaction_date < next_month,
            ]
        if q:
            filters.append(
                or_(
                    col(Transactions.item_name).contains(q, autoescape=True),
                    col(Categories.name).contains(q, autoescape=True),
                )
            )
        if min_amount is not None:
            filters.append(Transactions.amount >= min_amount)
        if max_amount is not None:
            filters.append(Transactions.amount <= max_amount)
        if category_id is not None:
            filters.append(
                or_(Transactions.category_id == category_id, Categories.parent_id == category_id)
            )

        def base(*columns):
            return (
                select(*columns)
                .select_from(Transactions)
                .join(Categories, Transactions.category_id == Categories.id, isouter=True)
                .where(*filters)
            )

        total = session.exec(base(func.count(Transactions.id))).one()
        totals = {"income": 0.0, "expense": 0.0}
        for tx_type, amount in session.exec(
            base(Transactions.transaction_type, func.sum(Transactions.amount)).group_by(
                Transactions.transaction_type
            )
        ).all():
            totals["income" if tx_type == "income" else "expense"] += float(amount or 0)

        statement = base(Transactions, Categories).order_by(
            Transactions.transaction_date.desc(), Transactions.id
        )
        if limit is not None:
            statement = statement.limit(limit).offset(offset)
        items = [
            DBManagerTransactions._transaction_view(tx, cat)
            for tx, cat in session.exec(statement).all()
        ]
        return {"items": items, "total": total, "totals": totals}

    @staticmethod
    def update_user_transaction(
        session: Session, user_id: str, transaction_id: str, changes: Dict[str, Any]
    ) -> Dict[str, Any]:
        """แก้รายการของผู้ใช้ (`amount`, `item_name`, `category_id`, `type`, `date`) แล้วย้ายยอดงบตาม"""
        tx = session.get(Transactions, transaction_id)
        if not tx or tx.user_id != user_id:
            return {"success": False, "message": "ไม่พบรายการนี้"}

        amount = tx.amount
        if "amount" in changes:
            try:
                amount = float(changes["amount"])
            except (TypeError, ValueError):
                amount = 0.0
            if amount <= 0:
                return {"success": False, "message": "จำนวนเงินต้องมากกว่า 0"}

        category_id = changes.get("category_id", tx.category_id)
        if category_id is not None and not DBManagerCategories.can_use_category(
            session, category_id, user_id
        ):
            return {"success": False, "message": "ไม่สามารถใช้หมวดหมู่นี้ได้"}

        tx_type = changes.get("type", tx.transaction_type)
        if tx_type not in ("income", "expense"):
            return {"success": False, "message": "ประเภทรายการไม่ถูกต้อง"}

        item_name = str(changes.get("item_name", tx.item_name) or "").strip()
        if not item_name:
            return {"success": False, "message": "กรุณาระบุชื่อรายการ"}

        # คืนงบตามค่าเดิมก่อน แล้วค่อยตัดตามค่าใหม่ — ครอบคลุมทั้งเปลี่ยนจำนวน/หมวด/ชนิด/เดือน
        DBManagerTransactions._adjust_budget(session, tx, -1)
        tx.amount = amount
        tx.category_id = category_id
        tx.transaction_type = tx_type
        tx.item_name = item_name
        if changes.get("date"):
            new_date = _resolve_transaction_date(changes["date"], datetime.now())
            # หน้าเว็บส่งวันที่มาทุกครั้ง — ถ้าวันเดิม คงเวลาเดิมไว้ ไม่ให้แก้ชื่อแล้วลำดับรายการเปลี่ยน
            if new_date.date() != tx.transaction_date.date():
                tx.transaction_date = new_date
        DBManagerTransactions._adjust_budget(session, tx, +1)
        session.add(tx)
        session.commit()
        session.refresh(tx)
        category = session.get(Categories, tx.category_id) if tx.category_id else None
        return {"success": True, "data": DBManagerTransactions._transaction_view(tx, category)}

    @staticmethod
    def delete_user_transaction(
        session: Session, user_id: str, transaction_id: str
    ) -> Dict[str, Any]:
        """ลบรายการของผู้ใช้หนึ่งรายการ และคืนยอดงบที่เคยตัดไป"""
        tx = session.get(Transactions, transaction_id)
        if not tx or tx.user_id != user_id:
            return {"success": False, "message": "ไม่พบรายการนี้"}
        DBManagerTransactions._adjust_budget(session, tx, -1)
        session.delete(tx)
        session.commit()
        return {"success": True, "message": "ลบรายการแล้ว"}

    @staticmethod
    def export_user_transactions_csv(
        session: Session, user_id: str, month: int, year: int, category_id: Optional[int] = None
    ) -> str:
        """CSV ของเดือน (ตามหมวดที่กรอง) — ขึ้นต้นด้วย BOM ให้ Excel เปิดภาษาไทยได้ถูกต้อง"""

        def cell(value: str) -> str:
            # ข้อความที่ขึ้นต้นด้วย = + - @ จะถูก Excel ตีความเป็นสูตร (ชื่อรายการมาจากผู้ใช้/OCR)
            return f"'{value}" if value[:1] in ("=", "+", "-", "@", "\t", "\r") else value

        page = DBManagerTransactions.get_user_transactions(
            session, user_id, month, year, category_id=category_id, limit=None
        )
        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow(["วันที่", "รายการ", "หมวดหมู่", "ประเภท", "จำนวนเงิน"])
        for item in reversed(page["items"]):  # เก่าไปใหม่ อ่านเป็นสมุดบัญชีได้
            writer.writerow(
                [
                    item["transaction_date"][:16].replace("T", " "),
                    cell(item["item_name"]),
                    cell(item["category_name"]),
                    "รายรับ" if item["transaction_type"] == "income" else "รายจ่าย",
                    f"{item['amount']:.2f}",
                ]
            )
        return "\ufeff" + buffer.getvalue()

    @staticmethod
    def get_transaction_by_id(session: Session, transaction_id: str):
        try:
            statement = select(Transactions).where(Transactions.id == transaction_id)
            return session.exec(statement).first()
        except Exception as e:
            get_logger().error(
                module="db_transactions",
                message=f"get_transaction_by_id failed: {e}",
            )
            return None
