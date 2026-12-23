"""subscription ของ Web Push (ต่อเบราว์เซอร์) — ส่งจริงอยู่ที่ helper/notify.py"""

from sqlmodel import Session, select

from model.models import PushSubscription


class DBManagerPush:
    @staticmethod
    def save_subscription(
        session: Session, user_id: str, endpoint: str, p256dh: str, auth: str
    ) -> tuple[PushSubscription, bool]:
        """คืน (subscription, เพิ่งเปิดใหม่ไหม) — True เมื่อเป็นเครื่องใหม่ของคนนี้
        (ใช้ตัดสินว่าจะส่งแจ้งเตือนต้อนรับ; กดเปิดซ้ำบนเครื่องเดิมได้ False)"""
        # endpoint เป็นของเบราว์เซอร์ ถ้าเครื่องนี้เคยผูกกับอีกบัญชี ให้ย้ายมาเป็นของคนที่ login อยู่
        sub = session.exec(
            select(PushSubscription).where(PushSubscription.endpoint == endpoint)
        ).first()
        is_new = sub is None or sub.user_id != user_id
        if not sub:
            sub = PushSubscription(user_id=user_id, endpoint=endpoint, p256dh=p256dh, auth=auth)
        sub.user_id, sub.p256dh, sub.auth = user_id, p256dh, auth
        session.add(sub)
        session.commit()
        session.refresh(sub)
        return sub, is_new

    @staticmethod
    def get_subscriptions(session: Session, user_id: str) -> list[PushSubscription]:
        return list(
            session.exec(select(PushSubscription).where(PushSubscription.user_id == user_id)).all()
        )

    @staticmethod
    def delete_subscription(session: Session, endpoint: str, user_id: str | None = None) -> bool:
        query = select(PushSubscription).where(PushSubscription.endpoint == endpoint)
        if user_id:
            query = query.where(PushSubscription.user_id == user_id)
        sub = session.exec(query).first()
        if not sub:
            return False
        session.delete(sub)
        session.commit()
        return True
