"""ช่องทางแจ้งเตือนกลางของ cron: มี Web Push → ส่ง Web Push, ไม่มี/ส่งไม่ถึง → LINE push (ช่วงเปลี่ยนผ่าน)"""

import json

from pywebpush import WebPushException, webpush
from sqlmodel import Session

from core.config_settings import settings
from helper.utils import LineUtils
from model.db import DBManagerPush


def send_web_push(sub, payload: dict) -> int:
    """ส่งไป 1 เครื่อง คืน HTTP status ของ push service (0 = ต่อไม่ได้)"""
    try:
        res = webpush(
            subscription_info={
                "endpoint": sub.endpoint,
                "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
            },
            data=json.dumps(payload, ensure_ascii=False),
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": settings.VAPID_SUBJECT},
            ttl=12 * 3600,
            timeout=10,
        )
        return res.status_code
    except WebPushException as e:
        return e.response.status_code if e.response is not None else 0
    except Exception:
        return 0


def notify_user(
    db: Session,
    user_id: str,
    *,
    title: str,
    body: str,
    url: str = "/add?webapp=true",
    line_content=None,
    alt_text: str | None = None,
) -> bool:
    """แจ้งเตือนผู้ใช้ 1 คน — line_content ใช้เฉพาะตอนตกไป LINE (เช่น Flex) ไม่ให้ = ใช้ title + body"""
    if settings.VAPID_PRIVATE_KEY:
        delivered = False
        for sub in DBManagerPush.get_subscriptions(db, user_id):
            status = send_web_push(sub, {"title": title, "body": body, "url": url})
            if status in (404, 410):  # เครื่องยกเลิก/ถอนแอปแล้ว
                DBManagerPush.delete_subscription(db, sub.endpoint)
            delivered = delivered or 200 <= status < 300
        if delivered:
            return True
    return LineUtils.send_push_notification(
        user_id, content=line_content or f"{title}\n\n{body}", alt_text=alt_text or title
    )
