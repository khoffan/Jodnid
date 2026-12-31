import uuid
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, Field
from sqlmodel import Session

from ai.ocr import extract_text_from_image
from ai.text_nlp import classify_categories, extract_transactions
from core.config_settings import settings
from helper.logger import JodNidLogger
from helper.notify import notify_user, send_web_push, send_welcome_push
from helper.utils import Utilities
from middleware.line_auth import (
    SESSION_COOKIE,
    ensure_same_user,
    exchange_code_for_tokens,
    get_current_user,
    verify_id_token_with_line,
)
from model.db import (
    DBManagerBudget,
    DBManagerCategories,
    DBManagerDashboard,
    DBManagerForecast,
    DBManagerPush,
    DBManagerRecurring,
    DBManagerScanJobs,
    DBManagerTransactions,
    DBManagerUsers,
    build_temp_edit_view,
    merge_edit_discounts,
    select_billable_items,
)
from model.db.users import HANDOFF_PREFIX, WEB_SESSION_DAYS
from model.models import engine, get_session


class LineLoginRequest(BaseModel):
    code: str = Field(min_length=1, max_length=512)
    # มีเมื่อ login นี้เริ่มจาก PWA (ขึ้นต้น "h.") — ผูกผู้ใช้เข้ากับคำขอให้ PWA มารับ session
    state: str | None = Field(default=None, max_length=128)


class HandoffClaimRequest(BaseModel):
    state: str = Field(min_length=1, max_length=128)
    claim_token: str = Field(min_length=1, max_length=128)


class LineWebTransactionRequest(BaseModel):
    total: float
    items: list[dict]
    # มาจากหน้าตรวจใบเสร็จ: รูปที่สแกน และส่วนลด (แยกจาก items เสมอ)
    attachment_id: str | None = None
    discounts: list[dict] | None = None

class WebUndoRequest(BaseModel):
    undo_token: str


MAX_SCAN_BYTES = 10 * 1024 * 1024


class RecurringRequest(BaseModel):
    item_name: str = Field(min_length=1, max_length=100)
    amount: float = Field(gt=0, le=10_000_000)
    category: str = Field(min_length=1, max_length=100)
    type: str = Field(default="expense", pattern="^(expense|income)$")
    day_of_month: int = Field(ge=1, le=28)


class PushKeys(BaseModel):
    p256dh: str = Field(min_length=1, max_length=200)
    auth: str = Field(min_length=1, max_length=100)


class PushSubscribeRequest(BaseModel):
    endpoint: str = Field(min_length=1, max_length=1000, pattern=r"^https://")
    keys: PushKeys


class PushUnsubscribeRequest(BaseModel):
    endpoint: str = Field(min_length=1, max_length=1000)


class WebParseRequest(BaseModel):
    # กันข้อความยาวผิดปกติไปเผาโควตา LLM
    text: str = Field(min_length=1, max_length=1000)


class WebTransactionUpdateRequest(BaseModel):
    item_name: str | None = None
    amount: float | None = None
    category_id: int | None = None
    type: str | None = None
    date: str | None = None


class CategoryCreateRequest(BaseModel):
    user_id: str | None = None
    icon: str | None = None
    name: str
    parent_id: int | None = None


# Use DBManager classes directly and pass `db: Session` from route dependencies


def set_session_cookie(response: Response, token: str) -> None:
    # SameSite=Lax กัน CSRF จากเว็บอื่น; ต้องให้หน้าเว็บกับ API อยู่ site เดียวกัน ไม่งั้นเบราว์เซอร์ไม่ส่ง cookie
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=WEB_SESSION_DAYS * 24 * 3600,
        httponly=True,
        secure=not settings.TEST_MODE,
        samesite="lax",
        path="/",
    )


def ensure_feature(key: str | None = None) -> None:
    """สวิตช์ใน admin console: ปิดปรับปรุงทั้งระบบ หรือปิดเฉพาะ OCR/ข้อความตอน Typhoon มีปัญหา"""
    if Utilities.get_config_value(key="is_maintenance_mode", default=False):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="🛠️ ระบบกำลังปรับปรุง กรุณาลองใหม่อีกครั้งภายหลัง",
        )
    if key and not Utilities.feature_enabled(key):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="🛠️ ฟีเจอร์นี้ปิดปรับปรุงชั่วคราว จดด้วยการกรอกเองได้ตามปกติ",
        )


def _item_name(item: dict) -> str | None:
    # ลำดับเดียวกับที่ save_transaction ใช้ตั้ง item_name
    return item.get("item") or item.get("receiver") or item.get("note")


def _auto_categorize(
    logger: JodNidLogger, user_id: str, undo_token: str, item_names: list[str]
) -> None:
    """งานเบื้องหลังหลัง /web/transaction/add — ให้ AI เลือกหมวดแล้วย้ายรายการ + งบ"""
    # รันหลังตอบ request แล้ว session ของ request ปิดไปแล้ว ต้องเปิดเอง
    with Session(engine) as db:
        categories = classify_categories(settings.TYPHOON_API_KEY, item_names, user_id, db)
        if categories is None:
            # classify_categories log สาเหตุพร้อม stack trace ไว้แล้ว — รายการค้างที่ "อื่นๆ"
            return
        moved = DBManagerTransactions.recategorize_batch(
            db, user_id, undo_token, dict(zip(item_names, categories))
        )
    logger.info(
        module="web_autocategory",
        message=f"จัดหมวด {moved}/{len(item_names)} รายการ",
        user_id=user_id,
    )


class ScanFailed(Exception):
    """อ่านรูปไม่สำเร็จ — status + ข้อความไทยที่แสดงให้ผู้ใช้ (ใช้ทั้งแบบรอผล และแบบงานเบื้องหลัง)"""

    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code, self.detail = status_code, detail


def _validate_scan_upload(logger: JodNidLogger, user_id: str, file: UploadFile) -> tuple[bytes, bytes]:
    """อ่านไฟล์ที่อัปโหลด + เตรียมรูป (เร็ว ทำใน request) คืน (bytes ต้นฉบับ, รูปที่เตรียมแล้ว)"""
    image_bytes = file.file.read(MAX_SCAN_BYTES + 1)
    if len(image_bytes) > MAX_SCAN_BYTES:
        logger.info(module="web_scan", message="รูปใหญ่เกิน 10 MB", user_id=user_id)
        raise HTTPException(status_code=413, detail="รูปใหญ่เกิน 10 MB")
    processed = Utilities.pre_process_image_file(image_bytes)
    if processed is None:
        logger.info(
            module="web_scan",
            message="ไฟล์ไม่ใช่รูปที่อ่านได้",
            user_id=user_id,
            payload={"content_type": file.content_type, "size": len(image_bytes)},
        )
        raise HTTPException(status_code=415, detail="ไฟล์นี้ไม่ใช่รูปภาพที่อ่านได้")
    return image_bytes, processed


def _read_receipt(
    db: Session, logger: JodNidLogger, user_id: str, image_bytes: bytes, processed: bytes
) -> tuple[dict, str | None]:
    """OCR + สกัดรายการ + เก็บรูป + เช็คสลิปซ้ำ (ยังไม่บันทึกรายการ) คืน (ผลสำหรับหน้าตรวจ, attachment_id)"""
    image_id = f"web-{uuid.uuid4()}"
    ocr = extract_text_from_image(
        processed,
        f"{image_id}.jpg",
        settings.TYPHOON_API_KEY,
        user_id=user_id,
        session=db,
        logger=logger,
    )
    if not ocr.get("success"):
        raise ScanFailed(422, "อ่านรูปนี้ไม่ได้ ลองใช้รูปใบเสร็จหรือสลิปที่ชัดขึ้น")
    saved_path = Utilities.save_receipt_image(user_id, image_id, image_bytes)
    attachment_id = saved_path and DBManagerTransactions.create_attachment_record(
        db, user_id=user_id, file_path=saved_path
    )
    view = build_temp_edit_view(ocr["text"])
    # ยอดสุทธิของใบ: ใช้ grand_total ที่อ่านได้ ไม่มีก็รวมเอง (ราคาเต็ม − ส่วนลด)
    try:
        net = float(view["grand_total"])
    except (TypeError, ValueError):
        net = sum(float(i.get("amount") or 0) for i in view["items"]) - sum(
            float(d["amount"]) for d in view["discounts"]
        )
    duplicate = DBManagerTransactions.find_recent_scan_duplicate(db, user_id, net)
    result = {**view, "attachment_id": attachment_id or None, "possible_duplicate": duplicate}
    return result, attachment_id or None


def _scan_summary(result: dict) -> str:
    """ข้อความแจ้งเตือนสั้นๆ: "3 รายการ · ฿245" """
    items = result.get("items") or []
    try:
        total = float(result.get("grand_total"))
    except (TypeError, ValueError):
        total = sum(float(i.get("amount") or 0) for i in items)
    return f"{len(items)} รายการ · ฿{total:,.0f}"


def _process_scan_job(
    logger: JodNidLogger, job_id: str, user_id: str, image_bytes: bytes, processed: bytes
) -> None:
    """งานเบื้องหลังของ POST /web/scan-jobs — ผู้ใช้ปิดแอปไปแล้วก็ได้ เสร็จแล้วส่ง Web Push"""
    # รันหลังตอบ request แล้ว session ของ request ปิดไปแล้ว ต้องเปิดเอง
    with Session(engine) as db:
        try:
            result, attachment_id = _read_receipt(db, logger, user_id, image_bytes, processed)
        except Exception as e:
            if isinstance(e, ScanFailed):
                detail = e.detail
            else:
                detail = "อ่านสลิปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"
                logger.error(
                    module="web_scan_job", message=f"scan job failed: {e}", user_id=user_id, exc=e
                )
            if DBManagerScanJobs.finish_job(db, job_id, error=detail):
                notify_user(
                    db, user_id, title="⚠️ อ่านสลิปไม่สำเร็จ", body=detail, url=f"/add?scan={job_id}"
                )
            return
        # ผู้ใช้กดทิ้งไประหว่างอ่าน = ไม่มีงานแล้ว ไม่ต้องแจ้งเตือน
        job = DBManagerScanJobs.finish_job(
            db, job_id, result=jsonable_encoder(result), attachment_id=attachment_id
        )
        if job:
            notify_user(
                db,
                user_id,
                title="🧾 อ่านสลิปเสร็จแล้ว",
                body=f"{_scan_summary(result)} แตะเพื่อตรวจก่อนบันทึก",
                url=f"/add?scan={job_id}",
            )


class LiffApi:
    def __init__(self, logger: JodNidLogger):
        self.logger = logger
        self.router = APIRouter(prefix="/api", tags=["LIFF-v1"])

    def setup_router(self):
        router = self.router
        logger = self.logger

        # เช็คว่า production รัน commit ไหน (deploy เสร็จหรือยัง) — ไม่แตะ DB ไม่ต้อง login
        @router.get("/health")
        def health():
            commit = settings.RENDER_GIT_COMMIT
            # เวลาเครื่อง server พร้อม offset — ต้องเป็น +07:00 (TZ=Asia/Bangkok บน Render)
            # ไม่งั้นรายการที่จดช่วง 00:00–07:00 จะไปลงวัน/เดือนก่อน เพราะระบบใช้ datetime.now()
            server_time = datetime.now().astimezone().isoformat(timespec="seconds")
            return {
                "status": "ok",
                "commit": commit[:7] if commit else "local",
                "server_time": server_time,
            }

        @router.post("/user")
        def update_user_profile(
            req: LineLoginRequest, response: Response, db: Session = Depends(get_session)
        ):
            # LINE Login (web): แลก code → id_token → ตรวจกับ LINE → ออก session cookie ของเราเอง
            is_test_mode = settings.TEST_MODE
            channel_id = settings.LINE_CHANNEL_ID_TEST if is_test_mode else settings.LINE_CHANNEL_ID
            channel_secret = (
                settings.LINE_CHANNEL_SECRET_TEST if is_test_mode else settings.LINE_CHANNEL_SECRET
            )
            try:
                token = exchange_code_for_tokens(
                    req.code, channel_id, channel_secret, settings.LINE_REDIRECT_URI
                )
                id_token = token.get("id_token")
                if not id_token:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="ID token not found in the response from LINE",
                    )
                user_payload = verify_id_token_with_line(id_token, channel_id)
            except HTTPException as e:
                # ห้ามใส่ code / id_token ลง log — detail มีแค่ข้อความ error ที่ LINE ตอบกลับมา
                logger.info(
                    module="web_login",
                    message=f"LINE login failed ({e.status_code}): {e.detail}"[:500],
                )
                raise
            DBManagerUsers.get_or_create_user(
                db,
                line_user_id=user_payload.get("sub"),
                profile={
                    "display_name": user_payload.get("name"),
                    "email": user_payload.get("email"),
                    "picture_url": user_payload.get("picture"),
                },
            )

            if req.state and req.state.startswith(HANDOFF_PREFIX):
                if not DBManagerUsers.approve_login_handoff(db, req.state, user_payload.get("sub")):
                    logger.info(
                        module="web_login",
                        message="handoff approve failed: คำขอหมดอายุ",
                        user_id=user_payload.get("sub"),
                    )
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="คำขอเข้าสู่ระบบจากแอปหมดอายุแล้ว กรุณากดเข้าสู่ระบบในแอปใหม่",
                    )

            # session cookie 30 วัน ให้ PWA ไม่ต้อง login ทุกครั้ง — id_token ของ LINE ไม่ส่งกลับไปหน้าเว็บ
            set_session_cookie(
                response, DBManagerUsers.create_web_session(db, user_payload.get("sub"))
            )
            logger.info(
                module="web_login",
                message="login สำเร็จ",
                user_id=user_payload.get("sub"),
                payload={"handoff": bool(req.state and req.state.startswith(HANDOFF_PREFIX))},
            )

            return {
                "success": True,
                "user_info": {
                    "user_id": user_payload.get("sub"),
                    "name": user_payload.get("name"),
                    "picture": user_payload.get("picture"),
                },
            }

        @router.get("/user/me")
        def get_me(user: dict = Depends(get_current_user), db: Session = Depends(get_session)):
            user_id = ensure_same_user(user)
            profile = DBManagerUsers.get_user(db, user_id)
            if not profile:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="ไม่พบผู้ใช้")
            return {
                "user_info": {
                    "user_id": user_id,
                    "name": profile.display_name,
                    "picture": profile.picture_url,
                },
                "is_onboarded": bool(profile.is_onboarded),
            }

        # PWA บน iOS: เริ่มคำขอก่อนไป LINE (ยังไม่มี session จึงไม่ผ่าน get_current_user)
        @router.post("/user/handoff/start")
        def start_login_handoff(db: Session = Depends(get_session)):
            return DBManagerUsers.start_login_handoff(db)

        # PWA กลับมาจาก Safari: แลก claim token (มีแค่เครื่องที่เริ่มคำขอ) เป็น session cookie ของตัวเอง
        @router.post("/user/handoff/claim")
        def claim_login_handoff(
            req: HandoffClaimRequest, response: Response, db: Session = Depends(get_session)
        ):
            result, user_id = DBManagerUsers.claim_login_handoff(db, req.state, req.claim_token)
            if result == "pending":
                return {"pending": True}
            profile = DBManagerUsers.get_user(db, user_id) if user_id else None
            if not profile:
                logger.info(module="web_login", message=f"handoff claim failed: {result}")
                raise HTTPException(
                    status_code=status.HTTP_410_GONE,
                    detail="คำขอเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่",
                )
            set_session_cookie(response, DBManagerUsers.create_web_session(db, user_id))
            logger.info(module="web_login", message="handoff claim สำเร็จ", user_id=user_id)
            return {
                "pending": False,
                "user_info": {
                    "user_id": user_id,
                    "name": profile.display_name,
                    "picture": profile.picture_url,
                },
                "is_onboarded": bool(profile.is_onboarded),
            }

        # ไม่ต้องผ่าน get_current_user — session หมดอายุแล้วก็ยังต้องลบ cookie ได้
        @router.post("/user/logout")
        def logout_web(request: Request, response: Response, db: Session = Depends(get_session)):
            token = request.cookies.get(SESSION_COOKIE)
            if token:
                DBManagerUsers.delete_web_session(db, token)
            response.delete_cookie(SESSION_COOKIE, path="/")
            return {"success": True}

        # ปุ่ม "ลบบัญชีผู้ใช้งาน" ในหน้าบัญชี — ลบข้อมูลทุกตาราง แล้วลบรูปใบเสร็จเป็นงานเบื้องหลัง
        # ใช้ user id จาก session เท่านั้น ไม่รับ user_id จาก client
        @router.delete("/user/me")
        def delete_my_account(
            response: Response,
            background_tasks: BackgroundTasks,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            counts = DBManagerUsers.delete_user_account(db, user_id)
            if counts is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="⚠️ ลบบัญชีไม่สำเร็จ กรุณาลองใหม่อีกครั้ง",
                )
            background_tasks.add_task(Utilities.delete_user_images, user_id)
            response.delete_cookie(SESSION_COOKIE, path="/")
            # ไม่ใส่ user_id — log ต้องไม่ผูกกับบัญชีที่ผู้ใช้สั่งลบ เก็บแค่จำนวนไว้ดูภาพรวม
            logger.info(module="account_delete", message="ผู้ใช้ลบบัญชี", payload=counts)
            return {"success": True, "message": "✅ ลบบัญชีและข้อมูลทั้งหมดเรียบร้อยแล้ว"}

        @router.post("/user/onboarded")
        def set_user_onboarded(
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = user.get("sub")
            if not user_id:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid user token",
                )

            updated = DBManagerUsers.set_user_onboarded(db, line_user_id=user_id)
            if not updated:
                return {"success": False, "message": "ไม่สามารถอัปเดตสถานะ onboarding ได้"}

            return {"success": True, "message": "อัปเดตสถานะ onboarding เรียบร้อยแล้ว"}

        @router.get("/user/onboarding-status")
        def get_user_onboarding_status(
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = user.get("sub")
            if not user_id:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid user token",
                )

            return DBManagerUsers.get_user_onboarding_status(db, line_user_id=user_id)

        @router.post("/web/transaction/add", status_code=status.HTTP_201_CREATED)
        def add_transaction(
            req: LineWebTransactionRequest,
            background_tasks: BackgroundTasks,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            ensure_feature()
            user_id = user.get("sub")
            if req.attachment_id and not DBManagerTransactions.owns_attachment(
                db, req.attachment_id, user_id
            ):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN, detail="ไม่พบรูปใบเสร็จนี้"
                )
            result = DBManagerTransactions.confirm_and_save_transaction(
                db,
                user_id=user_id,
                edit=False,
                items=merge_edit_discounts(req.items, req.discounts),
                attachment_id=req.attachment_id,
            )
            if not result:
                # สาเหตุพร้อม stack trace ถูก log ใน confirm_and_save_transaction แล้ว
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="ไม่สามารถบันทึกรายการได้",
                )
            # พิมพ์เร็ว: ชื่อที่ไม่เคยจดถูกบันทึกเป็น "อื่นๆ" ไปก่อน แล้วให้ AI จัดหมวดหลังตอบผู้ใช้แล้ว
            # (Typhoon ตอบช้า 6–28 วินาที ไม่ให้ผู้ใช้นั่งรอ)
            auto_names = list(
                {_item_name(i) for i in req.items if i.get("auto_category") and _item_name(i)}
            )
            if auto_names:
                background_tasks.add_task(
                    _auto_categorize, logger, user_id, result["undo_token"], auto_names
                )
            logger.info(
                module="transaction_add",
                message=f"บันทึก {result.get('count', 0)} รายการ",
                user_id=user_id,
                payload={
                    "count": result.get("count"),
                    "total": result.get("total"),
                    "total_matched": result.get("total_matched"),
                    "attachment": bool(req.attachment_id),
                    "auto_category": len(auto_names),
                    "undo_token": result.get("undo_token"),
                },
            )
            return {
                "success": True,
                "message": "Transaction added",
                "undo_token": result.get("undo_token"),
                "over_budget": [
                    b["category_name"]
                    for b in result.get("budgets", [])
                    if b["current_spent"] > b["amount"]
                ],
            }

        # สแกนสลิป/ใบเสร็จบนเว็บ แบบรอผลใน request เดียว — เก็บไว้ให้หน้าเว็บเวอร์ชันเก่า (PWA ที่ยังไม่อัปเดต)
        # หน้าเว็บปัจจุบันใช้ /web/scan-jobs (ปิดแอปได้ระหว่างอ่าน)
        # (def ธรรมดา → รันใน threadpool ไม่บล็อก event loop ระหว่าง OCR)
        @router.post("/web/transaction/scan")
        def scan_web_receipt(
            file: UploadFile = File(...),
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            ensure_feature("is_ocr_active")
            image_bytes, processed = _validate_scan_upload(logger, user_id, file)
            try:
                result, _ = _read_receipt(db, logger, user_id, image_bytes, processed)
            except ScanFailed as e:
                raise HTTPException(status_code=e.status_code, detail=e.detail)
            return result

        # --- สแกนแบบงานเบื้องหลัง: ตอบทันทีหลังรับรูป → อ่านต่อเบื้องหลัง → เสร็จแล้ว Web Push ---
        # ผลยังไม่ใช่รายการ (ไม่ตัดงบ) จนกว่าผู้ใช้ตรวจแล้วกดบันทึกผ่าน /web/transaction/add ตามเดิม
        @router.post("/web/scan-jobs", status_code=status.HTTP_202_ACCEPTED)
        def create_scan_job(
            background_tasks: BackgroundTasks,
            file: UploadFile = File(...),
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            ensure_feature("is_ocr_active")
            # ตรวจไฟล์ใน request (เร็ว) — ไฟล์เสียแจ้งทันที ไม่ต้องรอแจ้งเตือน
            image_bytes, processed = _validate_scan_upload(logger, user_id, file)
            job = DBManagerScanJobs.create_job(db, user_id)
            background_tasks.add_task(
                _process_scan_job, logger, job.id, user_id, image_bytes, processed
            )
            return {"id": job.id, "status": job.status}

        @router.get("/web/scan-jobs")
        def list_scan_jobs(user: dict = Depends(get_current_user), db: Session = Depends(get_session)):
            user_id = ensure_same_user(user)
            return {"items": DBManagerScanJobs.list_jobs(db, user_id)}

        @router.get("/web/scan-jobs/{job_id}")
        def get_scan_job(
            job_id: str, user: dict = Depends(get_current_user), db: Session = Depends(get_session)
        ):
            user_id = ensure_same_user(user)
            job = DBManagerScanJobs.get_job(db, user_id, job_id)
            if not job:
                raise HTTPException(status_code=404, detail="ไม่พบสลิปนี้ อาจถูกบันทึกหรือลบไปแล้ว")
            return job

        # บันทึกเสร็จ / กดทิ้ง — หน้าเว็บเรียกหลัง /web/transaction/add สำเร็จ
        @router.delete("/web/scan-jobs/{job_id}")
        def delete_scan_job(
            job_id: str, user: dict = Depends(get_current_user), db: Session = Depends(get_session)
        ):
            user_id = ensure_same_user(user)
            return {"success": DBManagerScanJobs.delete_job(db, user_id, job_id)}

        # --- Web Push: public key ไม่ใช่ความลับ ส่งจาก backend แทน VITE_* จะได้มีที่ตั้งค่าที่เดียว ---
        @router.get("/web/push/key")
        def get_push_key(user: dict = Depends(get_current_user)):
            ensure_same_user(user)
            return {"public_key": settings.VAPID_PUBLIC_KEY}

        @router.post("/web/push/subscribe", status_code=status.HTTP_201_CREATED)
        def subscribe_push(
            req: PushSubscribeRequest,
            background_tasks: BackgroundTasks,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            _, is_new = DBManagerPush.save_subscription(
                db, user_id, req.endpoint, req.keys.p256dh, req.keys.auth
            )
            # เครื่องใหม่ → ทักทาย + ยืนยันว่าแจ้งเตือนถึงจริง (กดเปิดซ้ำบนเครื่องเดิมไม่ส่งซ้ำ)
            if is_new:
                background_tasks.add_task(
                    send_welcome_push, req.endpoint, req.keys.p256dh, req.keys.auth
                )
            logger.info(
                module="web_push",
                message="เปิดแจ้งเตือน",
                user_id=user_id,
                payload={"new_device": is_new},
            )
            return {"success": True}

        @router.post("/web/push/unsubscribe")
        def unsubscribe_push(
            req: PushUnsubscribeRequest,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            removed = DBManagerPush.delete_subscription(db, req.endpoint, user_id)
            logger.info(
                module="web_push", message=f"ปิดแจ้งเตือน: {removed}", user_id=user_id
            )
            return {"success": removed}

        # ปุ่ม "ทดลองส่ง" ในเว็บ
        @router.post("/web/push/test")
        def test_push(user: dict = Depends(get_current_user), db: Session = Depends(get_session)):
            user_id = ensure_same_user(user)
            if not settings.VAPID_PRIVATE_KEY:
                raise HTTPException(status_code=503, detail="ยังไม่ได้ตั้งค่าการแจ้งเตือนบนเซิร์ฟเวอร์")
            sent = 0
            codes = []
            for sub in DBManagerPush.get_subscriptions(db, user_id):
                code = send_web_push(
                    sub, {"title": "🔔 จดนิด", "body": "เปิดแจ้งเตือนเรียบร้อย", "url": "/add?webapp=true"}
                )
                codes.append(code)
                if code in (404, 410):
                    DBManagerPush.delete_subscription(db, sub.endpoint)
                sent += 200 <= code < 300
            logger.info(
                module="web_push",
                message=f"ทดลองส่ง: ถึง {sent}/{len(codes)} เครื่อง",
                user_id=user_id,
                payload={"codes": codes},
            )
            if not sent:
                raise HTTPException(status_code=404, detail="ไม่พบเครื่องที่เปิดแจ้งเตือนไว้")
            return {"success": True, "sent": sent}

        # กระดิ่งในแอป: ประวัติแจ้งเตือนล่าสุด + จำนวนที่ยังไม่อ่าน
        @router.get("/web/notifications")
        def list_notifications(
            user: dict = Depends(get_current_user), db: Session = Depends(get_session)
        ):
            user_id = ensure_same_user(user)
            rows = DBManagerPush.get_notifications(db, user_id)
            return {
                "success": True,
                "data": rows,
                "unread": sum(1 for r in rows if r.read_at is None),
            }

        # เปิดดูรายการแล้ว = อ่านทั้งหมด
        @router.post("/web/notifications/read")
        def read_notifications(
            user: dict = Depends(get_current_user), db: Session = Depends(get_session)
        ):
            DBManagerPush.mark_notifications_read(db, ensure_same_user(user))
            return {"success": True}

        @router.get("/web/stats/monthly")
        def get_monthly_trend(
            months: int = Query(default=6, ge=2, le=12),
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            return DBManagerDashboard.get_monthly_trend(db, ensure_same_user(user), months)

        # --- รายการประจำ ---
        @router.get("/web/recurring")
        def list_recurring(user: dict = Depends(get_current_user), db: Session = Depends(get_session)):
            rows = DBManagerRecurring.list_recurring(db, ensure_same_user(user))
            return {"items": [r.model_dump(exclude={"user_id"}) for r in rows]}

        @router.post("/web/recurring", status_code=status.HTTP_201_CREATED)
        def create_recurring(
            req: RecurringRequest,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            row = DBManagerRecurring.create_recurring(db, user_id, req.model_dump())
            logger.info(
                module="web_recurring",
                message=f"สร้างรายการประจำ {row.id}",
                user_id=user_id,
                payload={"item_name": row.item_name, "amount": row.amount},
            )
            return {"item": row.model_dump(exclude={"user_id"})}

        @router.delete("/web/recurring/{recurring_id}")
        def delete_recurring(
            recurring_id: str,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            if not DBManagerRecurring.delete_recurring(db, user_id, recurring_id):
                raise HTTPException(status_code=404, detail="ไม่พบรายการประจำนี้")
            logger.info(
                module="web_recurring", message=f"ลบรายการประจำ {recurring_id}", user_id=user_id
            )
            return {"success": True}

        @router.get("/forecast")
        def get_forecast(
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            return DBManagerForecast.get_month_forecast(db, ensure_same_user(user))

        # ช่องพิมพ์เร็วบนเว็บ: ให้ LLM แยกรายการ + เลือกหมวด — ไม่บันทึกอะไร
        # (def ธรรมดา → FastAPI รันใน threadpool ไม่บล็อก event loop ตอนรอ LLM)
        @router.post("/web/transaction/parse")
        def parse_web_transaction(
            req: WebParseRequest,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            ensure_feature("is_text_active")
            extracted = extract_transactions(settings.TYPHOON_API_KEY, req.text, user_id, db)
            items = extracted.get("transactions") if isinstance(extracted, dict) else extracted
            if not isinstance(items, list):
                # None = extract_transactions log สาเหตุพร้อม stack trace ไว้แล้ว
                # ที่เหลือคือ LLM ตอบมาผิดรูปแบบ ต้อง log เองพร้อมตัวอย่างคำตอบ
                if extracted is not None:
                    logger.error(
                        module="web_parse",
                        message="LLM ตอบผิดรูปแบบ (ไม่มี transactions เป็น list)",
                        user_id=user_id,
                        payload={"response": str(extracted)[:500]},
                    )
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="วิเคราะห์รายการไม่สำเร็จ กรุณาลองใหม่",
                )
            grand_total = extracted.get("grand_total") if isinstance(extracted, dict) else None
            billable, _matched = select_billable_items(items, grand_total)
            return {
                "items": [
                    {
                        "note": i.get("item") or "ไม่ระบุรายการ",
                        "amount": float(i.get("amount", 0)),
                        "category": i.get("category") or "อื่นๆ",
                    }
                    for i in billable
                ]
            }

        # ปุ่ม "เลิกทำ" หลังจดจากเว็บ — ลบทั้งชุดที่บันทึกพร้อมกันและคืนงบ (ของ user ตาม token เท่านั้น)
        @router.post("/web/transaction/undo")
        def undo_web_transaction(
            req: WebUndoRequest,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            if not DBManagerTransactions.undo_transaction(db, user_id, req.undo_token):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="ไม่พบรายการที่จะเลิกทำ หรือถูกลบไปแล้ว",
                )
            logger.info(
                module="transaction_undo",
                message="เลิกทำทั้งชุด",
                user_id=user_id,
                payload={"undo_token": req.undo_token},
            )
            return {"success": True}

        @router.get("/web/transaction/batch")
        def get_batch_categories(
            undo_token: str = Query(min_length=1, max_length=64),
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            """หมวดล่าสุดของชุดที่เพิ่งบันทึก — หน้าจดรายการใช้ดูว่า AI จัดหมวดเสร็จหรือยัง"""
            items = DBManagerTransactions.get_batch_categories(db, user["sub"], undo_token)
            return {"success": True, "items": items}

        @router.get("/web/transactions")
        def get_transaction_web(
            month: int | None = Query(default=None, ge=1, le=12),
            year: int | None = Query(default=None, ge=2000, le=2100),
            category_id: int | None = None,
            limit: int = 50,
            offset: int = 0,
            q: str | None = Query(default=None, max_length=100),
            min_amount: float | None = Query(default=None, ge=0),
            max_amount: float | None = Query(default=None, ge=0),
            all_time: bool = False,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            """ประวัติรายการของเดือนที่เลือก (ค่าเริ่มต้นเดือนนี้) แบ่งหน้า + ยอดรับ/จ่ายของทั้งเดือน"""
            now = datetime.now()
            data = DBManagerTransactions.get_user_transactions(
                db,
                ensure_same_user(user),
                month or now.month,
                year or now.year,
                category_id=category_id,
                limit=max(1, min(limit, 200)),
                offset=max(0, offset),
                q=(q or "").strip() or None,
                min_amount=min_amount,
                max_amount=max_amount,
                all_time=all_time,
            )
            return {"success": True, "data": data}

        @router.get("/web/transactions/export")
        def export_transactions_web(
            month: int | None = Query(default=None, ge=1, le=12),
            year: int | None = Query(default=None, ge=2000, le=2100),
            category_id: int | None = None,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            now = datetime.now()
            month, year = month or now.month, year or now.year
            text = DBManagerTransactions.export_user_transactions_csv(
                db, ensure_same_user(user), month, year, category_id=category_id
            )
            return Response(
                content=text.encode("utf-8"),
                media_type="text/csv; charset=utf-8",
                headers={
                    "Content-Disposition": f'attachment; filename="jodnid-{year}-{month:02d}.csv"'
                },
            )

        @router.patch("/web/transactions/{transaction_id}")
        def update_transaction_web(
            transaction_id: str,
            req: WebTransactionUpdateRequest,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            changes = req.model_dump(exclude_none=True)
            result = DBManagerTransactions.update_user_transaction(
                db, user_id, transaction_id, changes
            )
            if not result["success"]:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=result["message"])
            logger.info(
                module="transaction_update",
                message=f"แก้รายการ {transaction_id}",
                user_id=user_id,
                payload={"changes": sorted(changes)},
            )
            return result

        @router.delete("/web/transactions/{transaction_id}")
        def delete_transaction_web(
            transaction_id: str,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            result = DBManagerTransactions.delete_user_transaction(db, user_id, transaction_id)
            if not result["success"]:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=result["message"])
            logger.info(
                module="transaction_delete",
                message=f"ลบรายการ {transaction_id}",
                user_id=user_id,
            )
            return result

        @router.get("/dashboard/{user_id}")
        def get_dashboard(
            user_id: str,
            type: str = "monthly",
            day: int = None,
            month: int = None,
            year: int = None,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user, user_id)
            logger.info(
                module="dashboard",
                message=f"User ID: {user_id}, Type: {type}, Month: {month}, Year: {year}",
                user_id=user_id,
            )
            # ส่ง type เข้าไปในฟังก์ชันจัดการข้อมูล
            return DBManagerDashboard.get_dashboard_data(
                db, user_id, type=type, day=day, month=month, year=year
            )

        @router.post("/overview/stats")
        def overview_stat(
            data: dict,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user, data.get("user_id"))

            logger.info(
                module="app",
                message=f"Overview stats requested for user_id: {user_id}",
                user_id=user_id,
            )
            data = Utilities.get_user_overview(db, user_id)
            logger.info(
                module="app",
                message=f"Overview stats for user_id: {user_id} retrieved successfully",
                user_id=user_id,
            )
            return {"success": True, "data": data}

        @router.post("/budget/setup")
        def setup_budget(
            data: dict,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user, data.get("user_id"))
            amount = data.get("amount")
            category_id = data.get("category_id")
            logger.info(
                module="budget",
                message=f"Setting up budget for user_id: {user_id} with amount: {amount} and category_id: {category_id}",
                user_id=user_id,
            )
            if not user_id or not amount or not category_id:
                logger.error(
                    module="budget",
                    message="Missing user_id or amount or category_id",
                    user_id=user_id,
                )
                return {"success": False, "message": "Missing user_id or amount or category_id"}

            if not DBManagerCategories.can_use_category(db, category_id, user_id):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="ไม่สามารถตั้งงบให้หมวดหมู่นี้ได้",
                )

            return DBManagerBudget.setup_user_budget(
                db, user_id, category_id=category_id, amount=amount
            )

        @router.get("/budgets/{user_id}")
        def get_user_budgets(
            user_id: str,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user, user_id)
            logger.info(
                module="budget",
                message=f"Fetching budget remaining for user_id: {user_id}",
                user_id=user_id,
            )
            try:
                now = datetime.now()
                result = DBManagerBudget.get_user_budget(db, user_id, now.month, now.year)
                return {"success": True, "data": result}
            except Exception as e:
                logger.error(
                    module="budget",
                    message=f"Error fetching budget remaining for user_id: {user_id} - {str(e)}",
                    user_id=user_id,
                )
                return {"success": False, "message": "Error fetching budget remaining"}

            
        @router.get("/categories/parent")
        def get_categories_parent(
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            # หมวดส่วนกลาง + หมวดที่ผู้ใช้สร้างเอง (เดิมคืนแค่ส่วนกลาง หมวดของผู้ใช้จึงเลือกไม่ได้)
            return DBManagerCategories.get_user_parent_categories(db, ensure_same_user(user))

        @router.post("/categories/add")
        def add_category(
            data: CategoryCreateRequest,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user, data.user_id)
            name = data.name
            parent_id = data.parent_id
            icon = data.icon
            logger.info(
                module="categories",
                message=f"Adding category for user_id: {user_id} with name: {name} and parent_id: {parent_id}",
                user_id=user_id,
            )
            if not user_id or not name:
                logger.error(
                    module="categories",
                    message="Missing user_id or name",
                    user_id=user_id,
                )
                return {"success": False, "message": "Missing user_id or name"}

            if parent_id is not None and not DBManagerCategories.can_use_category(
                db, parent_id, user_id
            ):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="ไม่สามารถใช้หมวดหมู่หลักนี้ได้",
                )

            return Utilities.handle_custom_category_creation(db, name, icon, user_id, parent_id)