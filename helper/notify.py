"""ช่องทางแจ้งเตือนกลางของ cron: Web Push ไปทุกเครื่องที่ผู้ใช้เปิดแจ้งเตือนไว้"""

import json
import time
from types import SimpleNamespace

from pywebpush import WebPushException, webpush
from sqlmodel import Session

from core.config_settings import settings
from helper.logger import get_logger
from model.db import DBManagerPush

# cron วนส่งทุกคน — ถ้า VAPID ตั้งผิดจะพังทุกเครื่อง
# จึง log สาเหตุเดียวกันได้ไม่เกิน 1 ครั้งต่อช่วงนี้
PUSH_ERROR_LOG_INTERVAL_SECONDS = 600
_push_error_logged_at: dict[str, float] = {}


def _log_push_failure(key: str, message: str, exc: Exception) -> None:
    now = time.monotonic()
    last = _push_error_logged_at.get(key)
    if last is not None and now - last < PUSH_ERROR_LOG_INTERVAL_SECONDS:
        return
    _push_error_logged_at[key] = now
    get_logger().error(module="web_push", message=message[:500], payload={"key": key}, exc=exc)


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
        code = e.response.status_code if e.response is not None else 0
        # 404/410 = เครื่องยกเลิกแจ้งเตือนไปแล้ว เป็นเรื่องปกติ ผู้เรียกลบ subscription ให้เอง
        if code not in (404, 410):
            _log_push_failure(f"status_{code}", f"web push failed ({code}): {e}", e)
        return code
    except Exception as e:
        _log_push_failure(type(e).__name__, f"web push error: {type(e).__name__}: {e}", e)
        return 0


# ส่งครั้งเดียวตอนผู้ใช้เพิ่งเปิดแจ้งเตือนบนเครื่องใหม่ — ทักทาย + ยืนยันว่าแจ้งเตือนใช้ได้จริง
# ข้อความต้องตรงกับที่ cron ส่งจริง (api_cron_v1.py) ห้ามสัญญาแจ้งเตือนที่ไม่มี
WELCOME_PUSH = {
    "title": "🎉 เปิดแจ้งเตือนจดนิดแล้ว",
    "body": "จะเตือนตอนเย็นถ้าวันนั้นยังไม่ได้จด และบอกเมื่องบใกล้เกินก่อนสิ้นเดือน",
    "url": "/add?webapp=true",
}


def send_welcome_push(endpoint: str, p256dh: str, auth: str) -> int:
    """แจ้งเตือนต้อนรับไปเครื่องเดียว (เรียกจาก BackgroundTasks — session ของ request ปิดไปแล้ว
    จึงรับค่าเป็น str ไม่รับ object จาก DB)"""
    if not settings.VAPID_PRIVATE_KEY:
        return 0
    sub = SimpleNamespace(endpoint=endpoint, p256dh=p256dh, auth=auth)
    return send_web_push(sub, WELCOME_PUSH)


def notify_user(
    db: Session,
    user_id: str,
    *,
    title: str,
    body: str,
    url: str = "/add?webapp=true",
) -> bool:
    """แจ้งเตือนผู้ใช้ 1 คน คืน True ถ้าถึงอย่างน้อย 1 เครื่อง (ไม่ได้ตั้ง VAPID / ไม่เปิดแจ้งเตือน = False)
    เก็บลงประวัติ (กระดิ่งในแอป) ทุกครั้ง ไม่ว่าจะส่ง push ถึงหรือไม่"""
    DBManagerPush.save_notification(db, user_id, title, body, url)
    if not settings.VAPID_PRIVATE_KEY:
        return False
    delivered = False
    for sub in DBManagerPush.get_subscriptions(db, user_id):
        status = send_web_push(sub, {"title": title, "body": body, "url": url})
        if status in (404, 410):  # เครื่องยกเลิก/ถอนแอปแล้ว
            DBManagerPush.delete_subscription(db, sub.endpoint)
        delivered = delivered or 200 <= status < 300
    return delivered
