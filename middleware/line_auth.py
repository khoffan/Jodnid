import httpx
from fastapi import Depends, HTTPException, Request, status
from sqlmodel import Session

from core.config_settings import settings
from model.db import DBManagerUsers
from model.models import get_session

SESSION_COOKIE = "jodnid_session"


LINE_TIMEOUT_SECONDS = 10
LINE_UNREACHABLE = "เชื่อมต่อ LINE ไม่ได้ กรุณาลองใหม่อีกครั้ง"


# แลก code เป็น token — ผู้เรียกเลือก channel เอง (dashboard / admin console ใช้คนละ channel)
def exchange_code_for_tokens(
    code: str, channel_id: str, channel_secret: str, redirect_uri: str
) -> dict:
    token_url = "https://api.line.me/oauth2/v2.1/token"
    payload = {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": redirect_uri,  # ต้องตรงกับ Callback URL ที่ตั้งใน LINE Developers
        "client_id": channel_id,
        "client_secret": channel_secret,
    }

    try:
        with httpx.Client(timeout=LINE_TIMEOUT_SECONDS) as client:
            response = client.post(
                token_url,
                data=payload,
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
    except httpx.HTTPError:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=LINE_UNREACHABLE)

    if response.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to exchange code with LINE: {response.text}",
        )

    return response.json()


# ฟังก์ชันสำหรับตรวจสอบ ID Token กับ LINE
def verify_id_token_with_line(id_token: str, channel_id: str) -> dict:
    LINE_VERIFY_URL = settings.LINE_VERIFY_URL
    payload = {"id_token": id_token, "client_id": channel_id}
    headers = {"Content-Type": "application/x-www-form-urlencoded"}

    try:
        with httpx.Client(timeout=LINE_TIMEOUT_SECONDS) as client:
            response = client.post(LINE_VERIFY_URL, data=payload, headers=headers)
    except httpx.HTTPError:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=LINE_UNREACHABLE)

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


def get_current_user(request: Request, db: Session = Depends(get_session)) -> dict:
    """ตรวจตัวตนจาก cookie session ของเว็บ (ออกให้ตอน LINE Login ที่ `POST /api/user`)"""
    token = request.cookies.get(SESSION_COOKIE)
    user_id = DBManagerUsers.get_web_session_user(db, token) if token else None
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    return {"sub": user_id}
