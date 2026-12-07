# from helper.utils import get_config_value
import re
from typing import Any, Dict, List

from linebot.v3.messaging import (
    PostbackAction,
    QuickReply,
    QuickReplyItem,
)
from sqlmodel import Session

from ai.ocr import extract_text_from_image
from ai.text_nlp import extract_transactions, is_transaction_message
from helper.logger import JodNidLogger
from helper.utils import LineUtils, Utilities
from model.db import (
    DBManagerDashboard,
    DBManagerForecast,
    DBManagerTransactions,
    DBManagerUsers,
    merge_edit_discounts,
    select_billable_items,
)
from model.models import Users

# Use DBManager classes' static methods and pass `db: Session` from callers


def get_quick_reply(
    skip_confirmation: bool, undo_token: str = None, show_summary: bool = True
) -> QuickReply:
    if skip_confirmation:
        button_text = "🛡️ ปิดโหมดบันทึกด่วน"
        postback_data = "action=set_bypass&value=false"
    else:
        button_text = "⚡ เปิดโหมดบันทึกด่วน"
        postback_data = "action=set_bypass&value=true"

    items = [
        QuickReplyItem(
            action=PostbackAction(
                label=button_text,
                data=postback_data,
                display_text=f"ขอ{button_text}ครับ",
            )
        )
    ]

    if show_summary:
        items.append(
            QuickReplyItem(
                action=PostbackAction(
                    label="📊 สรุปยอดวันนี้",
                    data="action=summary_daily",
                    display_text="ขอสรุปยอดวันนี้หน่อยครับ",
                )
            )
        )

    if undo_token is not None:
        items.append(
            QuickReplyItem(
                action=PostbackAction(
                    label="↩️ ยกเลิกรายการนี้",
                    data=f"action=undo&token={undo_token}",
                    display_text="ขอ↩️ ยกเลิกรายการนี้",
                )
            )
        )

    return QuickReply(items=items)


FEATURE_DISABLED_MESSAGE = "ขออภัยครับ ฟีเจอร์นี้ปิดปรับปรุงชั่วคราว กรุณาลองใหม่อีกครั้งภายหลัง"


def feature_enabled(key: str) -> bool:
    """
    อ่านสวิตช์เปิด-ปิดฟีเจอร์จากตาราง SystemConfiguration ผ่าน admin console

    ค่าเริ่มต้นคือ "เปิด" เสมอ เพื่อให้ระบบยังทำงานได้แม้ยังไม่ได้สร้าง config ตัวนั้น
    (ชื่อ key อ่านว่า `is_..._active` = true คือเปิดใช้งาน ไม่ใช่ปิดปรับปรุง)
    """
    return bool(Utilities.get_config_value(key=key, default=True))


def resolve_confirmation(final_transactions: Any, user_record: Users) -> tuple[bool, bool]:
    """
    ตัดสินว่าจะบันทึกทันทีตามโหมดบันทึกด่วนได้ไหม คืน `(skip_confirm, needs_review)`

    ต่อให้ผู้ใช้เปิดโหมดบันทึกด่วนไว้ ถ้าผลรวมของรายการไม่ลงตัวกับยอดสุทธิที่อ่านได้จากสลิป
    แปลว่า AI อ่านตัวเลขเพี้ยน ต้องพาไปเส้นทางยืนยันก่อน ดีกว่าตัดงบผิดแบบเงียบๆ โดยผู้ใช้ไม่รู้ตัว
    ส่วนกรณีที่ไม่มียอดสุทธิให้เทียบ (เช่นพิมพ์ว่า "ค่าข้าว 60") ถือว่าตรวจไม่ได้ ไม่บังคับยืนยัน
    """
    skip_confirm = bool(getattr(user_record, "use_bypass_mode", False))
    if not isinstance(final_transactions, dict):
        return skip_confirm, False

    _billable_items, total_matched = select_billable_items(
        final_transactions.get("transactions"), final_transactions.get("grand_total")
    )
    needs_review = total_matched is False
    return (skip_confirm and not needs_review), needs_review


def send_review_warning(user_id: str) -> None:
    """เตือนผู้ใช้ว่ายอดที่อ่านได้ไม่ลงตัว ก่อนส่งบิลให้กดยืนยัน"""
    LineUtils.send_push_notification(
        user_id,
        content=(
            "⚠️ ยอดรวมที่จดนิดอ่านได้ไม่ตรงกับยอดสุทธิในสลิปครับ\n"
            "รบกวนตรวจสอบตัวเลขก่อนกดบันทึกนะครับ"
        ),
        alt_text="ยอดรวมอาจไม่ถูกต้อง",
    )


async def process_webhook_event(
    db: Session,
    event: dict,
    user_id: str,
    reply_token: str,
    line_access_token: str,
    api_key: str,
    logger: JodNidLogger,
):
    event_type = event.get("type")
    profile = LineUtils.get_line_profile(user_id=user_id, line_token=line_access_token)

    # ดึงค่า User (หรือสร้างถ้ายังไม่มี)
    user_data = DBManagerUsers.get_or_create_user(
        db, line_user_id=user_id, profile={"display_name": profile.get("displayName")}
    )

    if event_type == "message":
        message = event.get("message", {})
        msg_type = message.get("type")
        logger.info(module="webhook", message=f"handle message type: {msg_type}", user_id=user_id)
        # --- กรณีเป็น Text ---
        if msg_type == "text":
            user_text = message.get("text")
            logger.info(
                module="webhook", message=f"handle text message: {user_text}", user_id=user_id
            )
            if not feature_enabled("is_text_active"):
                logger.info(
                    module="webhook", message="text feature is disabled", user_id=user_id
                )
                LineUtils.send_push_notification(
                    user_id, content=FEATURE_DISABLED_MESSAGE, alt_text="ปิดปรับปรุงชั่วคราว"
                )
                return
            # Logic: เช็ค Keywords และเรียก AI (ย้ายจาก Webhook มาที่นี่)
            await handle_text_message(
                db, user_id, user_text, reply_token, line_access_token, api_key, logger, user_data
            )

        # --- กรณีเป็น Image (งานที่หนักที่สุด) ---
        elif msg_type == "image":
            message_id = message.get("id")
            logger.info(
                module="webhook", message=f"handle image message id: {message_id}", user_id=user_id
            )
            if not feature_enabled("is_ocr_active"):
                logger.info(module="webhook", message="ocr feature is disabled", user_id=user_id)
                LineUtils.send_push_notification(
                    user_id, content=FEATURE_DISABLED_MESSAGE, alt_text="ปิดปรับปรุงชั่วคราว"
                )
                return
            # ย้าย Logic การทำ OCR และ Extract ไปไว้ในฟังก์ชันย่อย
            await handle_image_message(
                db, user_id, message_id, reply_token, line_access_token, api_key, logger, user_data
            )

    elif event_type == "postback":
        postback_data = event.get("postback", {}).get("data")
        logger.info(
            module="webhook", message=f"handle postback data: {postback_data}", user_id=user_id
        )
        # Logic การจัดการ Confirm/Cancel
        await handle_postback(db, postback_data, user_id, logger)


async def handle_text_message(
    db: Session,
    user_id: str,
    user_text: str,
    reply_token: str,
    line_access_token: str,
    api_key: str,
    logger: JodNidLogger,
    user_record: Users,
):
    try:
        HELPER_KEYWORDS = [
            "ช่วยด้วย",
            "วิธีใช้",
            "ทำอะไรได้บ้าง",
            "สอนหน่อย",
            "help",
            "how to use",
            "how to use จดนิด",
        ]
        GREETING_KEYWORDS = ["สวัสดี", "hello", "hi", "เริ่ม", "start", "start จดนิด"]
        FORECAST_KEYWORDS = ["คาดการณ์", "พยากรณ์", "สิ้นเดือน", "forecast"]
        user_text_lower = user_text.lower().strip()
        # ต้องมีค่าตั้งแต่ต้น เพราะ branch ที่ไม่ใช่รายการรับ-จ่ายด้านล่างก็ใช้ตัวนี้
        quick_reply = get_quick_reply(bool(getattr(user_record, "use_bypass_mode", False)))
        logger.info(
            module="webhook_text_ai",
            message=f"processing text message: {user_text_lower}",
            user_id=user_id,
        )

        # --- 1. คำสั่งช่วยเหลือ (Help/Guidance) ---
        if any(k in user_text_lower for k in HELPER_KEYWORDS):
            logger.info(
                module="webhook_text_ai", message="processing helper keywords", user_id=user_id
            )
            LineUtils.send_push_notification(
                user_id, alt_text="คําแนะนำ", content=LineUtils.get_instruction_flex()
            )  # ส่ง Flex คำแนะนำที่เราคุยกัน

        # --- 2. คำทักทาย (Greetings) ---
        elif any(k in user_text_lower for k in GREETING_KEYWORDS):
            logger.info(
                module="webhook_text_ai", message="processing greeting keywords", user_id=user_id
            )
            profile = LineUtils.get_line_profile(user_id=user_id, line_token=line_access_token)
            user_name = profile.get("displayName", "คุณ")
            greeting_text = (
                f"สวัสดีครับคุณ {user_name}! 🙏\n"
                "ผม 'จดนิด' พร้อมช่วยบันทึกรายจ่ายให้คุณแล้ว\n"
                "ลองพิมพ์ 'ค่าข้าว 60' หรือส่งรูปสลิปมาได้เลยครับ"
            )
            LineUtils.send_push_notification(user_id, content=greeting_text, alt_text="สวัสดีครับ")

        # --- 3. คาดยอดสิ้นเดือน (คำนวณจาก DB ล้วน ไม่เรียก LLM) ---
        # ตัวเลขในข้อความ ("สิ้นเดือน 500") ต้องตกไปเส้นทางจดรายการตามเดิม
        elif any(k in user_text_lower for k in FORECAST_KEYWORDS) and not any(
            ch.isdigit() for ch in user_text
        ):
            logger.info(
                module="webhook_text_forecast",
                message="processing forecast keywords",
                user_id=user_id,
            )
            forecast = DBManagerForecast.get_month_forecast(db, user_id)
            forecast_text = LineUtils.create_forecast_text(forecast) or (
                "🔮 เดือนนี้ยังไม่มีรายการให้คาดการณ์ครับ\nลองจดรายจ่ายสักหน่อยแล้วถามใหม่นะ"
            )
            LineUtils.send_push_notification(
                user_id,
                content=forecast_text,
                alt_text="คาดการณ์ยอดสิ้นเดือน",
                quick_reply=quick_reply,
            )
            # ไม่มีตัวเลข → ถ้าไหลต่อจะโดนข้อความ "ยังไม่เข้าใจ" ด้านล่างซ้ำ
            return

        # --- STEP B: ดักจับรูปแบบยอดฮิตด้วย Regex (เร็วมาก - 0ms) ---
        # Pattern: [ข้อความ] ตามด้วย [ตัวเลข] เช่น "กะเพรา 50" หรือ "โอน 100"
        is_simple_format = re.search(r".+\s+\d+", user_text)

        # --- STEP C: ถ้าไม่เข้าเงื่อนไขง่ายๆ ค่อยใช้ AI เช็ค (ช้า - 1-2s) ---
        # เราจะเรียก AI ก็ต่อเมื่อมีตัวเลขในข้อความเท่านั้น เพื่อประหยัดเวลา
        has_number = any(char.isdigit() for char in user_text)

        is_transaction = False
        if is_simple_format:
            is_transaction = True
        elif has_number:
            logger.info(
                module="webhook_text_ai",
                message="processing has number text message",
                user_id=user_id,
            )
            # ส่ง loading indicator เฉพาะตอนที่ต้องรอ AI นานๆ
            LineUtils.send_loading_indicator_v3(user_id=user_id, seconds=5)
            is_transaction = is_transaction_message(api_key, user_text)

        if is_transaction:
            logger.info(
                module="webhook_text_ai", message="processing transaction message", user_id=user_id
            )
            LineUtils.send_line_reply_v3(reply_token, text="จดนิดกำลังวิเคราะห์รายการให้นะครับ... ⏳")
            # ส่งไปให้ Typhoon วิเคราะห์รายการ
            final_transactions = extract_transactions(api_key, user_text, user_id, db)
            logger.info(
                module="webhook_text_ai",
                message=f"Extracted Transactions: {final_transactions}",
                user_id=user_id,
            )
            items = (
                final_transactions.get("transactions")
                if isinstance(final_transactions, dict)
                else final_transactions
            )
            # ไม่มีรายการที่ยอด > 0 เลย (ยอด 0 / ติดลบตัวเดียว / AI สกัดไม่ได้) → ไม่ส่ง Flex ว่าง
            # และไม่สร้าง temp ที่กดยืนยันแล้วได้ "บันทึกสำเร็จ 0 รายการ"
            billable_items, _matched = select_billable_items(
                items if isinstance(items, list) else [],
                final_transactions.get("grand_total") if isinstance(final_transactions, dict) else None,
            )
            if not billable_items:
                logger.info(
                    module="webhook_text_ai", message="no billable items", user_id=user_id
                )
                LineUtils.send_push_notification(
                    user_id,
                    content=(
                        "🤔 จดนิดไม่พบรายการที่จะบันทึกครับ\n"
                        "จำนวนเงินต้องมากกว่า 0 เช่น 'ค่าข้าว 60'"
                    ),
                    alt_text="ไม่พบรายการที่จะบันทึก",
                    quick_reply=quick_reply,
                )
                return

            skip_confirm, needs_review = resolve_confirmation(final_transactions, user_record)
            quick_reply = get_quick_reply(skip_confirm)
            if skip_confirm:
                result = DBManagerTransactions.confirm_and_save_transaction(
                    db,
                    items=items,
                    user_id=user_id,
                    skip_confirm=skip_confirm,
                    grand_total=(
                        final_transactions.get("grand_total")
                        if isinstance(final_transactions, dict)
                        else None
                    ),
                )
                print(f"Result from confirm_and_save_transaction: {result}")

                logger.info(
                    module="webhook_bypass_mode_text", message=f"result: {result}", user_id=user_id
                )
                undo_token = result.get("undo_token") if isinstance(result, dict) else None
                quick_reply = get_quick_reply(skip_confirm, undo_token=undo_token)
                flex_msg = LineUtils.create_dynamic_flex_receipt(
                    final_transactions, skip_confirm=skip_confirm
                )
                LineUtils.send_push_notification(
                    user_id, content=flex_msg, alt_text="บันทึกรายการสำเร็จ", quick_reply=quick_reply
                )

                LineUtils.reply_budget_for_use(
                    result=result, user_id=user_id, logger=logger, quick_reply=quick_reply
                )
            else:
                if needs_review:
                    logger.info(
                        module="webhook_text_ai",
                        message="total mismatch: forcing manual confirmation",
                        user_id=user_id,
                    )
                    send_review_warning(user_id)

                temp_id = DBManagerTransactions.save_temp_transaction(
                    db, user_id, final_transactions
                )

                flex_msg = LineUtils.create_dynamic_flex_receipt(
                    final_transactions, temp_id=temp_id
                )
                LineUtils.send_push_notification(
                    user_id, content=flex_msg, alt_text="ตรวจสอบรายการ", quick_reply=quick_reply
                )
        else:
            logger.info(
                module="webhook_text_ai", message="Not a transaction message.", user_id=user_id
            )
            guidance_text = (
                "🤖 จดนิด ยังไม่เข้าใจรายการนี้ครับ\n\n"
                "💡 วิธีจดที่ถูกต้อง:\n"
                "• พิมพ์ [รายการ] [จำนวนเงิน]\n"
                "  เช่น 'ค่าข้าว 60' หรือ 'ได้เงินเดือน 30000'\n"
                "• ส่งรูป 'สลิปโอนเงิน' ได้เลย\n\n"
                "⚠️ สิ่งที่จดไม่ได้:\n"
                "• ข้อความทักทายหรือคุยเล่น\n"
                "• ข้อความที่ไม่มีตัวเลขจำนวนเงิน"
            )
            # (Option) คุณอาจจะส่งข้อความกลับไปบอก User ว่าไม่พบรายการในข้อความนี้ก็ได้
            LineUtils.send_push_notification(
                user_id,
                content=guidance_text,
                alt_text="จดนิดยังไม่เข้าใจรายการนี้ครับ",
                quick_reply=quick_reply,
            )
    except Exception as e:
        logger.error(
            module="webhook_text_ai",
            message=f"Error handling text message: {str(e)}",
            user_id=user_id,
        )
        print(f"Error handling text message: {str(e)}")
        LineUtils.send_push_notification(user_id, content="เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง")


async def handle_image_message(
    db: Session,
    user_id: str,
    message_id: str,
    reply_token: str,
    line_access_token: str,
    api_key: str,
    logger: JodNidLogger,
    user_record: Users,
):
    LineUtils.send_loading_indicator_v3(user_id=user_id, seconds=20)
    LineUtils.send_line_reply_v3(reply_token, text="จดนิดกำลังวิเคราะห์รายการให้นะครับ... ⏳")
    image_bytes = LineUtils.get_content_line(message_id, line_token=line_access_token)
    processing_image = Utilities.pre_process_image_file(image_bytes)
    if processing_image is None:
        logger.error(module="webhook_image_ai", message="Failed to download image", user_id=user_id)
        return {"status": "error", "message": "Failed to download image"}
    # NOTE: LINE ไม่ได้ส่งไฟล์รูปมาตรงๆ แต่ส่ง message_id มา
    # คุณต้องเขียนฟังก์ชันไป get รูปจาก LINE API มาก่อน (ใช้ Channel Access Token)
    # จากนั้นค่อยส่งไฟล์นั้นไปที่ extract_text_from_image
    save_file = LineUtils.save_line_image(
        user_id=user_id, message_id=message_id, image_bytes=image_bytes
    )
    if save_file:
        attachment_id = DBManagerTransactions.create_attachment_record(
            db, user_id=user_id, file_path=save_file, file_type="image/jpeg"
        )
        # ตัวอย่าง Flow:
        # image_bytes = download_line_image(message_id)
        ocr_json = extract_text_from_image(
            processing_image,
            f"{message_id}.jpg",
            api_key,
            user_id=user_id,
            session=db,
            logger=logger,
        )
        status = ocr_json.get("success")
        if not status:
            logger.error(
                module="webhook_image_ai",
                message=f"OCR failed: {ocr_json.get('error')}",
                user_id=user_id,
                payload=ocr_json.get("meta"),
            )
            LineUtils.send_push_notification(
                user_id,
                content="ขออภัยครับ ระบบไม่สามารถอ่านข้อมูลจากรูปนี้ได้ กรุณาลองใหม่อีกครั้งด้วยรูปที่ชัดเจนขึ้นครับ",
            )
            return
        ocr_result = ocr_json["text"]
        final_transactions = ocr_result

        items = (
            final_transactions.get("transactions")
            if isinstance(final_transactions, dict)
            else final_transactions
        )
        billable_items, _matched = select_billable_items(
            items if isinstance(items, list) else [],
            final_transactions.get("grand_total") if isinstance(final_transactions, dict) else None,
        )
        if not billable_items:
            # ไม่มีรายการยอด > 0 เลย: ต่างจาก text ตรงที่ยังเก็บ temp ไว้ (ไม่บันทึกแม้เปิดโหมดด่วน)
            # ให้ผู้ใช้เพิ่มรายการเองใน LIFF ได้โดยรายการยังผูกกับรูป — แต่ไม่มีปุ่มยืนยันที่ได้ 0 รายการ
            logger.info(module="webhook_image_ai", message="no billable items", user_id=user_id)
            temp_id = DBManagerTransactions.save_temp_transaction(
                db, user_id, final_transactions, attachment_id=attachment_id, source_type="image"
            )
            LineUtils.send_push_notification(
                user_id,
                content=LineUtils.create_no_items_flex(temp_id),
                alt_text="ไม่พบรายการในรูปนี้",
                quick_reply=get_quick_reply(False),
            )
            return

        skip_confirm, needs_review = resolve_confirmation(final_transactions, user_record)
        quick_reply = get_quick_reply(skip_confirm)
        if skip_confirm:
            items = (
                final_transactions.get("transactions")
                if isinstance(final_transactions, dict)
                else final_transactions
            )
            result = DBManagerTransactions.confirm_and_save_transaction(
                db,
                items=items,
                user_id=user_id,
                skip_confirm=skip_confirm,
                attachment_id=attachment_id,
                grand_total=(
                    final_transactions.get("grand_total")
                    if isinstance(final_transactions, dict)
                    else None
                ),
            )
            print(f"Result from confirm_and_save_transaction: {result}")

            logger.info(
                module="webhook_bypass_mode_ocr", message=f"result: {result}", user_id=user_id
            )
            undo_token = result.get("undo_token") if isinstance(result, dict) else None
            quick_reply = get_quick_reply(skip_confirm, undo_token=undo_token)
            flex_msg = LineUtils.create_dynamic_flex_receipt(
                final_transactions, skip_confirm=skip_confirm
            )
            LineUtils.send_push_notification(
                user_id, content=flex_msg, alt_text="บันทึกรายการสำเร็จ", quick_reply=quick_reply
            )
            print("sending receipt flex message with bypass mode")
            LineUtils.reply_budget_for_use(
                result=result, user_id=user_id, logger=logger, quick_reply=quick_reply
            )
            print("sending receipt flex message with bypass mode - done")
        else:
            if needs_review:
                logger.info(
                    module="webhook_image_ai",
                    message="total mismatch: forcing manual confirmation",
                    user_id=user_id,
                )
                send_review_warning(user_id)

            temp_id = DBManagerTransactions.save_temp_transaction(
                db, user_id, final_transactions, attachment_id=attachment_id, source_type="image"
            )
            flex_msg = LineUtils.create_dynamic_flex_receipt(final_transactions, temp_id=temp_id)
            LineUtils.send_push_notification(
                user_id, content=flex_msg, alt_text="ตรวจสอบรายการ", quick_reply=quick_reply
            )
    else:
        logger.error(module="webhook_image_ai", message="Failed to save image", user_id=user_id)
        LineUtils.send_push_notification(
            user_id,
            content="ขออภัยครับ ระบบไม่สามารถอ่านข้อมูลจากรูปนี้ได้ กรุณาลองใหม่อีกครั้งด้วยรูปที่ชัดเจนขึ้นครับ",
        )


async def handle_postback(db: Session, postback_data: str, user_id: str, logger: JodNidLogger):
    try:
        from urllib.parse import parse_qsl

        params = dict(parse_qsl(postback_data))

        action = params.get("action")
        post_temp_id = params.get("temp_id")
        logger.info(
            module="webhook_postback",
            message=f"processing postback action: {action}, temp_id: {post_temp_id}",
            user_id=user_id,
        )

        # ⚙️ 1. จุดดักจับการกดปุ่มสลับโหมด (Quick Reply Event)
        if action == "set_bypass":
            is_enable = params.get("value") == "true"

            # อัปเดตสถานะลงฐานข้อมูลในตาราง Users ผ่าน manager_users
            DBManagerUsers.update_user_config(
                db, line_user_id=user_id, update_data={"use_bypass_mode": is_enable}
            )

            # เจนตัวปุ่มกลมชุดใหม่ที่ "สลับค่าตรงข้ามซ้อนกลับ" รอไว้
            new_quick_reply = get_quick_reply(is_enable)

            if is_enable:
                reply_text = "⚡ เปิดโหมดบันทึกด่วนเรียบร้อย! ต่อไปเมื่อส่งข้อความหรือสลิป JodNid จะบันทึกให้ทันทีโดยไม่ถามซ้ำครับ"
            else:
                reply_text = "🛡️ เปลี่ยนกลับเป็นโหมดปกติแล้วครับ ต่อไประบบจะแสดงบิลให้คุณยืนยันก่อนบันทึกเสมอครับ"

            LineUtils.send_push_notification(
                user_id=user_id,
                content=reply_text,
                alt_text="เปลี่ยนโหมดการทำงาน",
                quick_reply=new_quick_reply,
            )
            return

        if action == "confirm":
            # 1. บันทึกลง DB และดึงข้อมูลสรุปงบที่อัปเดต
            result = DBManagerTransactions.confirm_and_save_transaction(db, temp_id=post_temp_id)
            logger.info(module="webhook_postback", message=f"result: {result}", user_id=user_id)

            LineUtils.reply_budget_for_use(
                result=result, user_id=user_id, logger=logger, post_temp_id=post_temp_id
            )

        elif action == "cancel":
            logger.info(
                module="webhook_postback",
                message=f"canceling temp_id: {post_temp_id}",
                user_id=user_id,
            )
            DBManagerTransactions.delete_temp_transaction(db, temp_id=post_temp_id)
            LineUtils.send_push_notification(
                user_id=user_id, content="🗑️ ยกเลิกการบันทึกรายการเรียบร้อยครับ", alt_text="ยกเลิกการบันทึก"
            )

        elif action == "undo":
            undo_token = params.get("token")
            logger.info(
                module="webhook_postback",
                message=f"processing undo token: {undo_token}",
                user_id=user_id,
            )
            success = DBManagerTransactions.undo_transaction(
                db, user_id=user_id, undo_token=undo_token
            )
            if success:
                LineUtils.send_push_notification(
                    user_id=user_id,
                    content="↩️ ยกเลิกรายการเรียบร้อยแล้วครับ",
                    alt_text="ยกเลิกรายการเรียบร้อย",
                )
            else:
                LineUtils.send_push_notification(
                    user_id=user_id,
                    content="ขออภัยครับ ไม่พบรายการที่สามารถยกเลิกได้ หรือรายการถูกยกเลิกไปแล้ว",
                    alt_text="ไม่สามารถยกเลิกได้",
                )
        elif action == "summary_daily":
            logger.info(
                module="webhook_postback",
                message=f"processing summary_daily for user_id: {user_id}",
                user_id=user_id,
            )
            summary = DBManagerDashboard.get_dashboard_data(db, user_id=user_id, type="daily")
            if summary:
                print(f"Summary data for user_id {user_id}: {summary}")
                flex_summary = LineUtils.create_summary_flex(
                    title="สรุปยอดวันนี้",
                    data=summary,
                    current_month_spent=summary.get("remaining_budget", 0.0),
                    total_budget=summary.get("total_budget", 0.0),
                )
                print(f"Flex summary for user_id {user_id}: {flex_summary}")
                LineUtils.send_push_notification(
                    user_id=user_id,
                    content=flex_summary,
                    alt_text="สรุปยอดวันนี้",
                )
            else:
                LineUtils.send_push_notification(
                    user_id=user_id,
                    content="ขออภัยครับ ไม่พบข้อมูลการใช้จ่ายวันนี้",
                    alt_text="ไม่พบข้อมูลวันนี้",
                )
    except Exception as e:
        logger.error(
            module="webhook_postback", message=f"Error handling postback: {str(e)}", user_id=user_id
        )
        LineUtils.send_push_notification(user_id, content="ขออภัยครับ เกิดข้อผิดพลาดในการประมวลผล")


def confirme_data_from_edit(
    db: Session,
    post_temp_id: str,
    user_id: str,
    items: List[Dict[str, Any]] = None,
    logger: JodNidLogger = None,
    discounts: List[Dict[str, Any]] = None,
) -> bool | None:
    """บันทึกรายการที่ผู้ใช้แก้ใน LIFF แล้วแจ้งผลทาง LINE

    `discounts` คือบรรทัดส่วนลดจากหน้าแก้ไข ถูกกระจายลงรายการตามสัดส่วนตอนบันทึก
    คืน True = บันทึกแล้ว, False = ไม่พบ temp (หมดอายุ/บันทึกไปแล้ว), None = เกิดข้อผิดพลาด
    """
    if logger is None:
        logger = JodNidLogger()

    try:
        # 1. บันทึกลง DB และดึงข้อมูลสรุปงบที่อัปเดต
        result = DBManagerTransactions.confirm_and_save_transaction(
            db, temp_id=post_temp_id, edit=True, items=merge_edit_discounts(items, discounts)
        )
        logger.info(module="webhook_postback_edit", message=f"result: {result}", user_id=user_id)
        if result:
            count = result.get("count", 0)
            total = result.get("total", 0.0)
            budgets = result.get("budgets", [])

            # 2. ส่ง Reply ยืนยันการบันทึกสำเร็จก่อน (เพื่อปิด Loading ของ LINE)
            text_confirm = f"✅ บันทึกสำเร็จ {count} รายการ\n💰 ยอดรวม ฿{total:,.2f}"
            LineUtils.send_push_notification(
                user_id=user_id, content=text_confirm, alt_text="บันทึกสำเร็จ"
            )
            logger.info(
                module="webhook_postback_edit",
                message=f"text_confirm: {text_confirm}",
                user_id=user_id,
            )
            # 3. ส่ง Push Message สรุปงบประมาณ (ถ้ามีการตั้งงบไว้)
            if budgets:
                for b in budgets:
                    # คำนวณสถานะ
                    amount = b["amount"]
                    spent = b["current_spent"]
                    percent = (spent / amount) * 100 if amount > 0 else 0
                    remaining = amount - spent

                    # สร้างข้อความเตือนตามระดับการใช้จ่าย
                    status_emoji = "📊"
                    if percent >= 100:
                        status_emoji = "⚠️ งบเกินแล้ว!"
                    elif percent >= 80:
                        status_emoji = "🔔 ใกล้เต็มแล้ว!"

                    budget_msg = (
                        f"{status_emoji}\n"
                        f"หมวด: {b['icon']} {b['category_name']}\n"
                        f"ใช้ไป: {percent:.1f}% (฿{spent:,.2f})\n"
                        f"คงเหลือ: ฿{remaining:,.2f}"
                    )
                    logger.info(
                        module="webhook_postback_edit",
                        message=f"budget_msg: {budget_msg}",
                        user_id=user_id,
                    )
                    # ส่งเป็น Push Message (เพราะอาจจะใช้เวลาประมวลผลแยกกัน)
                    LineUtils.send_push_notification(
                        user_id, content=budget_msg, alt_text="สรุปยอดใช้จ่าย"
                    )

                    # TIP: ในอนาคตคุณสามารถเปลี่ยนจากส่ง Text เป็นส่ง
                    # send_line_push_v3(user_id, flex_json=create_budget_flex(b))
                    # เพื่อความสวยงามได้ครับ
            return True
        else:
            logger.info(
                module="webhook_postback_edit",
                message=f"❌ ไม่พบข้อมูลรายการนี้ หรือถูกบันทึกไปแล้วครับ temp_id: {post_temp_id}",
                user_id=user_id,
            )
            LineUtils.send_push_notification(
                user_id=user_id, content="❌ ไม่พบข้อมูลรายการนี้ หรือถูกบันทึกไปแล้วครับ", alt_text="ไม่พบข้อมูล"
            )
            return False
    except Exception as e:
        logger.error(
            module="webhook_postback_edit",
            message=f"Error handling postback: {str(e)}",
            user_id=user_id,
        )
        LineUtils.send_push_notification(user_id, content="ขออภัยครับ เกิดข้อผิดพลาดในการประมวลผล")
        return None
