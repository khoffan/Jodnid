import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlmodel import Session

from ai.ocr import extract_text_from_image
from ai.text_nlp import extract_transactions
from core.config_settings import settings
from helper.logger import JodNidLogger
from helper.notify import send_web_push
from helper.utils import LineUtils, Utilities
from helper.webhook_helper import confirme_data_from_edit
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
    DBManagerTransactions,
    DBManagerUsers,
    build_temp_edit_view,
    merge_edit_discounts,
    select_billable_items,
)
from model.db.users import WEB_SESSION_DAYS
from model.models import get_session


class LineLoginRequest(BaseModel):
    code: str | None = None
    id_token: str | None = None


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


def _temp_not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="ไม่พบรายการนี้ หรือรายการหมดอายุ/ถูกบันทึกไปแล้ว",
    )


class LiffApi:
    def __init__(self, logger: JodNidLogger, line_access_token: str):
        self.logger = logger
        self.line_access_token = line_access_token
        self.router = APIRouter(prefix="/api", tags=["LIFF-v1"])

    def setup_router(self):
        router = self.router
        logger = self.logger

        @router.post("/user")
        async def update_user_profile(
            req: LineLoginRequest, response: Response, db: Session = Depends(get_session)
        ):
            is_test_mode = settings.TEST_MODE
            if req.code is not None:
                token = await exchange_code_for_tokens(req.code, is_test_mode)
                id_token = token.get("id_token")
            else:
                id_token = req.id_token

            if not id_token:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="ID token not found in the response from LINE",
                )
            channel_id = settings.LINE_CHANNEL_ID_TEST if is_test_mode else settings.LINE_CHANNEL_ID
            user_payload = await verify_id_token_with_line(id_token, channel_id)
            DBManagerUsers.get_or_create_user(
                db,
                line_user_id=user_payload.get("sub"),
                profile={
                    "display_name": user_payload.get("name"),
                    "email": user_payload.get("email"),
                    "picture_url": user_payload.get("picture"),
                },
            )

            # login ผ่านเว็บ (code จาก LINE Login) → ออก session cookie 30 วัน ให้ PWA ไม่ต้อง login ทุกครั้ง
            # LIFF ส่ง id_token มาเอง ไม่ต้องมี cookie
            if req.code is not None:
                set_session_cookie(
                    response, DBManagerUsers.create_web_session(db, user_payload.get("sub"))
                )

            return {
                "success": True,
                "id_token": id_token,  # ส่ง id_token กลับไปให้ React เก็บไว้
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

        # ไม่ต้องผ่าน get_current_user — session หมดอายุแล้วก็ยังต้องลบ cookie ได้
        @router.post("/user/logout")
        def logout_web(request: Request, response: Response, db: Session = Depends(get_session)):
            token = request.cookies.get(SESSION_COOKIE)
            if token:
                DBManagerUsers.delete_web_session(db, token)
            response.delete_cookie(SESSION_COOKIE, path="/")
            return {"success": True}

        @router.post("/user/onboarded")
        async def set_user_onboarded(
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
        async def get_user_onboarding_status(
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
        async def add_transaction(
            req: LineWebTransactionRequest,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = user.get("sub")
            logger.info(
                module="transaction_add",
                message=f"Adding transaction for user_id: {user_id}",
                user_id=user_id,
            )
            if req.attachment_id and not DBManagerTransactions.owns_attachment(
                db, req.attachment_id, user_id
            ):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN, detail="ไม่พบรูปใบเสร็จนี้"
                )
            result = DBManagerTransactions.confirm_and_save_transaction(
                db,
                temp_id=None,
                user_id=user_id,
                edit=False,
                items=merge_edit_discounts(req.items, req.discounts),
                attachment_id=req.attachment_id,
            )
            if not result:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="ไม่สามารถบันทึกรายการได้",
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

        # สแกนสลิป/ใบเสร็จบนเว็บ: pipeline เดียวกับรูปที่ส่งใน LINE แต่ยังไม่บันทึกรายการ
        # (def ธรรมดา → รันใน threadpool ไม่บล็อก event loop ระหว่าง OCR)
        # shortcut: ทำจบใน request เดียว ถ้า OCR ช้าเกิน timeout ของ host ให้เปลี่ยนเป็น job + poll
        @router.post("/web/transaction/scan")
        def scan_web_receipt(
            file: UploadFile = File(...),
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            image_bytes = file.file.read(MAX_SCAN_BYTES + 1)
            if len(image_bytes) > MAX_SCAN_BYTES:
                raise HTTPException(status_code=413, detail="รูปใหญ่เกิน 10 MB")
            processed = Utilities.pre_process_image_file(image_bytes)
            if processed is None:
                raise HTTPException(status_code=415, detail="ไฟล์นี้ไม่ใช่รูปภาพที่อ่านได้")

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
                raise HTTPException(
                    status_code=422,
                    detail="อ่านรูปนี้ไม่ได้ ลองใช้รูปใบเสร็จหรือสลิปที่ชัดขึ้น",
                )
            saved_path = LineUtils.save_line_image(user_id, image_id, image_bytes)
            attachment_id = saved_path and DBManagerTransactions.create_attachment_record(
                db, user_id=user_id, file_path=saved_path
            )
            return {**build_temp_edit_view(ocr["text"]), "attachment_id": attachment_id}

        # --- Web Push: public key ไม่ใช่ความลับ ส่งจาก backend แทน VITE_* จะได้มีที่ตั้งค่าที่เดียว ---
        @router.get("/web/push/key")
        def get_push_key(user: dict = Depends(get_current_user)):
            ensure_same_user(user)
            return {"public_key": settings.VAPID_PUBLIC_KEY}

        @router.post("/web/push/subscribe", status_code=status.HTTP_201_CREATED)
        def subscribe_push(
            req: PushSubscribeRequest,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            DBManagerPush.save_subscription(
                db, user_id, req.endpoint, req.keys.p256dh, req.keys.auth
            )
            return {"success": True}

        @router.post("/web/push/unsubscribe")
        def unsubscribe_push(
            req: PushUnsubscribeRequest,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            return {"success": DBManagerPush.delete_subscription(db, req.endpoint, user_id)}

        # ปุ่ม "ทดลองส่ง" ในเว็บ — ส่งเฉพาะ Web Push ไม่ตกไป LINE
        @router.post("/web/push/test")
        def test_push(user: dict = Depends(get_current_user), db: Session = Depends(get_session)):
            user_id = ensure_same_user(user)
            if not settings.VAPID_PRIVATE_KEY:
                raise HTTPException(status_code=503, detail="ยังไม่ได้ตั้งค่าการแจ้งเตือนบนเซิร์ฟเวอร์")
            sent = 0
            for sub in DBManagerPush.get_subscriptions(db, user_id):
                code = send_web_push(
                    sub, {"title": "🔔 จดนิด", "body": "เปิดแจ้งเตือนเรียบร้อย", "url": "/add?webapp=true"}
                )
                if code in (404, 410):
                    DBManagerPush.delete_subscription(db, sub.endpoint)
                sent += 200 <= code < 300
            if not sent:
                raise HTTPException(status_code=404, detail="ไม่พบเครื่องที่เปิดแจ้งเตือนไว้")
            return {"success": True, "sent": sent}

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
            row = DBManagerRecurring.create_recurring(db, ensure_same_user(user), req.model_dump())
            return {"item": row.model_dump(exclude={"user_id"})}

        @router.delete("/web/recurring/{recurring_id}")
        def delete_recurring(
            recurring_id: str,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            if not DBManagerRecurring.delete_recurring(db, ensure_same_user(user), recurring_id):
                raise HTTPException(status_code=404, detail="ไม่พบรายการประจำนี้")
            return {"success": True}

        @router.get("/forecast")
        def get_forecast(
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            return DBManagerForecast.get_month_forecast(db, ensure_same_user(user))

        # ช่องพิมพ์เร็วบนเว็บ: ให้ LLM ตัวเดียวกับ LINE แยกรายการ + เลือกหมวด — ไม่บันทึกอะไร
        # (def ธรรมดา → FastAPI รันใน threadpool ไม่บล็อก event loop ตอนรอ LLM)
        @router.post("/web/transaction/parse")
        def parse_web_transaction(
            req: WebParseRequest,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            extracted = extract_transactions(settings.TYPHOON_API_KEY, req.text, user_id, db)
            items = extracted.get("transactions") if isinstance(extracted, dict) else extracted
            if not isinstance(items, list):
                logger.error(module="web_parse", message="extract failed", user_id=user_id)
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
            if not DBManagerTransactions.undo_transaction(db, ensure_same_user(user), req.undo_token):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="ไม่พบรายการที่จะเลิกทำ หรือถูกลบไปแล้ว",
                )
            return {"success": True}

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
            result = DBManagerTransactions.update_user_transaction(
                db, ensure_same_user(user), transaction_id, req.model_dump(exclude_none=True)
            )
            if not result["success"]:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=result["message"])
            return result

        @router.delete("/web/transactions/{transaction_id}")
        def delete_transaction_web(
            transaction_id: str,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            result = DBManagerTransactions.delete_user_transaction(
                db, ensure_same_user(user), transaction_id
            )
            if not result["success"]:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=result["message"])
            return result

        @router.get("/dashboard/{user_id}")
        async def get_dashboard(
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
        async def overview_stat(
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

        @router.get("/temp-transaction/{temp_id}")
        async def get_temp_transaction(
            temp_id: str,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            data = DBManagerTransactions.get_user_temp_transaction(db, temp_id, user_id)
            logger.info(
                module="transaction_edit",
                message=f"temp_id: {temp_id}, found: {data is not None}",
                user_id=user_id,
            )
            if data is None:
                raise _temp_not_found()
            # คง field เดิม (raw_data ฯลฯ) ไว้ให้ LIFF เวอร์ชันเก่า + เพิ่มมุมมองสำหรับหน้าแก้ไข
            return {
                **data.model_dump(),
                **build_temp_edit_view(data.raw_data),
            }

        @router.delete("/temp-transaction/{temp_id}")
        async def cancel_temp_transaction(
            temp_id: str,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user)
            if DBManagerTransactions.get_user_temp_transaction(db, temp_id, user_id) is None:
                raise _temp_not_found()
            DBManagerTransactions.delete_temp_transaction(db, temp_id=temp_id)
            logger.info(
                module="transaction_edit", message=f"cancel temp_id: {temp_id}", user_id=user_id
            )
            return {"success": True, "message": "ยกเลิกรายการแล้ว"}

        @router.post("/transactions/confirm-bulk")
        async def confirme_transaction_bulk_edit(
            data: dict,
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            user_id = ensure_same_user(user, data.get("user_id"))
            items = data.get("items")
            temp_id = data.get("temp_id")
            # 🔒 ต้องเป็น temp ของผู้ใช้คนนี้ที่ยังไม่หมดอายุ — ข้อความ LINE จะถูกส่งหา user_id นี้
            if DBManagerTransactions.get_user_temp_transaction(db, temp_id, user_id) is None:
                raise _temp_not_found()
            logger.info(
                module="transaction_confirm_edit",
                message=f"Confirming bulk transaction for user_id: {user_id} with temp_id: {temp_id}",
                user_id=user_id,
            )
            # LIFF เวอร์ชันเก่าไม่ส่ง discounts มา = บันทึกราคาเต็ม (ไม่ถูกตัดงบเพิ่ม)
            saved = confirme_data_from_edit(
                db, temp_id, user_id, items, logger, discounts=data.get("discounts")
            )
            if saved is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="เกิดข้อผิดพลาดในการบันทึก กรุณาลองใหม่อีกครั้ง",
                )
            if not saved:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="บันทึกไม่สำเร็จ รายการนี้อาจถูกบันทึกไปแล้ว",
                )
            return {"success": True, "message": "Confirm bulk transaction"}

        

        @router.post("/budget/setup")
        async def setup_budget(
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
        async def get_user_budgets(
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
        async def get_categories_parent(
            user: dict = Depends(get_current_user),
            db: Session = Depends(get_session),
        ):
            # หมวดส่วนกลาง + หมวดที่ผู้ใช้สร้างเอง (เดิมคืนแค่ส่วนกลาง หมวดของผู้ใช้จึงเลือกไม่ได้)
            return DBManagerCategories.get_user_parent_categories(db, ensure_same_user(user))

        @router.post("/categories/add")
        async def add_category(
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