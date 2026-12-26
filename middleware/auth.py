from fastapi import Depends, HTTPException, Request, status
from sqlmodel import Session

from core.config_settings import settings
from helper.logger import get_logger
from model.db import DBManagerAdmin
from model.models import Administrator, get_session

# cookie session ของ admin (ออกให้ที่ POST /api/administrator/auth/line) แยกจาก jodnid_session ของผู้ใช้
ADMIN_SESSION_COOKIE = "jodnid_admin_session"
ADMIN_COOKIE_PATH = "/api/administrator"
DISABLED_DETAIL = "บัญชีผู้ดูแลนี้ถูกปิดใช้งาน"  # หน้าเว็บ admin เทียบข้อความนี้เพื่อพาออกจากระบบ
SESSION_EXPIRED_DETAIL = "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่"


def ensure_admin_active(admin: Administrator) -> Administrator:
    # ต้องเช็คทุก request ไม่งั้นการปิดใช้งาน admin ในตารางจะไม่มีผลกับ session ที่ออกไปแล้ว
    if not admin.is_active:
        get_logger().info(module="admin_auth", message="admin ถูกปิดใช้งาน", user_id=admin.id)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=DISABLED_DETAIL)
    return admin


def get_current_user(request: Request, session: Session = Depends(get_session)) -> Administrator:
    """ตรวจตัวตน admin จาก cookie session (ออกให้ตอน LINE Login ที่ POST /api/administrator/auth/line)"""
    token = request.cookies.get(ADMIN_SESSION_COOKIE)
    admin = DBManagerAdmin.get_admin_by_session(session, token) if token else None
    if not admin:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=SESSION_EXPIRED_DETAIL if token else "กรุณาเข้าสู่ระบบ",
        )
    return ensure_admin_active(admin)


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
