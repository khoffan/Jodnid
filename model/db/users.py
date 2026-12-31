"""จัดการข้อมูลผู้ใช้และสถานะ onboarding"""

import hashlib
import secrets
from datetime import datetime, timedelta
from typing import Any, Dict

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, delete, desc, func, or_, select

from helper.logger import get_logger
from model.models import (
    Attachments,
    Categories,
    CategoryMapping,
    LoginHandoff,
    Notification,
    PushSubscription,
    RecurringTransaction,
    ScanJob,
    SystemLog,
    TempTransactions,
    Transactions,
    UserBudget,
    Users,
    WebSession,
)


WEB_SESSION_DAYS = 30
HANDOFF_MINUTES = 10
HANDOFF_PREFIX = "h."
# ผู้ใช้ที่ไม่มีรายการเลยในกี่วัน นับว่า "ไม่ใช้งาน" (ตัวกรองหน้า Users ของ admin)
INACTIVE_DAYS = 14


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class DBManagerUsers:
    @staticmethod
    def search_users(
        session: Session,
        search: str = None,
        limit: int = 50,
        offset: int = 0,
        segment: str = None,
    ):
        """ค้นหาผู้ใช้แบบแบ่งหน้า สำหรับหน้าจัดการผู้ใช้ใน admin console

        `segment`: `not_onboarded` / `no_push` (ไม่มีเครื่องที่เปิดแจ้งเตือน) /
        `inactive` (ไม่มีรายการใน INACTIVE_DAYS วัน) — `counts` คืนจำนวนของทุกตัวกรองไว้ทำป้าย"""
        limit = max(1, min(limit, 200))
        now = datetime.now()
        filters = {
            "not_onboarded": Users.is_onboarded == False,  # noqa: E712
            "no_push": ~select(PushSubscription.id)
            .where(PushSubscription.user_id == Users.line_user_id)
            .exists(),
            "inactive": ~select(Transactions.id)
            .where(
                Transactions.user_id == Users.line_user_id,
                Transactions.transaction_date >= now - timedelta(days=INACTIVE_DAYS),
            )
            .exists(),
        }
        conditions = []
        if segment in filters:
            conditions.append(filters[segment])
        if search:
            conditions.append(
                or_(
                    col(Users.display_name).contains(search),
                    col(Users.line_user_id).contains(search),
                    col(Users.email).contains(search),
                )
            )

        count_statement = select(func.count()).select_from(Users)
        statement = select(Users).order_by(desc(Users.created_at))
        for condition in conditions:
            count_statement = count_statement.where(condition)
            statement = statement.where(condition)

        total = session.exec(count_statement).one()
        users = session.exec(statement.offset(offset).limit(limit)).all()

        # ตัวเลขต่อคนของหน้านี้ — query ละครั้งแบบ group by ไม่ยิงทีละคน
        ids = [user.line_user_id for user in users]
        month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        push = dict(
            session.exec(
                select(PushSubscription.user_id, func.count())
                .where(col(PushSubscription.user_id).in_(ids))
                .group_by(PushSubscription.user_id)
            ).all()
        ) if ids else {}
        tx_month = dict(
            session.exec(
                select(Transactions.user_id, func.count())
                .where(
                    col(Transactions.user_id).in_(ids),
                    Transactions.transaction_date >= month_start,
                )
                .group_by(Transactions.user_id)
            ).all()
        ) if ids else {}
        last_active = dict(
            session.exec(
                select(Transactions.user_id, func.max(Transactions.transaction_date))
                .where(col(Transactions.user_id).in_(ids))
                .group_by(Transactions.user_id)
            ).all()
        ) if ids else {}

        counts = {"all": session.exec(select(func.count()).select_from(Users)).one()}
        for key, condition in filters.items():
            counts[key] = session.exec(select(func.count()).select_from(Users).where(condition)).one()

        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "counts": counts,
            "items": [
                {
                    **user.dict(),
                    "push_devices": push.get(user.line_user_id, 0),
                    "tx_this_month": tx_month.get(user.line_user_id, 0),
                    "last_active": last_active.get(user.line_user_id),
                }
                for user in users
            ],
        }

    @staticmethod
    def get_user(session: Session, line_user_id: str) -> Users | None:
        return session.get(Users, line_user_id)

    @staticmethod
    def get_or_create_user(session: Session, line_user_id: str, profile: Dict = None) -> Users:
        display_name = profile["display_name"] if profile else "Unknown User"

        user = session.get(Users, line_user_id)

        if not user:
            # กรณี User ใหม่: สร้าง Record ใหม่
            user = Users(
                line_user_id=line_user_id,
                display_name=display_name,
                email=profile.get("email") if profile else None,
                picture_url=profile.get("picture_url") if profile else None,
            )
            session.add(user)
            try:
                session.commit()
            except IntegrityError:
                # อีกคำขอ (login ซ้อนกันครั้งแรก) สร้างผู้ใช้คนนี้ไปก่อนแล้ว
                session.rollback()
                user = session.get(Users, line_user_id)
        else:
            # กรณี User เก่า: เช็คว่าต้องอัปเดตชื่อไหม (ป้องกันค่า null หรือชื่อเก่า)
            if user.display_name != display_name:
                user.display_name = display_name
            if profile.get("email") and user.email != profile.get("email"):
                user.email = profile.get("email")
            if profile.get("picture_url") and user.picture_url != profile.get("picture_url"):
                user.picture_url = profile.get("picture_url")

        session.commit()
        session.refresh(user)
        return user

    @staticmethod
    def update_user_config(
        session: Session, line_user_id: str, update_data: Dict[str, Any]
    ) -> bool:
        try:
            # 1. ดึงข้อมูลปัจจุบันของผู้ใช้จาก Database
            user = session.get(Users, line_user_id)

            if not user:
                return False

            # 🛡️ Whitelist: เฉพาะฟิลด์ในโมเดล Users ที่เราอนุญาตให้สลับค่าแบบ PATCH ได้
            allowed_fields = {"display_name", "email", "picture_url"}

            # 2. ตรวจสอบและวนลูปอัปเดตค่าที่ส่งมาจากชิ้นงานฝั่ง Webhook
            has_changes = False
            for key, value in update_data.items():
                if key in allowed_fields:
                    # เช็คว่าค่าใหม่ต่างจากค่าเดิมใน DB ไหม ป้องกันการสั่ง Update ซ้ำโดยไม่จำเป็น
                    if getattr(user, key) != value:
                        setattr(user, key, value)
                        has_changes = True

            # 3. สั่ง Commit เฉพาะเมื่อตรวจสอบพบข้อมูลเปลี่ยนแปลงจริง
            if has_changes:
                session.add(user)
                session.commit()

            return True

        except Exception as e:
            get_logger().error(
                module="db_users",
                message=f"update_user_config failed: {e}",
                user_id=line_user_id,
            )
            return False

    @staticmethod
    def set_user_onboarded(session: Session, line_user_id: str) -> bool:
        try:
            user = session.get(Users, line_user_id)

            if not user:
                return False

            # ถ้า onboarded แล้ว ไม่ต้องเขียน DB ซ้ำ
            if user.is_onboarded:
                return True

            user.is_onboarded = True
            session.add(user)
            session.commit()
            return True

        except Exception as e:
            get_logger().error(
                module="db_users",
                message=f"set_user_onboarded failed: {e}",
                user_id=line_user_id,
            )
            return False

    @staticmethod
    def get_user_onboarding_status(session: Session, line_user_id: str) -> Dict[str, Any]:
        try:
            user = session.get(Users, line_user_id)
            if not user:
                return {"success": False, "message": "User not found", "is_onboarded": False}

            return {"success": True, "is_onboarded": bool(user.is_onboarded)}
        except Exception as e:
            get_logger().error(
                module="db_users",
                message=f"get_user_onboarding_status failed: {e}",
                user_id=line_user_id,
            )
            return {
                "success": False,
                "message": "Failed to get onboarding status",
                "is_onboarded": False,
            }

    # --- session ของเว็บ: token สุ่มอยู่ใน cookie, DB เก็บแค่ sha256 → DB หลุดก็เอาไป login ไม่ได้ ---
    @staticmethod
    def create_web_session(session: Session, line_user_id: str) -> str:
        token = secrets.token_urlsafe(32)
        session.add(
            WebSession(
                token_hash=_hash_token(token),
                user_id=line_user_id,
                expires_at=datetime.utcnow() + timedelta(days=WEB_SESSION_DAYS),
            )
        )
        session.commit()
        return token

    @staticmethod
    def get_web_session_user(session: Session, token: str) -> str | None:
        row = session.get(WebSession, _hash_token(token))
        if not row:
            return None
        if row.expires_at < datetime.utcnow():
            session.delete(row)
            session.commit()
            return None
        return row.user_id

    # --- ส่งต่อ login เข้า PWA (ดู LoginHandoff) ---
    @staticmethod
    def start_login_handoff(session: Session) -> dict:
        now = datetime.utcnow()
        session.exec(delete(LoginHandoff).where(LoginHandoff.expires_at < now))
        handoff_id = secrets.token_urlsafe(16)
        claim_token = secrets.token_urlsafe(32)
        code = f"{secrets.randbelow(10000):04d}"
        session.add(
            LoginHandoff(
                id=handoff_id,
                claim_hash=_hash_token(claim_token),
                code=code,
                expires_at=now + timedelta(minutes=HANDOFF_MINUTES),
            )
        )
        session.commit()
        # รหัสอยู่ใน state ด้วย ให้หน้า callback ใน Safari แสดงให้ผู้ใช้เทียบกับในแอปได้
        return {
            "state": f"{HANDOFF_PREFIX}{handoff_id}.{code}",
            "claim_token": claim_token,
            "code": code,
        }

    @staticmethod
    def approve_login_handoff(session: Session, state: str, line_user_id: str) -> bool:
        """ผูกผู้ใช้ที่เพิ่ง login ใน Safari เข้ากับคำขอ — ใช้ได้ครั้งเดียว และรหัสต้องตรง"""
        handoff_id, _, code = state.removeprefix(HANDOFF_PREFIX).partition(".")
        row = session.get(LoginHandoff, handoff_id)
        if (
            not row
            or row.user_id
            or row.expires_at < datetime.utcnow()
            or not secrets.compare_digest(row.code, code)
        ):
            return False
        row.user_id = line_user_id
        session.add(row)
        session.commit()
        return True

    @staticmethod
    def claim_login_handoff(
        session: Session, state: str, claim_token: str
    ) -> tuple[str, str | None]:
        """คืน ("ok", user_id) / ("pending", None) ยังไม่ยืนยันใน Safari / ("gone", None) หมดอายุหรือไม่มี"""
        handoff_id = state.removeprefix(HANDOFF_PREFIX).partition(".")[0]
        row = session.get(LoginHandoff, handoff_id)
        if not row or not secrets.compare_digest(row.claim_hash, _hash_token(claim_token)):
            return "gone", None
        if row.expires_at < datetime.utcnow():
            session.delete(row)
            session.commit()
            return "gone", None
        if not row.user_id:
            return "pending", None
        user_id = row.user_id
        session.delete(row)
        session.commit()
        return "ok", user_id

    @staticmethod
    def delete_web_session(session: Session, token: str) -> None:
        row = session.get(WebSession, _hash_token(token))
        if row:
            session.delete(row)
            session.commit()

    @staticmethod
    def delete_user_account(session: Session, line_user_id: str) -> Dict[str, int] | None:
        """ลบบัญชีและข้อมูลทั้งหมดของผู้ใช้ใน transaction เดียว (ผู้ใช้กดลบเองจากหน้าบัญชี)

        คืนจำนวนแถวที่ลบต่อตาราง หรือ None ถ้าไม่พบผู้ใช้ / ลบไม่สำเร็จ (rollback ทั้งหมด)
        รูปใบเสร็จบน Cloudinary / uploads ไม่ได้ลบตรงนี้
        — ผู้เรียกสั่ง Utilities.delete_user_images ต่อ
        ลำดับสำคัญ: ลบตารางลูกก่อนตารางที่ถูกอ้างถึง (ไม่มี ON DELETE CASCADE ใน DB)
        """
        try:
            if not session.get(Users, line_user_id):
                return None

            user_category_ids = session.exec(
                select(Categories.id).where(Categories.user_id == line_user_id)
            ).all()

            def wipe(model, *where) -> int:
                return session.exec(delete(model).where(*where)).rowcount or 0

            counts: Dict[str, int] = {}
            # รายการอ้าง attachment + หมวด → ลบก่อน
            counts["transactions"] = wipe(Transactions, Transactions.user_id == line_user_id)
            counts["temp_transactions"] = wipe(
                TempTransactions, TempTransactions.user_id == line_user_id
            )
            # งานสแกนอ้าง attachment → ลบก่อน Attachments
            counts["scan_jobs"] = wipe(ScanJob, ScanJob.user_id == line_user_id)
            counts["attachments"] = wipe(Attachments, Attachments.user_id == line_user_id)
            counts["budgets"] = wipe(UserBudget, UserBudget.user_id == line_user_id)
            counts["recurring"] = wipe(
                RecurringTransaction, RecurringTransaction.user_id == line_user_id
            )
            if user_category_ids:
                wipe(CategoryMapping, col(CategoryMapping.category_id).in_(user_category_ids))
                # หมวดลูกอ้าง parent_id → ลบลูกก่อนแม่
                wipe(
                    Categories,
                    Categories.user_id == line_user_id,
                    col(Categories.parent_id).is_not(None),
                )
            counts["categories"] = len(user_category_ids)
            wipe(Categories, Categories.user_id == line_user_id)
            counts["push_subscriptions"] = wipe(
                PushSubscription, PushSubscription.user_id == line_user_id
            )
            counts["notifications"] = wipe(Notification, Notification.user_id == line_user_id)
            wipe(WebSession, WebSession.user_id == line_user_id)
            wipe(LoginHandoff, LoginHandoff.user_id == line_user_id)
            # log มีข้อความที่ OCR อ่านได้จากใบเสร็จ → เป็นข้อมูลของผู้ใช้ ลบด้วย
            counts["logs"] = wipe(SystemLog, SystemLog.user_id == line_user_id)
            wipe(Users, Users.line_user_id == line_user_id)

            session.commit()
            return counts
        except Exception as e:
            session.rollback()
            # rollback แล้ว บัญชียังอยู่ครบ → ใส่ user_id ได้ ไว้ให้ admin ตามแก้
            get_logger().error(
                module="account_delete",
                message=f"delete_user_account failed: {e}",
                user_id=line_user_id,
            )
            return None

