import httpx
from fastapi import Depends, HTTPException, Request, Security, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from sqlmodel import Session

from core.config_settings import settings
from model.db import DBManagerUsers
from model.models import get_session

# เว็บไม่มี Bearer (ใช้ cookie) → ห้ามให้ HTTPBearer ตอบ 403 เอง
security = HTTPBearer(auto_error=False)
SESSION_COOKIE = "jodnid_session"


# ฟังก์ชันสำหรับแลก Code เป็น Token
async def exchange_code_for_tokens(code: str, is_test_mode: bool) -> dict:
    token_url = "https://api.line.me/oauth2/v2.1/token"

    channel_id = settings.LINE_CHANNEL_ID_TEST if is_test_mode else settings.LINE_CHANNEL_ID
    channel_secret = (
        settings.LINE_CHANNEL_SECRET_TEST if is_test_mode else settings.LINE_CHANNEL_SECRET
    )

    # ⚠️ ตรวจสอบว่าใน settings มี redirect_uri หรือไม่ (ต้องตรงกับ LINE Developer)
    redirect_uri = settings.LINE_REDIRECT_URI

    payload = {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": redirect_uri,
        "client_id": channel_id,
        "client_secret": channel_secret,
    }

    async with httpx.AsyncClient() as client:
        response = await client.post(
            token_url, data=payload, headers={"Content-Type": "application/x-www-form-urlencoded"}
        )

        if response.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Failed to exchange code with LINE: {response.text}",
            )

        return response.json()


# ฟังก์ชันสำหรับตรวจสอบ ID Token กับ LINE
async def verify_id_token_with_line(id_token: str, channel_id: str) -> dict:
    LINE_VERIFY_URL = settings.LINE_VERIFY_URL
    payload = {"id_token": id_token, "client_id": channel_id}
    headers = {"Content-Type": "application/x-www-form-urlencoded"}

    async with httpx.AsyncClient() as client:
        response = await client.post(LINE_VERIFY_URL, data=payload, headers=headers)

        if response.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired ID token"
            )

        return response.json()


def ensure_same_user(user: dict, claimed_user_id: str | None = None) -> str:
    """คืน user id จาก token (`sub`) และปฏิเสธถ้า `user_id` ที่ client ส่งมาเป็นของคนอื่น

    frontend เดิมยังส่ง `user_id` มาใน path/body — คงรับไว้เพื่อให้ LIFF เวอร์ชันเก่าใช้ต่อได้
    แต่ห้ามใช้ค่านั้นทำงาน ให้ใช้ค่าที่ฟังก์ชันนี้คืนเสมอ
    """
    sub = user.get("sub")
    if not sub:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid user token")
    if claimed_user_id and claimed_user_id != sub:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="ไม่มีสิทธิ์เข้าถึงข้อมูลของผู้ใช้อื่น",
        )
    return sub


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Security(security),
    db: Session = Depends(get_session),
) -> dict:
    """ตรวจตัวตน 2 ทาง: LINE ID token ใน Bearer (LIFF) หรือ cookie session ของเว็บ

    Bearer มาก่อน ถ้าไม่มีหรือหมดอายุ (~1 ชม.) ค่อยดู cookie — เว็บที่ยังเก็บ id_token เดิมจะไม่หลุด
    """
    if credentials:
        channel_id = (
            settings.LINE_CHANNEL_ID_TEST if settings.TEST_MODE else settings.LINE_CHANNEL_ID
        )
        try:
            # user_info จะมีข้อมูลเช่น sub (User ID), name, picture ฯลฯ
            return await verify_id_token_with_line(credentials.credentials, channel_id)
        except HTTPException:
            if not request.cookies.get(SESSION_COOKIE):
                raise
        except Exception as e:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Could not validate credentials: {str(e)}",
            )

    token = request.cookies.get(SESSION_COOKIE)
    user_id = DBManagerUsers.get_web_session_user(db, token) if token else None
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    return {"sub": user_id}
