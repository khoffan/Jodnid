import sys
import traceback
from typing import Optional

from sqlmodel import Session, create_engine

from core.config_settings import settings
from model.models import SystemLog, engine


class JodNidLogger:
    # เปิด Session ใหม่ทุกครั้งที่เขียน — logger ตัวเดียวถูกใช้ร่วมทุก request/thread
    # (Session ตัวเดียวใช้พร้อมกันหลาย thread ไม่ได้ → IllegalStateChangeError)
    # ใช้ pool แยกจาก request: ถ้ายืม pool เดียวกัน request ที่ถือ connection อยู่ครบ pool
    # แล้วรอ connection ที่สองไปเขียน log จะค้างกันเองจน pool_timeout
    def __init__(self):
        self.env = "Dev" if settings.TEST_MODE else "Prod"
        self.engine = create_engine(engine.url, pool_size=2, max_overflow=8, pool_pre_ping=True)

    def _write_log(self, level: str, module: str, message: str, **kwargs):
        # แนบ Stack Trace เฉพาะตอนมี exception จริง — ส่งมาทาง `exc` หรือกำลังอยู่ใน except
        # (ถ้าเรียก format_exc() นอก except จะได้ "NoneType: None" ลง DB แทน)
        stack = None
        if level in ["ERROR", "CRITICAL"]:
            exc = kwargs.get("exc")
            if exc is not None:
                stack = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
            elif sys.exc_info()[0] is not None:
                stack = traceback.format_exc()

        log_entry = SystemLog(
            level=level,
            module=module,
            message=message,
            user_id=kwargs.get("user_id"),
            payload=kwargs.get("payload"),
            stack_trace=stack,
            environment=self.env,
        )

        try:
            with Session(self.engine) as db:
                db.add(log_entry)
                db.commit()
        except Exception as e:
            print(f"🚨 Log Saving Failed: {e}")

    # วิธีเรียกใช้แบบสั้นๆ
    def info(self, module: str, message: str, user_id: str = None, payload: dict = None):
        self._write_log("INFO", module, message, user_id=user_id, payload=payload)

    def error(
        self,
        module: str,
        message: str,
        user_id: str = None,
        payload: dict = None,
        exc: Optional[BaseException] = None,
    ):
        self._write_log("ERROR", module, message, user_id=user_id, payload=payload, exc=exc)


_shared_logger: Optional[JodNidLogger] = None


def get_logger() -> JodNidLogger:
    """logger ตัวเดียวของทั้งแอป — ใช้ในชั้นที่ไม่ได้รับ logger ผ่าน __init__
    (DBManager, ai/, helper/)

    สร้างตอนเรียกครั้งแรก ไม่ใช่ตอน import จะได้ไม่เปิด engine เพิ่มทุกครั้งที่ import โมดูล
    """
    global _shared_logger
    if _shared_logger is None:
        _shared_logger = JodNidLogger()
    return _shared_logger
