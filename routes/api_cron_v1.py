from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Security
from fastapi.security import APIKeyHeader
from sqlmodel import Session

from ai.text_nlp import generate_monthly_insight
from core.config_settings import settings
from helper.logger import JodNidLogger
from helper.notify import notify_user

# function
from helper.utils import LineUtils, Utilities
from model.db import DBManagerBudget, DBManagerDashboard, DBManagerForecast, DBManagerRecurring
from model.models import get_session

header_scheme = APIKeyHeader(name="X-Cron-Token", auto_error=False)


async def verify_cron_token(token: str = Security(header_scheme)):
    expected_token = settings.CRON_SECRET_TOKEN
    if not token or token != expected_token:
        raise HTTPException(status_code=403, detail="Forbidden: Invalid or missing cron token")
    return token


class CronAPis:
    def __init__(
        self,
        logger: JodNidLogger,
        line_access_token: str,
    ):
        self.router = APIRouter(
            prefix="/api/cron", tags=["Cron"], dependencies=[Depends(verify_cron_token)]
        )
        self.line_access_token = line_access_token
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
                text = LineUtils.create_forecast_text(forecast, only_risky=True)
                if text and notify_user(
                    db,
                    user_id,
                    title="⚠️ คาดว่างบจะเกินก่อนสิ้นเดือน",
                    body=text.split("\n", 1)[1].strip(),
                    url="/overview",
                    line_content=text,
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
        async def remind_logic(db: Session = Depends(get_session)):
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
                        line_content="📝 วันนี้ยังไม่ได้บันทึกรายการเลยนะ อย่าลืมจด 'จดนิด' เพื่อวินัยทางการเงินที่แม่นยำนะครับ",
                        alt_text="เตือนบันทึกรายจ่ายวันนี้",
                    )
                    count_reminded += 1
                    logger.info(
                        module="cron",
                        message=f"Reminder logic executed: {count_reminded}/{len(all_users)} users reminded",
                        user_id=user_id,
                    )
                else:
                    logger.info(
                        module="cron",
                        message=f"User {user_id} has already recorded their expenses today.",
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

            for user in all_users:
                user_id = user.line_user_id
                logger.info(
                    module="cron",
                    message=f"Monthly summary cron job started for {len(all_users)} users",
                    user_id=user_id,
                )
                # ดึงข้อมูลจากฟังก์ชันสรุปที่คุยกันก่อนหน้า
                data = DBManagerDashboard.get_dashboard_data(db, user_id, type="monthly")
                print(f"Monthly summary for user {user_id}: {data}")

                if data["total_amount"] > 0:
                    flex_content = LineUtils.create_summary_flex(
                        title="📊 สรุปรายงานรายเดือน",
                        data=data,
                        current_month_spent=data.get("remaining_budget", 0.0),
                        total_budget=data.get("total_budget", 0.0),
                    )

                    # Web Push เป็นข้อความสั้น + ลิงก์ไปหน้าสรุป, ตกไป LINE ส่ง Flex เดิม
                    notify_user(
                        db,
                        user_id,
                        title="📊 สรุปรายงานรายเดือน",
                        body=f"เดือนนี้ใช้ไป {data['total_amount']:,.0f} บาท แตะเพื่อดูรายละเอียด",
                        url="/summary/monthly",
                        line_content=flex_content,
                        alt_text="สรุปยอดรายเดือน",
                    )
                    processed_count += 1

                    # คำแนะนำจาก AI เป็นของเสริม — เรียกไม่สำเร็จก็ข้าม
                    # ไม่กระทบ Flex สรุปที่ส่งไปแล้ว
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
                            url="/summary/monthly",
                            alt_text="คำแนะนำประจำเดือน",
                        )
                    else:
                        logger.error(
                            module="cron_monthly_insight",
                            message="generate_monthly_insight returned nothing",
                            user_id=user_id,
                        )
                    logger.info(
                        module="cron",
                        message=f"Monthly summary cron job completed: {processed_count}/{len(all_users)} users notified",
                        user_id=user_id,
                    )
                else:
                    logger.info(
                        module="cron",
                        message=f"User {user_id} has no expenses recorded this month.",
                        user_id=user_id,
                    )
            return {"status": "success", "users_notified": processed_count}
