import io
import os
from datetime import datetime
from functools import lru_cache
from io import BytesIO
from typing import List, Optional

import cloudinary.uploader
import requests
from fastapi import HTTPException, status
from linebot.v3.messaging import (
    ApiClient,
    Configuration,
    FlexContainer,
    FlexMessage,
    MessagingApi,
    PushMessageRequest,
    QuickReply,
    ReplyMessageRequest,
    ShowLoadingAnimationRequest,
    TextMessage,
)
from PIL import Image, ImageEnhance, ImageOps
from sqlmodel import Session, and_, extract, func, or_, select

from core.config_settings import settings
from helper.logger import JodNidLogger
from model.db import DBManagerCategories, resolve_billable
from model.models import Categories, SystemConfiguration, Transactions, UserBudget, Users, engine

is_test_mode = settings.TEST_MODE
line_access_token = ""
if is_test_mode:
    line_access_token = settings.LINE_CHANNEL_ACCESS_TOKEN_TEST
else:
    line_access_token = settings.LINE_CHANNEL_ACCESS_TOKEN


configuration = Configuration(access_token=line_access_token)

# ตั้งค่า Cloudinary (เรียกใช้จาก settings ได้เลย)
cloudinary.config(
    cloud_name=settings.CLOUNDIARY_NAME,
    api_key=settings.CLOUDINARY_API_KEY,
    api_secret=settings.CLOUDINARY_API_SECRET,
    secure=True,
)


class LineUtils:
    @staticmethod
    def save_line_image(user_id: str, message_id: str, image_bytes: bytes):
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
                    public_id=message_id,  # ใช้ message_id เป็นชื่อไฟล์บน Cloud
                    folder=f"jodnid/{user_id}/{current_date}",  # แยก folder บน cloud ให้เป็นระเบียบ
                    resource_type="image",
                )

                print(f"Successfully uploaded to Cloudinary: {upload_result['secure_url']}")
                return upload_result["secure_url"]  # คืนค่า URL เพื่อเก็บลง Database

            else:
                # --- DEVELOPMENT MODE (Local Storage) ---
                base_dir = "uploads"
                target_dir = os.path.join(base_dir, user_id, current_date)

                if not os.path.exists(target_dir):
                    os.makedirs(target_dir, exist_ok=True)

                file_name = f"{message_id}.jpg"
                file_path = os.path.join(target_dir, file_name)

                with open(file_path, "wb") as f:
                    f.write(image_bytes)

                print(f"Successfully saved image locally: {file_path}")
                return file_path

        except Exception as e:
            print(f"Error handling image: {str(e)}")
            return None

    @staticmethod
    def send_push_notification(
        user_id: str,
        content: any,
        alt_text: str = "แจ้งเตือนจากจดนิด",
        quick_reply: Optional[QuickReply] = None,
    ):
        """
        ฟังก์ชันกลางสำหรับส่ง Push Message
        :param user_id: ID ของผู้ใช้ LINE
        :param content: ถ้าเป็น str จะส่งเป็น Text, ถ้าเป็น dict จะส่งเป็น Flex
        :param alt_text: ข้อความที่จะโชว์บน Notification ของมือถือ
        """

        with ApiClient(configuration) as api_client:
            line_bot_api = MessagingApi(api_client)

            try:
                # ตรวจสอบว่าเป็นข้อความธรรมดาหรือ Flex
                if isinstance(content, str):
                    message = TextMessage(text=content, quickReply=quick_reply)
                elif isinstance(content, dict):
                    message = FlexMessage(
                        altText=alt_text,
                        contents=FlexContainer.from_dict(content),
                        quickReply=quick_reply,
                    )
                else:
                    print("Error: Unsupported content type")
                    return False

                # ส่ง Push Message
                line_bot_api.push_message(PushMessageRequest(to=user_id, messages=[message]))
                return True

            except Exception as e:
                print(f"Failed to send push notification: {str(e)}")
                return False

    @staticmethod
    def get_content_line(msg_id: str, line_token: str):
        line_api = settings.LINE_DATA_API
        url = f"{line_api}/bot/message/{msg_id}/content"

        headers = {"Authorization": f"Bearer {line_token}"}

        response = requests.get(url, headers=headers)
        if response.status_code == 200:
            return response.content  # คืนค่าเป็น binary data (bytes)
        else:
            print(f"Error fetching image: {response.connection}")
            return None

    @staticmethod
    def create_dynamic_flex_receipt(
        data: dict, temp_id: Optional[str] = None, skip_confirm: bool = False
    ):
        # ไม่มี key = ไม่มียอดให้เทียบ (None) เหมือน resolve_confirmation() ไม่ใช่ 0 ซึ่งจะถูกนับว่าไม่ลงตัว
        grand_total = data.get("grand_total")
        transactions = data.get("transactions")
        line_liff_id = settings.LINE_LIFF_ID

        # ใช้ตัวเลือกรายการชุดเดียวกับ save_transaction() เพื่อให้บิลที่ผู้ใช้เห็นตรงกับยอดที่บันทึกเสมอ
        resolved = resolve_billable(transactions, grand_total)
        billable_items = resolved["items"]  # ราคาเต็ม ส่วนลดแสดงเป็นแถวแยกด้านล่าง
        total_matched = resolved["total_matched"]

        # หัวบิลคือยอดที่จะตัดงบจริง ห้ามบีบให้เท่า grand_total — เคยทำให้ยอดไม่ลงตัวถูกซ่อนจากผู้ใช้
        try:
            total = sum(float(t.get("amount", 0)) for t in resolved["billable"])
        except Exception as e:
            print(f"Error calculating total from transactions: {str(e)}")
            total = 0.0

        cat_map = {
            "food": "🍔 อาหาร",
            "อาหาร": "🍔 อาหาร",
            "travel": "🚗 เดินทาง",
            "เดินทาง": "🚗 เดินทาง",
            "shopping": "🛍️ ช้อปปิ้ง",
            "ช้อปปิ้ง": "🛍️ ช้อปปิ้ง",
            "เครื่องดื่ม": "☕ เครื่องดื่ม",  # เพิ่มกรณีที่ Typhoon ส่ง 'เครื่องดื่ม' มา
            "other": "✨ อื่นๆ",
            "อื่นๆ": "✨ อื่นๆ",
        }

        cat_icon = {
            "อาหารและเครื่องดื่ม": "🍔",
            "การเดินทาง": "🚗",
            "ช้อปปิ้งและบันเทิง": "🛍️",
            "ที่อยู่อาศัยและของใช้": "🏠",
            "อื่นๆ": "✨",
        }

        item_rows = []
        for t in billable_items:
            name = str(t.get("item") or t.get("receiver") or "ไม่ระบุ")
            amount = float(t.get("amount", 0))
            # ดึงหมวดหมู่ที่ AI วิเคราะห์มาให้ (ถ้าไม่มีให้เป็น other)
            cat_code = t.get("category", "other")
            cat_display = cat_map.get(cat_code, f"{cat_icon.get(cat_code, '')} {cat_code}")

            # แถวรายการสินค้า
            item_rows.append(
                {
                    "type": "box",
                    "layout": "horizontal",
                    "contents": [
                        {"type": "text", "text": name, "size": "sm", "color": "#555555", "flex": 4},
                        {
                            "type": "text",
                            "text": f"฿{amount:,.2f}",
                            "size": "sm",
                            "color": "#111111",
                            "align": "end",
                            "flex": 2,
                        },
                    ],
                }
            )
            # แถวแสดงหมวดหมู่ (ตัวเล็กๆ ใต้รายการ)
            item_rows.append(
                {
                    "type": "text",
                    "text": f"หมวดหมู่: {cat_display}",
                    "size": "xs",
                    "color": "#999999",
                    "margin": "none",
                }
            )

        # แถวส่วนลด — ยอดเป็นลบ ให้ผู้ใช้ตรวจว่า AI อ่านถูก (รายการ − ส่วนลด = หัวบิล)
        for d in resolved["discounts"]:
            item_rows.append(
                {
                    "type": "box",
                    "layout": "horizontal",
                    "contents": [
                        {
                            "type": "text",
                            "text": f"🏷️ {d.get('item') or 'ส่วนลด'}",
                            "size": "sm",
                            "color": "#1DB446",
                            "flex": 4,
                        },
                        {
                            "type": "text",
                            "text": f"-฿{float(d['amount']):,.2f}",
                            "size": "sm",
                            "color": "#1DB446",
                            "align": "end",
                            "flex": 2,
                        },
                    ],
                }
            )

        if total_matched is False and grand_total is not None:
            item_rows.append(
                {
                    "type": "text",
                    "text": (
                        f"⚠️ ยอดไม่ตรงกับใบเสร็จ (ใบเสร็จ ฿{float(grand_total):,.2f}) "
                        "กรุณากดแก้ไขรายการก่อนบันทึก"
                    ),
                    "size": "xs",
                    "color": "#D97706",
                    "wrap": True,
                    "margin": "md",
                }
            )

        # 🎨 ไดนามิกปรับแต่งตามสถานะ skip_confirm
        header_title = "✨ บันทึกสำเร็จเรียบร้อย" if skip_confirm else "ตรวจสอบรายการ"
        header_color = (
            "#06C755" if skip_confirm else "#1DB446"
        )  # ใช้สีเขียวออฟฟิเชียลของ LINE เมื่อจดสำเร็จ

        flex_json = {
            "type": "bubble",
            "header": {
                "type": "box",
                "layout": "vertical",
                "contents": [
                    {
                        "type": "text",
                        "text": header_title,
                        "color": header_color,
                        "weight": "bold",
                        "size": "sm",
                    },
                    {
                        "type": "text",
                        "text": f"฿ {total:,.2f}",
                        "weight": "bold",
                        "size": "xxl",
                        "margin": "md",
                    },
                ],
            },
            "body": {
                "type": "box",
                "layout": "vertical",
                "contents": [
                    {"type": "separator", "margin": "md"},
                    {
                        "type": "box",
                        "layout": "vertical",
                        "margin": "lg",
                        "spacing": "sm",
                        "contents": item_rows,
                    },
                ],
            },
        }

        # 🛡️ เงื่อนไข Footer: ถ้าไม่ใช่โหมด Bypass ให้เปิดกล่องปุ่มสำหรับกดยืนยันตามสถาปัตยกรรมเดิม
        if not skip_confirm:
            confirm_button = {
                "type": "button",
                "style": "primary",
                "color": "#1DB446",
                "action": {
                    "type": "postback",
                    "label": "✅ ยืนยันบันทึกรายการ",
                    "data": f"action=confirm&temp_id={temp_id}",
                },
            }
            edit_button = {
                "type": "button",
                "style": "secondary",
                "color": "#E5E7EB",
                "margin": "sm",
                "action": {
                    "type": "uri",
                    "label": "✏️ แก้ไขรายการ",
                    "uri": f"https://liff.line.me/{line_liff_id}?path=/edit-temp/{temp_id}",
                },
            }
            if total_matched is False:
                # ยอดไม่ลงตัว: ให้ปุ่มแก้ไขเด่นและอยู่บนสุด ปุ่มยืนยันลดเป็นปุ่มรอง
                edit_button.update({"style": "primary", "color": "#D97706", "margin": "none"})
                confirm_button.update({"style": "secondary", "color": "#E5E7EB", "margin": "sm"})
                buttons = [edit_button, confirm_button]
            else:
                buttons = [confirm_button, edit_button]

            flex_json["footer"] = {
                "type": "box",
                "layout": "vertical",
                "spacing": "sm",
                "contents": [
                    *buttons,
                    {
                        "type": "button",
                        "style": "link",
                        "color": "#FF3B30",
                        "height": "sm",
                        "margin": "sm",
                        "action": {
                            "type": "postback",
                            "label": "❌ ยกเลิก",
                            "data": f"action=cancel&temp_id={temp_id}",
                        },
                    },
                ],
            }
        else:
            # ⚡ ถ้าเป็นโหมด Bypass จะดีไซน์ขอบล่างให้คลีน ไม่มีปุ่มรบกวนสายตา
            flex_json["body"]["contents"].append({"type": "separator", "margin": "xxl"})

        return flex_json

    @staticmethod
    def create_no_items_flex(temp_id: str):
        """อ่านรูปได้แต่ไม่พบรายการที่ยอด > 0 — ไม่มีปุ่มยืนยัน (กดแล้วจะได้ "บันทึกสำเร็จ 0 รายการ")
        เหลือแค่ปุ่มเพิ่มรายการเองใน LIFF ซึ่งรายการที่บันทึกยังผูกกับรูปนี้ผ่าน temp
        """
        line_liff_id = settings.LINE_LIFF_ID
        return {
            "type": "bubble",
            "body": {
                "type": "box",
                "layout": "vertical",
                "spacing": "md",
                "contents": [
                    {
                        "type": "text",
                        "text": "🤔 ไม่พบรายการในรูปนี้",
                        "weight": "bold",
                        "size": "md",
                        "color": "#D97706",
                    },
                    {
                        "type": "text",
                        "text": (
                            "จดนิดอ่านรูปได้ แต่ไม่พบรายการที่มียอดเงิน "
                            "กดเพิ่มรายการเองได้ รายการจะผูกกับรูปนี้ให้"
                        ),
                        "size": "sm",
                        "color": "#555555",
                        "wrap": True,
                    },
                ],
            },
            "footer": {
                "type": "box",
                "layout": "vertical",
                "spacing": "sm",
                "contents": [
                    {
                        "type": "button",
                        "style": "primary",
                        "color": "#D97706",
                        "action": {
                            "type": "uri",
                            "label": "✏️ เพิ่มรายการเอง",
                            "uri": f"https://liff.line.me/{line_liff_id}?path=/edit-temp/{temp_id}",
                        },
                    },
                    {
                        "type": "button",
                        "style": "link",
                        "color": "#FF3B30",
                        "height": "sm",
                        "action": {
                            "type": "postback",
                            "label": "❌ ยกเลิก",
                            "data": f"action=cancel&temp_id={temp_id}",
                        },
                    },
                ],
            },
        }

    @staticmethod
    def get_instruction_flex():
        """สร้าง Flex Message แนะนำวิธีการใช้งานแอป จดนิด"""

        line_liff_id = settings.LINE_LIFF_ID
        return {
            "type": "bubble",
            "header": {
                "type": "box",
                "layout": "vertical",
                "contents": [
                    {
                        "type": "text",
                        "text": "💡 วิธีใช้ จดนิด (JodNid)",
                        "weight": "bold",
                        "color": "#1DB446",
                        "size": "sm",
                    }
                ],
            },
            "body": {
                "type": "box",
                "layout": "vertical",
                "spacing": "md",
                "contents": [
                    {
                        "type": "text",
                        "text": "คุณสามารถบันทึกรายจ่ายได้ง่ายๆ ด้วย 2 วิธีหลักครับ:",
                        "wrap": True,
                        "size": "xs",
                        "color": "#555555",
                    },
                    {
                        "type": "box",
                        "layout": "vertical",
                        "margin": "md",
                        "spacing": "sm",
                        "contents": [
                            # วิธีที่ 1: พิมพ์ข้อความ
                            {
                                "type": "text",
                                "text": "1️⃣ พิมพ์รายการและยอดเงิน",
                                "weight": "bold",
                                "size": "sm",
                            },
                            {
                                "type": "box",
                                "layout": "vertical",
                                "backgroundColor": "#F0F9F4",
                                "paddingAll": "10px",
                                "cornerRadius": "md",
                                "contents": [
                                    {
                                        "type": "text",
                                        "text": "✅ ค่ากะเพรา 60",
                                        "size": "xs",
                                        "color": "#1DB446",
                                    },
                                    {
                                        "type": "text",
                                        "text": "✅ เติมน้ำมัน 1000",
                                        "size": "xs",
                                        "color": "#1DB446",
                                        "margin": "xs",
                                    },
                                    {
                                        "type": "text",
                                        "text": "✅ เงินเดือนออก 30000",
                                        "size": "xs",
                                        "color": "#1DB446",
                                        "margin": "xs",
                                    },
                                ],
                            },
                            # วิธีที่ 2: ส่งรูป
                            {
                                "type": "text",
                                "text": "2️⃣ ส่งรูปสลิปโอนเงิน",
                                "weight": "bold",
                                "size": "sm",
                                "margin": "md",
                            },
                            {
                                "type": "text",
                                "text": "ส่งรูปสลิปจากแอปธนาคารได้ทันที ระบบจะสกัดข้อมูลให้โดยอัตโนมัติครับ",
                                "wrap": True,
                                "size": "xs",
                                "color": "#888888",
                            },
                        ],
                    },
                    {"type": "separator", "margin": "lg"},
                    {
                        "type": "box",
                        "layout": "vertical",
                        "margin": "md",
                        "contents": [
                            {
                                "type": "text",
                                "text": "⚠️ ข้อควรระวัง",
                                "size": "xs",
                                "weight": "bold",
                                "color": "#FF3B30",
                            },
                            {
                                "type": "text",
                                "text": "• บอทยังไม่รองรับการคุยเล่นทั่วไป\n• ต้องมี 'ชื่อรายการ' และ 'ตัวเลข' เสมอ",
                                "wrap": True,
                                "size": "xxs",
                                "color": "#999999",
                                "margin": "xs",
                            },
                        ],
                    },
                ],
            },
            "footer": {
                "type": "box",
                "layout": "vertical",
                "contents": [
                    {
                        "type": "button",
                        "style": "secondary",
                        "color": "#F0F0F0",
                        "height": "sm",
                        "action": {
                            "type": "uri",
                            "label": "📊 ดูแดชบอร์ด",
                            "uri": f"https://liff.line.me/{line_liff_id}",
                        },
                    }
                ],
            },
        }

    @staticmethod
    def create_summary_flex(
        title: str, data: dict, current_month_spent: float, total_budget: float
    ):
        line_liff_id = settings.LINE_LIFF_ID

        bill_total = float(data.get("total_amount", 0.0))
        summary_by_cat = data.get("summary", {})

        # 🧮 คำนวณสถานะงบประมาณ
        remaining = max(0.0, total_budget - current_month_spent)
        percent = (current_month_spent / total_budget * 100) if total_budget > 0 else 0.0
        bar_color = "#EF4444" if percent > 90 else "#22C55E"

        # 📊 1. ส่วนสรุปยอดแยกตามหมวดหมู่ในบิลนี้
        cat_nodes = []
        for cat_name, cat_total in summary_by_cat.items():
            # ถ้าไม่มีการส่งไอคอนมา ให้ดึงไอคอนพื้นฐานตามความเหมาะสม
            cat_amount_str = f"฿{cat_total:,.2f}" if cat_total % 1 != 0 else f"฿{cat_total:,.0f}"

            cat_nodes.append(
                {
                    "type": "box",
                    "layout": "horizontal",
                    "margin": "sm",
                    "contents": [
                        {
                            "type": "text",
                            "text": f"📊 {cat_name}",
                            "size": "sm",
                            "color": "#4B5563",
                            "flex": 4,
                        },
                        {
                            "type": "text",
                            "text": cat_amount_str,
                            "size": "sm",
                            "color": "#111827",
                            "align": "end",
                            "weight": "bold",
                            "flex": 2,
                        },
                    ],
                }
            )

        # 2. ประกอบร่างโครงสร้างแบบคลีน
        return {
            "type": "bubble",
            "size": "giga",
            "body": {
                "type": "box",
                "layout": "vertical",
                "contents": [
                    # ส่วนหัวข้อและการจ่ายรอบนี้
                    {
                        "type": "text",
                        "text": title,
                        "weight": "bold",
                        "color": "#1DB446",
                        "size": "sm",
                    },
                    {
                        "type": "text",
                        "text": f"฿{bill_total:,.2f}"
                        if bill_total % 1 != 0
                        else f"฿{bill_total:,.0f}",
                        "weight": "bold",
                        "size": "xxl",
                        "margin": "sm",
                        "color": "#111827",
                    },
                    {"type": "text", "text": "ยอดรวมที่บันทึกในบิลนี้", "size": "xs", "color": "#9CA3AF"},
                    {"type": "separator", "margin": "lg"},
                    # แสดงผลแยกหมวดหมู่ทันที ไม่ต้องมีรายการย่อยมาคั่น
                    {
                        "type": "text",
                        "text": "🗂️ แยกเข้าหมวดหมู่",
                        "size": "xs",
                        "weight": "bold",
                        "color": "#1F2937",
                        "margin": "md",
                    },
                    {
                        "type": "box",
                        "layout": "vertical",
                        "margin": "sm",
                        "spacing": "xs",
                        "contents": cat_nodes,
                    },
                    {"type": "separator", "margin": "lg"},
                    # Progress Bar ของเดือน
                    {
                        "type": "box",
                        "layout": "vertical",
                        "margin": "md",
                        "contents": [
                            {
                                "type": "box",
                                "layout": "horizontal",
                                "contents": [
                                    {
                                        "type": "text",
                                        "text": f"งบเดือนนี้คงเหลือ: ฿{remaining:,.0f}",
                                        "size": "xs",
                                        "color": "#4B5563",
                                    },
                                    {
                                        "type": "text",
                                        "text": f"ใช้ไป {percent:.1f}%",
                                        "size": "xs",
                                        "color": "#4B5563",
                                        "align": "end",
                                    },
                                ],
                            },
                            {
                                "type": "box",
                                "layout": "vertical",
                                "margin": "sm",
                                "backgroundColor": "#E5E7EB",
                                "height": "8px",
                                "cornerRadius": "4px",
                                "contents": [
                                    {
                                        "type": "box",
                                        "layout": "vertical",
                                        "width": f"{min(percent, 100)}%",
                                        "backgroundColor": bar_color,
                                        "height": "8px",
                                        "cornerRadius": "4px",
                                        "contents": [],
                                    }
                                ],
                            },
                        ],
                    },
                ],
            },
            "footer": {
                "type": "box",
                "layout": "vertical",
                "contents": [
                    {
                        "type": "button",
                        "action": {
                            "type": "uri",
                            "label": "ดูรายละเอียดและแยกรายการในแอป",
                            "uri": f"https://liff.line.me/{line_liff_id}?path=/summary/daily",
                        },
                        "style": "primary",
                        "color": "#111827",
                        "height": "sm",
                    }
                ],
            },
        }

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

    # 2. ฟังก์ชันส่ง (เน้นเรื่องการสื่อสาร)
    @staticmethod
    def send_line_reply_v3(
        reply_token: str,
        alt_text: str = None,
        flex_json: dict = None,
        text: str = None,
    ):
        """ส่ง Reply โดยใช้ SDK v3"""
        with ApiClient(configuration) as api_client:
            line_bot_api = MessagingApi(api_client)

            # SDK จะช่วย Validate JSON ให้ผ่าน FlexContainer
            message = None
            if flex_json:
                # ใช้ FlexContainer.from_dict เพื่อ Validate JSON ของคุณ
                message = FlexMessage(altText=alt_text, contents=FlexContainer.from_dict(flex_json))
            elif text:
                message = TextMessage(text=text)

            if message:
                return line_bot_api.reply_message(
                    ReplyMessageRequest(replyToken=reply_token, messages=[message])
                )

    @staticmethod
    def send_loading_indicator_v3(user_id: str, seconds: int = 5):
        """โชว์ Loading Animation (SDK v3)"""
        with ApiClient(configuration) as api_client:
            line_bot_api = MessagingApi(api_client)
            line_bot_api.show_loading_animation(
                ShowLoadingAnimationRequest(chatId=user_id, loadingSeconds=seconds)
            )

    @staticmethod
    def get_line_profile(user_id: str, line_token: str):
        # GET https://api.line.me/v2/bot/profile/{userId}
        api = settings.LINE_API
        url = f"{api}/bot/profile/{user_id}"

        headers = {"Authorization": f"Bearer {line_token}"}

        result = requests.get(url, headers=headers)
        if result.status_code == 200:
            data = result.json()  # คืนค่าเป็น dict ที่มี displayName, pictureUrl, statusMessage
            return data
        else:
            print(f"Error fetching profile: {result.status_code} - {result.text}")
            return None

    @staticmethod
    def reply_budget_for_use(
        result: dict,
        user_id: str,
        logger: JodNidLogger,
        post_temp_id: str = None,
        quick_reply: Optional[QuickReply] = None,
    ):
        if result:
            count = result.get("count", 0)
            total = result.get("total", 0.0)
            budgets = result.get("budgets", [])

            # 2. ส่ง Reply ยืนยันการบันทึกสำเร็จก่อน (เพื่อปิด Loading ของ LINE)
            text_confirm = f"✅ บันทึกสำเร็จ {count} รายการ\n💰 ยอดรวม ฿{total:,.2f}"
            LineUtils.send_push_notification(
                user_id=user_id, content=text_confirm, alt_text="บันทึกสำเร็จ", quick_reply=quick_reply
            )
            logger.info(
                module="webhook_postback",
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
                        module="webhook_postback",
                        message=f"budget_msg: {budget_msg}",
                        user_id=user_id,
                    )
                    # ส่งเป็น Push Message (เพราะอาจจะใช้เวลาประมวลผลแยกกัน)
                    LineUtils.send_push_notification(
                        user_id, content=budget_msg, alt_text="สรุปยอดใช้จ่าย", quick_reply=quick_reply
                    )

                    # TIP: ในอนาคตคุณสามารถเปลี่ยนจากส่ง Text เป็นส่ง
                    # LineUtils.send_line_push_v3(user_id, flex_json=LineUtils.create_budget_flex(b))
                    # เพื่อความสวยงามได้ครับ
        else:
            logger.info(
                module="webhook_postback",
                message=f"❌ ไม่พบข้อมูลรายการนี้ หรือถูกบันทึกไปแล้วครับ temp_id: {post_temp_id}",
                user_id=user_id,
            )
            LineUtils.send_push_notification(
                user_id=user_id,
                content="❌ ไม่พบข้อมูลรายการนี้ หรือถูกบันทึกไปแล้วครับ",
                alt_text="ไม่พบข้อมูล",
                quick_reply=quick_reply,
            )


class Utilities:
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
            print(f"Image Preprocessing Error: {e}")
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
            print(f"Image Aspect Check Error: {e}")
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
            print(f"Image Split Error: {e}")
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
            )
            return session.exec(statement).all()
        except Exception as e:
            print(f"Error in get_user_accessible_categories: {str(e)}")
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
