"""อ่าน SystemLog และสรุปเมตริกภาพรวมสำหรับ admin console"""

from datetime import datetime, timedelta
from typing import Any, Dict, List

from sqlmodel import Session, col, desc, func, select

from helper.logger import get_logger
from model.models import PushSubscription, SystemLog, Transactions, Users

# ดึงมาอ่านในหน่วยความจำเท่านี้ตอนสรุปเมตริก — payload เป็น JSON column
# ซึ่ง query เข้าไปข้างในได้ไม่เหมือนกันระหว่าง SQLite กับ Postgres จึงสรุปฝั่ง Python แทน
OCR_METRIC_SAMPLE_SIZE = 500


class DBManagerMonitoring:
    @staticmethod
    def get_system_logs(
        session: Session,
        level: str = None,
        module: str = None,
        user_id: str = None,
        search: str = None,
        limit: int = 50,
        offset: int = 0,
        days: int = None,
    ) -> Dict[str, Any]:
        """ดึง SystemLog แบบแบ่งหน้า พร้อมตัวกรองที่หน้า console ใช้ (`days` = ย้อนหลังกี่วัน)"""
        limit = max(1, min(limit, 200))
        conditions = []
        if days:
            conditions.append(SystemLog.timestamp >= datetime.now() - timedelta(days=days))
        if level:
            conditions.append(SystemLog.level == level.upper())
        if module:
            conditions.append(SystemLog.module == module)
        if user_id:
            conditions.append(SystemLog.user_id == user_id)
        if search:
            conditions.append(col(SystemLog.message).contains(search))

        count_statement = select(func.count()).select_from(SystemLog)
        statement = select(SystemLog).order_by(desc(SystemLog.timestamp))
        for condition in conditions:
            count_statement = count_statement.where(condition)
            statement = statement.where(condition)

        total = session.exec(count_statement).one()
        logs = session.exec(statement.offset(offset).limit(limit)).all()

        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [log.dict() for log in logs],
        }

    @staticmethod
    def get_log_modules(session: Session) -> List[str]:
        """รายชื่อ module ที่มีอยู่จริง เอาไปทำ dropdown ตัวกรอง"""
        statement = select(SystemLog.module).distinct().order_by(SystemLog.module)
        return [row for row in session.exec(statement).all() if row]

    @staticmethod
    def _ocr_metrics(session: Session, since: datetime) -> Dict[str, Any]:
        """
        สรุปคุณภาพการอ่านใบเสร็จจาก telemetry ที่ `extract_text_from_image` เขียนไว้

        `total_matched=False` คือรายการที่ยอดไม่ลงตัวจนระบบไม่ยอมบันทึกทันที
        เป็นตัวชี้วัดตรงที่สุดว่า AI อ่านตัวเลขเพี้ยนบ่อยแค่ไหน
        """
        statement = (
            select(SystemLog)
            .where(SystemLog.module == "ocr_pipeline", SystemLog.timestamp >= since)
            .order_by(desc(SystemLog.timestamp))
            .limit(OCR_METRIC_SAMPLE_SIZE)
        )
        logs = session.exec(statement).all()

        total = len(logs)
        failed = 0
        mismatched = 0
        checked_totals = 0
        latencies: List[int] = []

        for log in logs:
            payload = log.payload if isinstance(log.payload, dict) else {}
            if payload.get("fail_reason"):
                failed += 1
            latency = payload.get("latency_total_ms")
            if isinstance(latency, int):
                latencies.append(latency)
            matched = payload.get("total_matched")
            if matched is not None:
                checked_totals += 1
                if matched is False:
                    mismatched += 1

        latencies.sort()
        return {
            "sample_size": total,
            "success_rate": round((total - failed) / total * 100, 1) if total else None,
            "failed": failed,
            "total_mismatch_rate": (
                round(mismatched / checked_totals * 100, 1) if checked_totals else None
            ),
            "total_mismatched": mismatched,
            "median_latency_ms": latencies[len(latencies) // 2] if latencies else None,
        }

    @staticmethod
    def get_admin_metrics(session: Session, days: int = 7) -> Dict[str, Any]:
        """ตัวเลขภาพรวมสำหรับหน้า Stats ของ admin console"""
        now = datetime.now()
        since = now - timedelta(days=days)
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        month_start = today_start.replace(day=1)

        def scalar(statement, default=0):
            try:
                value = session.exec(statement).one()
            except Exception as e:
                # คืนค่าเริ่มต้นให้หน้า console แสดงได้ แต่ต้องมีร่องรอย
                # ไม่งั้น 0 ที่เห็นแยกไม่ออกว่าข้อมูลเป็น 0 จริงหรือ query พัง
                get_logger().error(module="db_monitoring", message=f"metric query failed: {e}")
                return default
            return value if value is not None else default

        users_total = scalar(select(func.count()).select_from(Users))
        users_onboarded = scalar(
            select(func.count()).select_from(Users).where(Users.is_onboarded == True)  # noqa: E712
        )
        users_new = scalar(
            select(func.count()).select_from(Users).where(Users.created_at >= since)
        )

        tx_today = scalar(
            select(func.count()).select_from(Transactions).where(Transactions.transaction_date >= today_start)
        )
        tx_month = scalar(
            select(func.count()).select_from(Transactions).where(Transactions.transaction_date >= month_start)
        )
        amount_month = scalar(
            select(func.sum(Transactions.amount)).where(
                Transactions.transaction_date >= month_start,
                Transactions.transaction_type == "expense",
            ),
            0.0,
        )

        # ช่องทางที่จด (text/image = LINE, web/web_image = เว็บ) — ดูว่าย้ายมาเว็บครบหรือยังก่อนปิด bot
        try:
            sources = dict(
                session.exec(
                    select(Transactions.source_type, func.count())
                    .where(Transactions.transaction_date >= month_start)
                    .group_by(Transactions.source_type)
                ).all()
            )
        except Exception as e:
            get_logger().error(module="db_monitoring", message=f"source query failed: {e}")
            sources = {}

        errors = scalar(
            select(func.count())
            .select_from(SystemLog)
            .where(SystemLog.level == "ERROR", SystemLog.timestamp >= since)
        )

        return {
            "range_days": days,
            "users": {
                "total": users_total,
                "onboarded": users_onboarded,
                "new_in_range": users_new,
            },
            "transactions": {
                "today": tx_today,
                "this_month": tx_month,
                "amount_this_month": round(float(amount_month or 0), 2),
                "sources_this_month": {str(k or "text"): v for k, v in sources.items()},
            },
            "ocr": DBManagerMonitoring._ocr_metrics(session, since),
            "errors_in_range": errors,
            "push_devices": scalar(select(func.count()).select_from(PushSubscription)),
            "daily": DBManagerMonitoring._daily_transactions(session, today_start),
            "cron": DBManagerMonitoring.get_cron_status(session),
        }

    @staticmethod
    def _daily_transactions(session: Session, today_start: datetime, days: int = 7) -> List[Dict]:
        """จำนวนรายการต่อวัน 7 วันล่าสุด แยกจดด้วยข้อความกับสแกนรูป (กราฟหน้า Overview)"""
        start = today_start - timedelta(days=days - 1)
        out = [
            {"date": (start + timedelta(days=i)).date().isoformat(), "text": 0, "scan": 0}
            for i in range(days)
        ]
        index = {row["date"]: row for row in out}
        try:
            rows = session.exec(
                select(Transactions.transaction_date, Transactions.source_type).where(
                    Transactions.transaction_date >= start
                )
            ).all()
        except Exception as e:
            get_logger().error(module="db_monitoring", message=f"daily query failed: {e}")
            return out
        # นับฝั่ง Python — group by วันที่ เขียนไม่เหมือนกันระหว่าง SQLite กับ Postgres
        for when, source in rows:
            row = index.get(when.date().isoformat())
            if row:
                row["scan" if "image" in (source or "") else "text"] += 1
        return out

    # module ที่ cron แต่ละตัว log ตอนจบ (routes/api_cron_v1.py)
    CRON_MODULES = {
        "cron_recurring": "/recurring",
        "cron_sync_budgets": "/sync-budgets",
        "cron_remind": "/remind-to-record",
        "cron_budget_forecast": "/budget-forecast",
        "cron_monthly_summary": "/summary-monthly",
    }

    @staticmethod
    def get_cron_status(session: Session) -> List[Dict[str, Any]]:
        """รอบล่าสุดของแต่ละ cron + จำนวนครั้งที่ถูกเรียกในวันนั้น (เกิน 1 = เรียกซ้ำ เช่น retry ตอน timeout)"""
        out = []
        for module, path in DBManagerMonitoring.CRON_MODULES.items():
            try:
                last = session.exec(
                    select(SystemLog)
                    .where(SystemLog.module == module)
                    .order_by(desc(SystemLog.timestamp))
                    .limit(1)
                ).first()
                runs_that_day = 0
                if last:
                    day = last.timestamp.replace(hour=0, minute=0, second=0, microsecond=0)
                    runs_that_day = session.exec(
                        select(func.count())
                        .select_from(SystemLog)
                        .where(
                            SystemLog.module == module,
                            SystemLog.timestamp >= day,
                            SystemLog.timestamp < day + timedelta(days=1),
                        )
                    ).one()
            except Exception as e:
                get_logger().error(module="db_monitoring", message=f"cron status failed: {e}")
                last, runs_that_day = None, 0
            out.append(
                {
                    "path": path,
                    "module": module,
                    "last_run": last.timestamp if last else None,
                    "message": last.message if last else None,
                    "level": last.level if last else None,
                    "runs_that_day": runs_that_day,
                }
            )
        return out
