import json

import firebase_admin
from fastapi import Depends, HTTPException, Request, Security, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth, credentials
from sqlalchemy.orm import selectinload
from sqlmodel import Session, select

from core.config_settings import settings
from helper.logger import get_logger
from model.db import DBManagerAdmin
from model.models import Administrator, get_session

# 1. Initialize Firebase (ควรใช้ environment variable เพื่อความปลอดภัย)
if not firebase_admin._apps:
    try:
        firebase_key_json = json.loads(settings.FIREBASE_ACCOUNT_KEY)
        # ใน Production แนะนำให้ใช้ ENV หรือโหลดไฟล์ผ่าน Path ที่ปลอดภัย
        cred = credentials.Certificate(firebase_key_json)
        firebase_admin.initialize_app(cred)
    except Exception as e:
        # ตั้งค่า Firebase ไม่ได้ = ตรวจ token ของ admin ไม่ได้ทั้งระบบ ให้แอปล้มตั้งแต่ startup ดีกว่า
        raise RuntimeError("Error initializing Firebase: invalid FIREBASE_ACCOUNT_KEY") from e

# cookie session ของ admin (ออกให้ที่ POST /api/administrator/auth/line) แยกจาก jodnid_session ของผู้ใช้
ADMIN_SESSION_COOKIE = "jodnid_admin_session"
ADMIN_COOKIE_PATH = "/api/administrator"
DISABLED_DETAIL = "บัญชีผู้ดูแลนี้ถูกปิดใช้งาน"  # หน้าเว็บ admin เทียบข้อความนี้เพื่อพาออกจากระบบ
SESSION_EXPIRED_DETAIL = "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่"

# ระหว่างย้ายไป LINE Login ยังรับ Firebase bearer token อยู่ (ลบในขั้น 3 ของ docs/admin-line-login-spec.md)
# auto_error=False: ไม่มี header ไม่ใช่ error ทันที — อาจมาด้วย cookie
security = HTTPBearer(auto_error=False)


def ensure_admin_active(admin: Administrator) -> Administrator:
    # ต้องเช็คทุก request ไม่งั้นการปิดใช้งาน admin ในตารางจะไม่มีผลกับ session ที่ออกไปแล้ว
    if not admin.is_active:
        get_logger().info(module="admin_auth", message="admin ถูกปิดใช้งาน", user_id=admin.id)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=DISABLED_DETAIL)
    return admin


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Security(security),
    session: Session = Depends(get_session),
) -> Administrator:
    """ตรวจตัวตน admin: cookie session (LINE Login) ก่อน แล้วค่อย Firebase ID token แบบเดิม"""
    token = request.cookies.get(ADMIN_SESSION_COOKIE)
    if token:
        admin = DBManagerAdmin.get_admin_by_session(session, token)
        if not admin:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, detail=SESSION_EXPIRED_DETAIL
            )
        return ensure_admin_active(admin)

    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="กรุณาเข้าสู่ระบบ",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return _get_admin_from_firebase(credentials.credentials, session)


def _get_admin_from_firebase(token: str, session: Session) -> Administrator:
    try:
        decoded_token = auth.verify_id_token(token)

        # โหลด role_data มาพร้อมกัน (require_role อ่าน user.role)
        statement = (
            select(Administrator)
            .where(Administrator.uid == decoded_token["uid"])
            .options(selectinload(Administrator.role_data))
        )
        userAdmin = session.exec(statement).first()

        if not userAdmin:
            # login Firebase ผ่านแต่ไม่อยู่ในตาราง Administrator
            # เก็บไว้ดูความพยายามเข้า console
            get_logger().info(
                module="admin_auth",
                message="uid นี้ไม่ใช่ admin",
                user_id=decoded_token["uid"],
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="บัญชีนี้ไม่มีสิทธิ์เข้าใช้งาน console",
                headers={"WWW-Authenticate": "Bearer"},
            )

        return ensure_admin_active(userAdmin)

    except auth.ExpiredIdTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=SESSION_EXPIRED_DETAIL,
            headers={"WWW-Authenticate": "Bearer"},
        )
    except HTTPException:
        # ต้องดักก่อน `except Exception` ไม่งั้นผลการตรวจสิทธิ์ด้านบนจะถูกกลืน
        # แล้วกลายเป็น 401 "ยืนยันตัวตนไม่สำเร็จ" ทุกกรณี
        raise
    except Exception as e:
        # ไม่แนบข้อความ exception (ทั้งใน response และ log) — อาจมีรายละเอียดภายในของ Firebase/token
        get_logger().info(module="admin_auth", message=f"ตรวจ token ไม่ผ่าน: {type(e).__name__}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="ยืนยันตัวตนไม่สำเร็จ กรุณาเข้าสู่ระบบใหม่",
            headers={"WWW-Authenticate": "Bearer"},
        )


_SAFE_METHODS = ("GET", "HEAD", "OPTIONS")


def require_admin_origin(request: Request) -> None:
    """กัน CSRF: request ที่เขียนข้อมูลต้องมาจากหน้า admin console เท่านั้น

    cookie เป็น SameSite=Lax อยู่แล้ว ด่านนี้กันซ้ำอีกชั้น — ใส่ไว้ระดับ router ของ admin
    จึงครอบทุก route รวม /auth/line และ /logout โดยไม่ต้องจำใส่ทีละตัว
    """
    if request.method in _SAFE_METHODS:
        return
    origin = (request.headers.get("origin") or "").rstrip("/")
    if not origin or origin != settings.ADMIN_URL.rstrip("/"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="คำขอไม่ได้มาจาก admin console"
        )


# บทบาทที่ระบบรู้จัก — `viewer` เข้าดูได้อย่างเดียว แก้อะไรไม่ได้
ROLE_ADMIN = "admin"
ROLE_VIEWER = "viewer"
KNOWN_ROLES = (ROLE_ADMIN, ROLE_VIEWER)


def require_role(*allowed_roles: str):
    """
    Dependency สำหรับ route ที่ต้องการบทบาทเฉพาะ

    เทียบกับชื่อ role ในตาราง `Role` (ผ่าน `Administrator.role_id`) — admin ที่ไม่มี role_id
    จะได้ `role = None` และถูกปฏิเสธทุก route ที่เขียนข้อมูล

    ใช้กับ route ที่ "เขียน" ข้อมูล ส่วน route ที่อ่านอย่างเดียวใช้ `get_current_user` ตามเดิม
    """

    async def dependency(user: Administrator = Depends(get_current_user)) -> Administrator:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"ต้องมีสิทธิ์ {' หรือ '.join(allowed_roles)} จึงจะทำรายการนี้ได้",
            )
        return user

    return dependency
