"""งานสแกนสลิปเบื้องหลัง: ส่งรูปแล้วปิดแอปได้ — อ่านเสร็จแล้วแจ้งเตือน ผู้ใช้กลับมาตรวจแล้วค่อยบันทึก"""

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from sqlmodel import Session, delete, desc, select

from model.models import ScanJob

# งานที่ค้าง processing นานกว่านี้ = server restart ระหว่างอ่าน (BackgroundTasks หายไปกับ process)
# ตีเป็นไม่สำเร็จ ไม่ให้ค้างหมุนตลอดไป — OCR ปกติใช้ไม่เกิน ~1 นาที
SCAN_JOB_STALE_MINUTES = 5
# ผลที่ไม่มีใครมาตรวจ ลบทิ้งหลังจากนี้ (ข้อมูลที่ OCR อ่านได้เป็นของผู้ใช้ ไม่เก็บค้างนาน)
SCAN_JOB_KEEP_DAYS = 7
STALE_ERROR = "อ่านไม่สำเร็จ ระบบขัดข้องระหว่างอ่าน กรุณาสแกนใหม่"


def _to_dict(job: ScanJob) -> Dict[str, Any]:
    return {
        "id": job.id,
        "status": job.status,
        "result": job.result,
        "error": job.error,
        "created_at": job.created_at,
        "finished_at": job.finished_at,
    }


class DBManagerScanJobs:
    @staticmethod
    def create_job(session: Session, user_id: str) -> ScanJob:
        job = ScanJob(user_id=user_id)
        session.add(job)
        session.commit()
        session.refresh(job)
        return job

    @staticmethod
    def finish_job(
        session: Session,
        job_id: str,
        *,
        result: Optional[Dict[str, Any]] = None,
        error: Optional[str] = None,
        attachment_id: Optional[str] = None,
    ) -> Optional[ScanJob]:
        """บันทึกผล (result) หรือความล้มเหลว (error) — ผู้ใช้กดทิ้งไปก่อนอ่านเสร็จ = ไม่มีแถวแล้ว คืน None"""
        job = session.get(ScanJob, job_id)
        if not job:
            return None
        job.status = "failed" if error else "done"
        job.result = result
        job.error = error
        job.attachment_id = attachment_id
        job.finished_at = datetime.now()
        session.add(job)
        session.commit()
        session.refresh(job)
        return job

    @staticmethod
    def _expire(session: Session, user_id: str) -> None:
        now = datetime.now()
        session.exec(
            delete(ScanJob).where(
                ScanJob.user_id == user_id,
                ScanJob.created_at < now - timedelta(days=SCAN_JOB_KEEP_DAYS),
            )
        )
        stale = session.exec(
            select(ScanJob).where(
                ScanJob.user_id == user_id,
                ScanJob.status == "processing",
                ScanJob.created_at < now - timedelta(minutes=SCAN_JOB_STALE_MINUTES),
            )
        ).all()
        for job in stale:
            job.status, job.error, job.finished_at = "failed", STALE_ERROR, now
            session.add(job)
        session.commit()

    @staticmethod
    def get_job(session: Session, user_id: str, job_id: str) -> Optional[Dict[str, Any]]:
        """ของคนอื่น = ไม่พบ (ไม่บอกว่ามีอยู่)"""
        DBManagerScanJobs._expire(session, user_id)
        job = session.get(ScanJob, job_id)
        if not job or job.user_id != user_id:
            return None
        return _to_dict(job)

    @staticmethod
    def list_jobs(session: Session, user_id: str) -> List[Dict[str, Any]]:
        """งานที่ยังไม่ได้ตรวจ ใหม่สุดก่อน (กล่อง "สลิปรอตรวจ" ในหน้า จด)"""
        DBManagerScanJobs._expire(session, user_id)
        jobs = session.exec(
            select(ScanJob).where(ScanJob.user_id == user_id).order_by(desc(ScanJob.created_at))
        ).all()
        return [_to_dict(job) for job in jobs]

    @staticmethod
    def delete_job(session: Session, user_id: str, job_id: str) -> bool:
        """ผู้ใช้บันทึกแล้ว / กดทิ้ง — รูปใน Attachments ยังอยู่ (บันทึกแล้วรายการอ้างถึงรูปนั้น)"""
        job = session.get(ScanJob, job_id)
        if not job or job.user_id != user_id:
            return False
        session.delete(job)
        session.commit()
        return True
