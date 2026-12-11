from functools import lru_cache
from typing import Optional

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # กำหนดค่าตัวแปรและ Type (ถ้าใน .env ไม่มี จะใช้ค่า Default ที่ใส่ไว้)
    TYPHOON_API_KEY: str
    PORT: int
    DEBUG: bool
    LINE_CHANNEL_ACCESS_TOKEN: str
    LINE_CHANNEL_ACCESS_TOKEN_TEST: Optional[str] = None
    LINE_DATA_API: str
    LINE_API: str
    LINE_VERIFY_URL: str
    LINE_LIFF_ID: str
    LINE_LIFF_ID_TEST: Optional[str] = None
    LINE_CHANNEL_ID_TEST: Optional[str] = None
    LINE_CHANNEL_SECRET_TEST: Optional[str] = None
    LINE_CHANNEL_ID: Optional[str] = None
    LINE_CHANNEL_SECRET: Optional[str] = None
    FRONTEND_URL: str
    LINE_REDIRECT_URI: str
    ADMIN_URL: str
    CRON_SECRET_TOKEN: str
    # Database
    DATABASE_URL: str
    TEST_MODE: bool
    # Cloudinary
    CLOUNDIARY_NAME: str
    CLOUDINARY_API_KEY: str
    CLOUDINARY_API_SECRET: str
    # Firebase
    FIREBASE_ACCOUNT_KEY: str
    # Web Push (VAPID) — สร้างด้วย `python scripts/gen_vapid_keys.py`; ไม่ตั้ง = ส่งผ่าน LINE อย่างเดียว
    VAPID_PUBLIC_KEY: Optional[str] = None
    VAPID_PRIVATE_KEY: Optional[str] = None
    VAPID_SUBJECT: str = "mailto:admin@jodnid.app"

    # ตั้งค่าการโหลดไฟล์ .env
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


@lru_cache()
def get_settings():
    """ใช้ lru_cache เพื่อให้โหลดไฟล์ครั้งเดียวแล้วจำค่าไว้ตลอด"""
    return Settings()


# สร้าง instance ไว้พร้อมใช้งาน
settings = get_settings()
