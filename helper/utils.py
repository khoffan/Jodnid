import io
import os
import re
import shutil
from datetime import datetime
from functools import lru_cache
from io import BytesIO
from typing import List, Optional

import cloudinary.api
import cloudinary.uploader
from fastapi import HTTPException, status
from PIL import Image, ImageEnhance, ImageOps
from sqlmodel import Session, and_, extract, func, or_, select

from core.config_settings import settings
from helper.logger import get_logger
from model.db import DBManagerCategories
from model.models import Categories, SystemConfiguration, Transactions, UserBudget, Users, engine

is_test_mode = settings.TEST_MODE

# ตั้งค่า Cloudinary (เรียกใช้จาก settings ได้เลย)
cloudinary.config(
    cloud_name=settings.CLOUNDIARY_NAME,
    api_key=settings.CLOUDINARY_API_KEY,
    api_secret=settings.CLOUDINARY_API_SECRET,
    secure=True,
)


# LINE user id เป็น "U" + hex 32 ตัว — ตรวจก่อนใช้เป็น prefix/โฟลเดอร์ที่จะลบ
# กันค่าแปลก (ว่าง, มี "/" หรือ "..") ลบเกินโฟลเดอร์ของผู้ใช้คนนั้น
_SAFE_USER_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


class Utilities:
    @staticmethod
    def delete_user_images(user_id: str) -> None:
        """ลบรูปใบเสร็จทั้งหมดของผู้ใช้ (หลังลบบัญชี) — ที่เดียวกับที่ save_receipt_image เก็บไว้

        รันเป็น BackgroundTasks: พังก็ไม่กระทบการลบบัญชีที่ commit ไปแล้ว
        แต่ log ERROR ไว้ให้ admin ลบรูปที่ค้างเอง
        """
        logger = get_logger()
        if not _SAFE_USER_ID.match(user_id or ""):
            logger.error(
                module="account_delete", message="ข้ามการลบรูป: user_id ไม่อยู่ในรูปแบบที่ปลอดภัย"
            )
            return
        try:
            if not is_test_mode:
                # public_id = jodnid/<user_id>/<วันที่>/<image_id> (ดู save_receipt_image)
                prefix = f"jodnid/{user_id}/"
                deleted = 0
                while True:
                    # ลบได้ครั้งละไม่เกิน 1000 รูป — วนจนไม่เหลือ
                    res = cloudinary.api.delete_resources_by_prefix(prefix, resource_type="image")
                    batch = len(res.get("deleted", {}))
                    deleted += batch
                    if not res.get("partial") or batch == 0:
                        break
                logger.info(
                    module="account_delete",
                    message=f"ลบรูปใบเสร็จบน Cloudinary {deleted} รูป",
                )
            else:
                target_dir = os.path.join("uploads", user_id)
                if os.path.isdir(target_dir):
                    shutil.rmtree(target_dir)
        except Exception as e:
            # ไม่ผูก user_id กับ log (บัญชีถูกลบแล้ว)
            # ใส่ prefix ใน payload ให้ admin ตามลบรูปที่ค้าง
            # ลบรูปเสร็จแล้วให้ลบ log แถวนี้ทิ้งด้วย
            logger.error(
                module="account_delete",
                message=f"delete_user_images failed: {e}",
                payload={"cloudinary_prefix": f"jodnid/{user_id}/"},
            )

    @staticmethod
    def save_receipt_image(user_id: str, image_id: str, image_bytes: bytes):
        """
        จัดการบันทึกรูปภาพ:
        - ถ้าเป็น PROD: อัปโหลดขึ้น Cloudinary (ไม่ต้องสร้าง folder ในเครื่อง)
        - ถ้าไม่ใช่ PROD: บันทึกลง local 'uploads/'
        """
        current_date = datetime.now().strftime("%Y-%m-%d")

        try:
            if not is_test_mode:
                # --- PRODUCTION MODE (Cloudinary) ---
                # ใช้ BytesIO เพื่อส่ง bytes เข้าไปใน uploader โดยตรง
                image_stream = BytesIO(image_bytes)

                upload_result = cloudinary.uploader.upload(
                    image_stream,
                    public_id=image_id,
                    folder=f"jodnid/{user_id}/{current_date}",  # แยก folder บน cloud ให้เป็นระเบียบ
                    resource_type="image",
                )

                return upload_result["secure_url"]  # คืนค่า URL เพื่อเก็บลง Database

            else:
                # --- DEVELOPMENT MODE (Local Storage) ---
                base_dir = "uploads"
                target_dir = os.path.join(base_dir, user_id, current_date)

                if not os.path.exists(target_dir):
                    os.makedirs(target_dir, exist_ok=True)

                file_name = f"{image_id}.jpg"
                file_path = os.path.join(target_dir, file_name)

                with open(file_path, "wb") as f:
                    f.write(image_bytes)

                return file_path

        except Exception as e:
            # รูปไม่ถูกเก็บ = รายการที่บันทึกจะไม่มีใบเสร็จแนบ (ผู้ใช้ไม่เห็น error)
            get_logger().error(
                module="receipt_upload", message=f"save_receipt_image failed: {e}", user_id=user_id
            )
            return None

    @staticmethod
    def create_forecast_text(forecast: dict, only_risky: bool = False) -> Optional[str]:
        """
        ข้อความคาดยอดสิ้นเดือนจากผล `DBManagerForecast.get_month_forecast`
        only_risky=True (ใช้กับ cron) → แสดงเฉพาะหมวดที่เกิน/คาดว่าจะเกิน และคืน None ถ้าไม่มี
        """
        risky = [c for c in forecast["categories"] if c["status"] in ("over", "at_risk")]
        shown = risky if only_risky else [
            c for c in forecast["categories"] if c["spent"] or c["budget"]
        ]
        if not shown or (only_risky and not risky):
            return None

        days_left = forecast["days_left"]
        if risky:
            header = "⚠️ คาดว่างบจะเกินก่อนสิ้นเดือน"
        else:
            header = "🔮 คาดการณ์ยอดสิ้นเดือน"
        lines = [header, f"(เหลืออีก {days_left} วัน)" if days_left else "(วันสุดท้ายของเดือน)"]

        for c in shown:
            lines.append("")
            lines.append(f"{c['icon']} {c['name']}")
            budget_part = f" / งบ {c['budget']:,.0f}" if c["budget"] else ""
            lines.append(f"ใช้ไป {c['spent']:,.0f}{budget_part} บาท")
            if c["status"] == "over":
                lines.append(f"🚨 เกินงบแล้ว {c['spent'] - c['budget']:,.0f} บาท")
            elif days_left:
                lines.append(f"→ คาดว่าสิ้นเดือน ~{c['projected']:,.0f} บาท")
                if c["status"] == "at_risk":
                    cut = (c["projected"] - c["budget"]) / days_left
                    lines.append(f"💡 ลดลงวันละ ~{cut:,.0f} บาท จะอยู่ในงบ")

        if not only_risky:
            lines.append("")
            budget_part = (
                f" (งบรวม {forecast['total_budget']:,.0f})" if forecast["total_budget"] else ""
            )
            lines.append(f"📊 รวมคาดว่า ~{forecast['total_projected']:,.0f} บาท{budget_part}")
            lines.append(
                f"ℹ️ คิดจากอัตราใช้จ่าย {forecast['rate_days']} วันล่าสุด "
                "ไม่นับรายการก้อนใหญ่ตั้งแต่ 1,000 บาท"
            )
        return "\n".join(lines)

    @staticmethod
    def get_daily_usage(session: Session, user_id: str):
        """เช็คว่าวันนี้มีการจดหรือยัง และดึงยอดรวม"""
        today = datetime.now()
        statement = select(func.sum(Transactions.amount)).where(
            Transactions.user_id == user_id,
            Transactions.transaction_type == "expense",
            extract("day", Transactions.transaction_date) == today.day,
            extract("month", Transactions.transaction_date) == today.month,
            extract("year", Transactions.transaction_date) == today.year,
        )
        result = session.exec(statement).first()
        return result  # ถ้าเป็น None แปลว่ายังไม่ได้จด, ถ้ามีค่าคือยอดรวมวันนี้

    @staticmethod
    def get_monthly_usage(session: Session, user_id: str):
        """ดึงยอดรวมรายเดือน"""
        today = datetime.now()
        statement = select(func.sum(Transactions.amount)).where(
            Transactions.user_id == user_id,
            Transactions.transaction_type == "expense",
            extract("month", Transactions.transaction_date) == today.month,
            extract("year", Transactions.transaction_date) == today.year,
        )
        return session.exec(statement).first() or 0.0

    # ฟังชั้นนี้ใช้ในการทำงานทางด้าน stats ต่างๆ เช่น ดึงข้อมูลยอดรวมรายวัน รายเดือน หรือคำนวณค่าเฉลี่ย เป็นต้น
    @staticmethod
    def get_user_overview(session: Session, user_id: str):
        today = datetime.now()

        # อ่านอย่างเดียว: current_spent ถูกปรับตอนบันทึก/undo แล้ว ถ้าเพี้ยนให้ซ่อมผ่าน sync_user_budgets
        # (ปุ่มในหน้าผู้ใช้ของ admin หรือ cron /api/cron/sync-budgets) ไม่ใช่ทุกครั้งที่เปิดหน้า

        # 1. ยอดรวมทั้งเดือน และ วันนี้ (เหมือนเดิม)
        monthly_total = Utilities.get_monthly_usage(session, user_id)
        if monthly_total is None:
            monthly_total = 0.0

        daily_total = Utilities.get_daily_usage(session, user_id)
        if daily_total is None:
            daily_total = 0.0

        # 2. ดึงข้อมูล Budget รายหมวดหมู่ (หัวใจสำคัญของระบบใหม่)
        # เราจะ Join UserBudget กับ Categories เพื่อเอาชื่อและ Icon ของ Parent Category มาแสดง
        budget_statement = (
            select(
                Categories.name,
                Categories.icon,
                UserBudget.amount,  # งบที่ตั้งไว้ (Limit)
                UserBudget.current_spent,  # ยอดที่ใช้ไป (Actual Spent)
            )
            .join(Categories, UserBudget.category_id == Categories.id)
            .where(
                UserBudget.user_id == user_id,
                UserBudget.month == today.month,
                UserBudget.year == today.year,
            )
        )

        budget_results = session.exec(budget_statement).all()
        # จัดรูปแบบข้อมูล Categories สำหรับ Frontend
        # จะมีข้อมูลทั้ง limit, spent และ percentage เพื่อให้ Frontend วาด Progress Bar ได้ทันที
        categories_overview = []
        total_budget_limit = 0.0

        for name, icon, limit, spent in budget_results:
            total_budget_limit += float(limit)
            remaining = float(limit) - float(spent)
            percent = (float(spent) / float(limit) * 100) if limit > 0 else 0

            categories_overview.append(
                {
                    "name": name,
                    "icon": icon,
                    "limit": float(limit),
                    "spent": float(spent),
                    "remaining": round(remaining, 2),
                    "percent": round(percent, 1),
                }
            )

        # 3. คำนวณค่าเฉลี่ยรายวัน (Daily Average)
        days_passed = today.day
        daily_average = monthly_total / days_passed if days_passed > 0 else 0.0

        return {
            "monthlyTotal": float(monthly_total),
            "dailyTotal": float(daily_total),
            "dailyAverage": round(float(daily_average), 2),
            "budgetLimit": total_budget_limit,  # ยอดรวมงบทุกหมวดหมู่
            "categories": categories_overview,  # ข้อมูลรายหมวดหมู่แบบละเอียด
        }

    @staticmethod
    def get_all_users(session: Session):
        """ดึงข้อมูลผู้ใช้ทั้งหมด (สำหรับการส่ง Notification)"""
        statement = select(Users)
        return session.exec(statement).all()

    @staticmethod
    def pre_process_image_file(image_data, mode: str = "vlm"):
        """
        เตรียมรูปก่อนส่งเข้า OCR

        - mode="vlm" (ค่าเริ่มต้น): แก้การหมุนตาม EXIF, คงภาพสี, ย่อกว้างสุด 2000px, JPEG q92
          `typhoon-ocr` เป็น vision LLM ไม่ใช่ OCR engine แบบเดิม การแปลงขาวดำ + ดัน contrast
          ทำให้สระ/วรรณยุกต์ไทยและตัวพิมพ์จางบนกระดาษความร้อนหายไป
        - mode="legacy": ของเดิม (grayscale + contrast x2) เก็บไว้เทียบผลและใช้เป็นไม้สอง
        """
        try:
            if isinstance(image_data, bytes):
                img = Image.open(io.BytesIO(image_data))
            else:
                # กรณีส่งเป็น File Object มา
                img = Image.open(image_data)

            # --- 1. หมุนรูปตาม EXIF (รูปจากมือถือมักถูกส่งมาตะแคง 90°) ---
            img = ImageOps.exif_transpose(img)

            is_legacy = mode == "legacy"
            max_width = 1500 if is_legacy else 2000
            quality = 85 if is_legacy else 92

            # --- 2. Resize ---
            if img.width > max_width:
                w_percent = max_width / float(img.width)
                h_size = int((float(img.height) * float(w_percent)))
                img = img.resize((max_width, h_size), Image.Resampling.LANCZOS)

            # กันใบเสร็จที่ยาวผิดปกติจนไฟล์ใหญ่เกินไป
            max_height = 6000
            if img.height > max_height:
                h_percent = max_height / float(img.height)
                w_size = max(1, int(float(img.width) * float(h_percent)))
                img = img.resize((w_size, max_height), Image.Resampling.LANCZOS)

            if is_legacy:
                # --- 3. Convert to Grayscale + Enhance Contrast (พฤติกรรมเดิม) ---
                img = img.convert("L")
                img = ImageEnhance.Contrast(img).enhance(2.0)
            else:
                img = img.convert("RGB")

            # แปลงกลับเป็น Bytes เพื่อส่งไป API ต่อ
            img_byte_arr = io.BytesIO()
            img.save(img_byte_arr, format="JPEG", quality=quality)
            return img_byte_arr.getvalue()  # คืนค่ากลับเป็น bytes
        except Exception as e:
            get_logger().error(module="image_preprocess", message=f"pre_process failed: {e}")
            return image_data

    @staticmethod
    def should_split_image(image_data: bytes, aspect_threshold: float = 3.5) -> bool:
        """
        ตัดสินว่ารูปนี้ควรถูกแบ่งเป็นชิ้นย่อยก่อน OCR หรือไม่
        แบ่งเฉพาะใบเสร็จที่ยาวผิดปกติ (สูงเกิน `aspect_threshold` เท่าของความกว้าง)
        เพราะการแบ่งทำให้โมเดลเสียบริบทของทั้งใบ และเพิ่มโอกาสที่ request จะพัง
        """
        try:
            img = ImageOps.exif_transpose(Image.open(io.BytesIO(image_data)))
            width, height = img.size
            if width <= 0:
                return False
            return (height / float(width)) >= aspect_threshold
        except Exception as e:
            get_logger().error(module="image_preprocess", message=f"aspect check failed: {e}")
            return False

    @staticmethod
    def split_image_into_text_blocks(
        image_data: bytes,
        max_chunks: int = 6,
        min_chunk_height: int = 80,
        overlap_ratio: float = 0.08,
        row_text_ratio: float = 0.015,
        gap_tolerance: int = 18,
    ) -> List[bytes]:
        """
        แบ่งใบเสร็จที่ยาวมากเป็นภาพย่อยตามแนวนอน

        - ตัดที่ "กึ่งกลางช่องว่างระหว่างบล็อคข้อความ" เท่านั้น จึงไม่มีทางตัดโดนตัวหนังสือ
        - ชิ้นที่ได้ครอบคลุมภาพทั้งใบตั้งแต่ y=0 ถึงขอบล่าง (ไม่มีบรรทัดไหนถูกทิ้ง)
          ของเดิมทิ้งบล็อคที่สูงไม่ถึง `min_chunk_height` ทำให้บรรทัดยอดรวมที่อยู่โดดๆ หายไป
        - แต่ละชิ้นซ้อนทับกัน `overlap_ratio` กันข้อมูลตกหล่นที่รอยต่อ
        - ถ้าหาจุดตัดที่ปลอดภัยไม่ได้ ให้ fallback เป็นภาพเดิม 1 ชิ้น
        """
        try:
            if not image_data:
                return []

            original = ImageOps.exif_transpose(Image.open(io.BytesIO(image_data))).convert("RGB")
            width, height = original.size
            if width <= 0 or height <= 0:
                return [image_data]

            gray = ImageEnhance.Contrast(original.convert("L")).enhance(2.0)
            binary = gray.point(lambda p: 0 if p < 185 else 255)

            # หาค่าเฉลี่ยความสว่างของแต่ละแถวด้วยการ resize เหลือกว้าง 1px
            # (ทำใน C ครั้งเดียว แทนการวนอ่านพิกเซลทีละตัวใน Python ซึ่งกินเวลาหลายวินาที)
            row_means = list(binary.resize((1, height), Image.Resampling.BOX).getdata())
            dark_threshold = max(10.0 / width, row_text_ratio)
            is_text_row = [((255 - mean) / 255.0) >= dark_threshold for mean in row_means]

            raw_segments = []
            start = None
            for y, is_text in enumerate(is_text_row):
                if is_text and start is None:
                    start = y
                elif not is_text and start is not None:
                    raw_segments.append((start, y - 1))
                    start = None

            if start is not None:
                raw_segments.append((start, height - 1))

            if not raw_segments:
                return [image_data]

            # รวมบรรทัดที่อยู่ชิดกันให้เป็นบล็อคเดียว
            merged_segments = []
            cur_start, cur_end = raw_segments[0]
            for seg_start, seg_end in raw_segments[1:]:
                if seg_start - cur_end <= gap_tolerance:
                    cur_end = seg_end
                else:
                    merged_segments.append((cur_start, cur_end))
                    cur_start, cur_end = seg_start, seg_end
            merged_segments.append((cur_start, cur_end))

            if len(merged_segments) < 2:
                return [image_data]

            gap_cuts = [
                (merged_segments[i][1] + merged_segments[i + 1][0]) // 2
                for i in range(len(merged_segments) - 1)
            ]
            target_chunks = min(max_chunks, len(gap_cuts) + 1)
            if target_chunks < 2:
                return [image_data]

            # เลือกจุดตัดที่ใกล้เส้นแบ่งแบบเท่าๆ กันที่สุด เพื่อให้แต่ละชิ้นสูงพอๆ กัน
            chosen_cuts = []
            for i in range(1, target_chunks):
                target_y = int(height * i / target_chunks)
                best_cut = min(gap_cuts, key=lambda cut: abs(cut - target_y))
                if best_cut not in chosen_cuts:
                    chosen_cuts.append(best_cut)
            chosen_cuts.sort()

            # ตัดจุดที่จะทำให้ได้ชิ้นเตี้ยเกินไปออก (ยังคงครอบคลุมภาพครบเหมือนเดิม)
            safe_cuts = []
            last_edge = 0
            for cut in chosen_cuts:
                if cut - last_edge >= min_chunk_height:
                    safe_cuts.append(cut)
                    last_edge = cut
            while safe_cuts and (height - safe_cuts[-1]) < min_chunk_height:
                safe_cuts.pop()

            if not safe_cuts:
                return [image_data]

            boundaries = [0] + safe_cuts + [height]
            overlap = int(height / (len(safe_cuts) + 1) * overlap_ratio)

            chunks = []
            for i in range(len(boundaries) - 1):
                top = max(0, boundaries[i] - overlap) if i > 0 else 0
                is_last = i + 2 == len(boundaries)
                bottom = height if is_last else min(height, boundaries[i + 1] + overlap)
                cropped = original.crop((0, top, width, bottom))
                chunk_buf = io.BytesIO()
                cropped.save(chunk_buf, format="JPEG", quality=92)
                chunks.append(chunk_buf.getvalue())

            return chunks if chunks else [image_data]
        except Exception as e:
            get_logger().error(module="image_preprocess", message=f"split image failed: {e}")
            return [image_data]

    @staticmethod
    @lru_cache(maxsize=128)
    def get_config_value(key: str, default=None):
        with Session(engine) as session:
            statement = select(SystemConfiguration).where(SystemConfiguration.key == key)
            config = session.exec(statement).first()

            if not config:
                return default

            # แปลง Type ตามที่ระบุใน DB
            val = config.value
            if config.value_type == "boolean":
                return val.lower() == "true"
            elif config.value_type == "int":
                return int(val)
            elif config.value_type == "json":
                import json

                try:
                    return json.loads(val)
                except json.JSONDecodeError:
                    return val

            return val

    @staticmethod
    def feature_enabled(key: str) -> bool:
        """
        สวิตช์เปิด-ปิดฟีเจอร์จาก admin console (`is_..._active` = true คือเปิด)
        ค่าเริ่มต้นคือ "เปิด" เสมอ เพื่อให้ระบบยังทำงานได้แม้ยังไม่ได้สร้าง config ตัวนั้น
        """
        return bool(Utilities.get_config_value(key=key, default=True))

    @staticmethod
    def clear_config_cache():
        """
        เรียกฟังก์ชันนี้เมื่อมีการ Update หรือ Create Config ใหม่ใน Admin
        เพื่อให้ระบบไปดึงค่าล่าสุดจาก DB
        """
        Utilities.get_config_value.cache_clear()

    @staticmethod
    def handle_custom_category_creation(
        session: Session, name: str, icon: str, user_id: str, parent_id: int = None
    ):
        """
        Utilities สำหรับจัดการและสกรีนความซ้ำซ้อนของหมวดหมู่ระดับ Only User ก่อนบันทึก
        :param db_manager: คลาส DB Management ที่มีฟังก์ชัน insert_category
        """
        # 1. ปรับแต่งและล้างข้อมูลเบื้องต้น
        clean_name = name.strip()
        if not clean_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="ชื่อหมวดหมู่ต้องไม่เป็นช่องว่าง"
            )

        # 2. 🔍 ดักจับข้อมูลซ้ำใน Scope ของ User คนนี้ (Global + Only User)
        statement = select(Categories).where(
            and_(
                Categories.name == clean_name,
                or_(
                    Categories.user_id == None,  # ซ้ำกับหมวดหมู่ส่วนกลางของระบบ
                    Categories.user_id == user_id,  # ซ้ำกับหมวดหมู่ที่ตัวเองเคยสร้างไว้แล้ว
                ),
            )
        )

        duplicated_cat = session.exec(statement).first()

        if duplicated_cat:
            # 🚨 เจอชื่อซ้ำในระบบของเขา ส่ง HTTPException ตัดลูปออกไปทันที
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"คุณมีหมวดหมู่ '{clean_name}' อยู่ในระบบแล้ว ไม่จำเป็นต้องสร้างใหม่",
            )

        # 3. ✅ ตรวจสอบผ่านฉลุย ส่งต่อให้ DB Management ทำหน้าที่คุยกับตารางฐานข้อมูล
        return DBManagerCategories.insert_category(
            session=session, name=clean_name, icon=icon, parent_id=parent_id, user_id=user_id
        )

    @staticmethod
    def get_user_accessible_categories(session: Session, user_id: str) -> List[Categories]:
        """
        ดึงหมวดหมู่หลัก (Parent) ทั้งหมดที่ผู้ใช้คนนี้สามารถใช้งานได้ (Global + ของตัวเอง)
        """
        try:
            statement = select(Categories).where(
                and_(
                    Categories.parent_id.is_(None),  # โฟกัสที่หมวดหมู่หลักก่อน
                    or_(
                        Categories.user_id.is_(None),  # หมวดหมู่ระบบ (Global)
                        Categories.user_id == user_id,  # หมวดหมู่ที่ User คนนี้ Custom เอง
                    ),
                )
            ).order_by(Categories.user_id.is_not(None), Categories.sort_order, Categories.id)
            return session.exec(statement).all()
        except Exception as e:
            get_logger().error(
                module="categories",
                message=f"get_user_accessible_categories failed: {e}",
                user_id=user_id,
            )
            return []

    @staticmethod
    def generate_system_prompt_categories(session: Session, user_id: str) -> str:
        """
        แปลงข้อมูลหมวดหมู่ของผู้ใช้ให้อยู่ในรูปแบบ Text List เพื่อนำไปใส่ใน System Prompt ของ AI
        """
        # 1. ดึงหมวดหมู่ทั้งหมดของ User คนนี้
        categories = Utilities.get_user_accessible_categories(session, user_id)

        if not categories:
            # Fallback หากเกิดข้อผิดพลาดใน DB อย่างน้อยให้ AI รู้จักหมวดหมู่พื้นฐาน
            return "- อาหารและเครื่องดื่ม\n- การเดินทาง\n- ช้อปปิ้ง\n- ที่อยู่อาศัย"

        # 2. จัดรูปแบบให้อยู่ในข้อความแบบสแกนง่ายสำหรับ AI
        category_lines = []
        for cat in categories:
            # แสดงผลในรูปแบบ: "- [ไอคอน] ชื่อหมวดหมู่"
            icon_str = cat.icon if cat.icon else "📁"
            category_lines.append(f"- {icon_str} {cat.name}")

        return "\n".join(category_lines)
