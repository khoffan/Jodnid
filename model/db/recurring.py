"""รายการประจำ: เก็บแม่แบบ แล้ว cron จดผ่าน save_transaction (ตัด current_spent ให้เอง)"""

from datetime import datetime
from typing import Any, Dict, List

from sqlmodel import Session, select

from model.db.transactions import DBManagerTransactions
from model.models import RecurringTransaction


def _month_key(now: datetime) -> str:
    return f"{now.year}-{now.month:02d}"


class DBManagerRecurring:
    @staticmethod
    def list_recurring(session: Session, user_id: str) -> List[RecurringTransaction]:
        return list(
            session.exec(
                select(RecurringTransaction)
                .where(RecurringTransaction.user_id == user_id)
                .order_by(RecurringTransaction.day_of_month, RecurringTransaction.created_at)
            ).all()
        )

    @staticmethod
    def create_recurring(
        session: Session, user_id: str, data: Dict[str, Any], now: datetime | None = None
    ) -> RecurringTransaction:
        now = now or datetime.now()
        day = int(data["day_of_month"])
        row = RecurringTransaction(
            user_id=user_id,
            item_name=data["item_name"],
            amount=float(data["amount"]),
            category=data["category"],
            transaction_type="income" if data.get("type") == "income" else "expense",
            day_of_month=day,
            # วันที่เลยมาแล้วในเดือนนี้ → เริ่มเดือนหน้า ไม่จดย้อนหลังให้เองตอนสร้าง
            last_run=_month_key(now) if day < now.day else None,
        )
        session.add(row)
        session.commit()
        session.refresh(row)
        return row

    @staticmethod
    def delete_recurring(session: Session, user_id: str, recurring_id: str) -> bool:
        row = session.get(RecurringTransaction, recurring_id)
        if not row or row.user_id != user_id:
            return False
        session.delete(row)
        session.commit()
        return True

    @staticmethod
    def run_due(session: Session, now: datetime | None = None) -> List[RecurringTransaction]:
        """จดทุกแม่แบบที่ถึงวันแล้วและเดือนนี้ยังไม่จด คืนรายการที่จดสำเร็จ (cron เรียกวันละครั้ง)"""
        now = now or datetime.now()
        month = _month_key(now)
        due = session.exec(
            select(RecurringTransaction).where(RecurringTransaction.day_of_month <= now.day)
        ).all()
        done = []
        for row in due:
            if row.last_run == month:
                continue
            # ทำเครื่องหมายก่อนจด: cron ซ้อน/รันซ้ำจะไม่จดเบิ้ล ถ้าจดพังค่อยคืนค่า
            previous, row.last_run = row.last_run, month
            session.add(row)
            session.commit()
            result = DBManagerTransactions.confirm_and_save_transaction(
                session,
                user_id=row.user_id,
                items=[
                    {
                        "amount": row.amount,
                        "category": row.category,
                        "type": row.transaction_type,
                        "note": row.item_name,
                        "date": f"{month}-{row.day_of_month:02d}",
                        "is_actual_item": True,
                        "priority": False,
                        "source_type": "recurring",
                    }
                ],
            )
            if result:
                done.append(row)
            else:
                row.last_run = previous
                session.add(row)
                session.commit()
        return done
