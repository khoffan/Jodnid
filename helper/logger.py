import traceback

from sqlmodel import Session

from core.config_settings import settings
from model.models import SystemLog, engine


class JodNidLogger:
    # เปิด Session ใหม่ทุกครั้งที่เขียน — logger ตัวเดียวถูกใช้ร่วมทุก request/thread
    # (Session ตัวเดียวใช้พร้อมกันหลาย thread ไม่ได้ → IllegalStateChangeError)
    def __init__(self):
        self.env = "Dev" if settings.TEST_MODE else "Prod"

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
            with Session(engine) as db:
                db.add(log_entry)
                db.commit()
        except Exception as e:
            print(f"🚨 Log Saving Failed: {e}")

    # วิธีเรียกใช้แบบสั้นๆ
    def info(self, module: str, message: str, user_id: str = None, payload: dict = None):
        self._write_log("INFO", module, message, user_id=user_id, payload=payload)

    def error(self, module: str, message: str, user_id: str = None, payload: dict = None):
        self._write_log("ERROR", module, message, user_id=user_id, payload=payload)
