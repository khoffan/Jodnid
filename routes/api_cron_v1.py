from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Security
from fastapi.concurrency import run_in_threadpool
from fastapi.security import APIKeyHeader
from sqlmodel import Session

from ai.text_nlp import generate_monthly_insight
from core.config_settings import settings
from helper.logger import JodNidLogger, get_logger
from helper.notify import notify_user

from helper.utils import Utilities
from model.db import DBManagerBudget, DBManagerDashboard, DBManagerForecast, DBManagerRecurring
from model.models import get_session

header_scheme = APIKeyHeader(name="X-Cron-Token", auto_error=False)


async def verify_cron_token(request: Request, token: str = Security(header_scheme)):
    expected_token = settings.CRON_SECRET_TOKEN
    if not token or token != expected_token:
        # ห้าม log ค่า token — บอกแค่ว่าไม่มีหรือผิด (logger เขียน DB แบบ sync → threadpool)
        await run_in_threadpool(
            get_logger().info,
            module="cron_auth",
            message=f"cron token {'missing' if not token else 'invalid'}: {request.url.path}",
        )
        raise HTTPException(status_code=403, detail="Forbidden: Invalid or missing cron token")
    return token


class CronAPis:
    def __init__(self, logger: JodNidLogger):
        self.router = APIRouter(
            prefix="/api/cron", tags=["Cron"], dependencies=[Depends(verify_cron_token)]
        )
        self.logger = logger

    def setup_router(self):
        router = self.router
        logger = self.logger

        # ซ่อม UserBudget.current_spent ของทุกคนให้ตรงกับรายการจริง (ตั้งให้รันทุกคืน)
        @router.post("/sync-budgets")
        # ใช้ def ธรรมดา → FastAPI รันใน threadpool งาน DB ยาวๆ จึงไม่บล็อก event loop
        def sync_budgets(db: Session = Depends(get_session)):
            now = datetime.now()
            result = DBManagerBudget.sync_all_budgets(db, now.month, now.year)
            logger.info(module="cron_sync_budgets", message=f"sync budgets: {result}")
            return {"success": True, "data": result}

        # จดรายการประจำที่ถึงวันแล้ว (ตั้งให้รันวันละครั้ง ช่วงเช้า) — รันซ้ำในวันเดียวกันไม่จดเบิ้ล
        @router.post("/recurring")
        def run_recurring(db: Session = Depends(get_session)):
            done = DBManagerRecurring.run_due(db)
            for row in done:
                notify_user(
                    db,
                    row.user_id,
                    title="📌 จดรายการประจำให้แล้ว",
                    body=f"{row.item_name} {row.amount:,.0f} บาท",
                    url="/",
                )
            logger.info(module="cron_recurring", message=f"recurring: saved {len(done)} items")
            return {"success": True, "data": {"saved": len(done)}}

        # เตือนหมวดที่คาดว่าจะเกินงบก่อนสิ้นเดือน
        # แนะนำตั้งสัปดาห์ละครั้ง + ช่วงวันที่ 20 — รันทุกวันจะเตือนซ้ำทุกวัน
        @router.post("/budget-forecast")
        def budget_forecast(db: Session = Depends(get_session)):
            now = datetime.now()
            user_ids = DBManagerForecast.get_users_with_budget(db, now.month, now.year)
            warned = []
            for user_id in user_ids:
                forecast = DBManagerForecast.get_month_forecast(db, user_id, now=now)
                text = Utilities.create_forecast_text(forecast, only_risky=True)
                if text and notify_user(
                    db,
                    user_id,
                    title="⚠️ คาดว่างบจะเกินก่อนสิ้นเดือน",
                    body=text.split("\n", 1)[1].strip(),
                    url="/overview",
                ):
                    warned.append(user_id)
            logger.info(
                module="cron_budget_forecast",
                message=f"budget forecast: warned {len(warned)}/{len(user_ids)} users",
                payload={"warned": warned},
            )
            return {"success": True, "data": {"users": len(user_ids), "warned": len(warned)}}

        # cron job service
        @router.post("/remind-to-record")
        def remind_logic(db: Session = Depends(get_session)):
            all_users = Utilities.get_all_users(db)
            count_reminded = 0
            for user in all_users:
                user_id = user.line_user_id
                daily_amount = Utilities.get_daily_usage(db, user_id)

                if daily_amount is None:
                    # 4. ถ้ายังไม่จด (None) -> ส่ง Push Notification ทันที
                    notify_user(
                        db,
                        user_id,
                        title="📝 วันนี้ยังไม่ได้จดเลยนะ",
                        body="อย่าลืมจด 'จดนิด' เพื่อวินัยทางการเงินที่แม่นยำนะครับ",
                    )
                    count_reminded += 1
            # log บรรทัดเดียวตอนจบ — logger commit ทุกบรรทัด ห้ามเรียกในลูปทุกคน
            logger.info(
                module="cron_remind",
                message=f"remind: เตือน {count_reminded}/{len(all_users)} คน",
            )
            return {
                "status": "success",
                "total_users": len(all_users),
                "reminded_count": count_reminded,
            }

        # --- เส้นที่ 3: สรุปรายเดือน (Run ทุกสิ้นเดือน หรือตามสั่ง) ---
        @router.post("/summary-monthly")
        # def ธรรมดา → รันใน threadpool เพราะเรียก LLM ทีละคน (sync) จะได้ไม่บล็อก event loop
        def monthly_summary(db: Session = Depends(get_session)):
            all_users = Utilities.get_all_users(db)
            processed_count = 0
            now = datetime.now()

            insight_failed = 0

            for user in all_users:
                user_id = user.line_user_id
                # ดึงข้อมูลจากฟังก์ชันสรุปที่คุยกันก่อนหน้า
                data = DBManagerDashboard.get_dashboard_data(db, user_id, type="monthly")

                if data["total_amount"] > 0:
                    notify_user(
                        db,
                        user_id,
                        title="📊 สรุปรายงานรายเดือน",
                        body=f"เดือนนี้ใช้ไป {data['total_amount']:,.0f} บาท แตะเพื่อดูรายละเอียด",
                        url="/summary",
                    )
                    processed_count += 1

                    # คำแนะนำจาก AI เป็นของเสริม — เรียกไม่สำเร็จก็ข้าม ไม่กระทบสรุปที่ส่งไปแล้ว
                    stats = DBManagerForecast.get_month_insight_stats(
                        db, user_id, now.month, now.year
                    )
                    insight = generate_monthly_insight(settings.TYPHOON_API_KEY, stats)
                    if insight:
                        notify_user(
                            db,
                            user_id,
                            title="💡 จดนิดชวนดูเดือนนี้",
                            body=insight,
                            url="/summary",
                        )
                    else:
                        # สาเหตุ (ถ้า LLM ล่ม) ถูก log ใน generate_monthly_insight แล้ว
                        # ตรงนี้แค่นับ
                        insight_failed += 1
            # log บรรทัดเดียวตอนจบ — logger commit ทุกบรรทัด ห้ามเรียกในลูปทุกคน
            logger.info(
                module="cron_monthly_summary",
                message=f"monthly summary: ส่ง {processed_count}/{len(all_users)} คน",
                payload={"insight_failed": insight_failed},
            )
            return {"status": "success", "users_notified": processed_count}
