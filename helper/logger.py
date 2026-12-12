import traceback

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
        # ดึง Stack Trace อัตโนมัติถ้าเป็นระดับ ERROR หรือ CRITICAL
        stack = None
        if level in ["ERROR", "CRITICAL"]:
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

    def error(self, module: str, message: str, user_id: str = None, payload: dict = None):
        self._write_log("ERROR", module, message, user_id=user_id, payload=payload)
