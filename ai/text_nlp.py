import json
from typing import Any, Dict, List

from openai import OpenAI
from sqlmodel import Session

from helper.logger import get_logger
from helper.utils import Utilities


def extract_transactions(
    api_key: str, user_prompt: str, user_id: str, session: Session
) -> List[Dict[str, Any]] | None:
    """
    ฟังก์ชันสำหรับสกัดข้อมูลรายรับ-รายจ่ายจากข้อความผู้ใช้
    คืนค่าเป็น List ของ Dictionary หรือ None หากเกิดข้อผิดพลาด
    """
    client = OpenAI(api_key=api_key, base_url="https://api.opentyphoon.ai/v1")
    available_categories_str = Utilities.generate_system_prompt_categories(
        session=session, user_id=user_id
    )

    system_prompt = (
        "คุณคือ 'AI สมุดบัญชีอัจฉริยะ' ของระบบ JodNid หน้าที่ของคุณคือสกัดข้อมูลจากข้อความหรือสลิป และจัดหมวดหมู่ให้ตรงกับข้อมูลในระบบ\n\n"
        "📋 กฎเหล็กเรื่องหมวดหมู่ (Category Allowed List):\n"
        "คุณต้องเลือกใช้ชื่อหมวดหมู่ที่ระบุในรายการด้านล่างนี้ 'เป๊ะๆ ทุกตัวอักษร' ห้ามคิดชื่อหมวดหมู่ใหม่เองเด็ดขาด:\n"
        f"{available_categories_str}\n"
        "- 'อื่นๆ' (ใช้เมื่อรายการนั้นไม่ตรงกับหมวดหมู่ใดๆ ด้านบนเลยจริงๆ)\n\n"
        "🔍 คำแนะนำในการพิจารณาเลือกหมวดหมู่:\n"
        "1. ให้ความสำคัญกับหมวดหมู่เฉพาะ (Specific) ที่ระบุชื่อชัดเจนก่อนหมวดหมู่กว้างๆ เสมอ\n"
        "   - ตัวอย่าง: หากผู้ใช้พิมพ์ว่า 'ซื้ออาหารเปียกแมว 200' และในรายการมีหมวด 'ของเล่นแมว' หรือ 'สัตว์เลี้ยง' ให้เลือกหมวดนั้นทันที ห้ามนำไปใส่ในหมวด 'อาหารและเครื่องดื่ม' เด็ดขาด\n"
        "2. หากเป็นของกินทั่วไปของมนุษย์ เช่น ข้าว กาแฟ ชาบู ให้เข้าหมวด 'อาหารและเครื่องดื่ม'\n\n"
        "⚠️ กฎเหล็กในการตอบกลับ (Strict JSON Output):\n"
        '1. ตอบกลับเป็น JSON รูปแบบ: {"grand_total": float, "transactions": [...]} เท่านั้น ห้ามมีข้อความเกริ่นนำ\n'
        "2. ยอดสุทธิ (grand_total): ยอดรวมที่จ่ายจริงตามสลิป หากไม่พบให้ใส่ null\n"
        "3. ราคา (amount): ดึงยอดเงินของแต่ละรายการตามจริง ห้ามคำนวณ VAT เอง\n"
        "4. การระบุรายการจริง (is_actual_item):\n"
        "   - set เป็น true: สำหรับสินค้าหรือบริการหลักที่ต้องนำไปรวมให้เท่ากับยอดชำระจริง\n"
        "   - set เป็น false: สำหรับยอดที่ถูกรวมไปแล้วในรายการอื่น หรือยอด Subtotal เพื่อป้องกันการนับซ้ำ\n"
        "5. ลำดับความสำคัญและการคำนวณ (priority):\n"
        "   - true: สำหรับรายการเสริมที่ต้องบวกเพิ่ม (เช่น VAT หรือ Service Charge ที่แยกบรรทัดมา)\n"
        "   - false: สำหรับรายการสินค้าทั่วไป หรือรายการที่รวมทุกอย่างไว้แล้ว\n"
        "6. ส่วนลด (type='discount'): ทุกบรรทัดที่หักยอดออก เช่น ส่วนลด, คูปอง, โปรโมชั่น, ใช้แต้ม/voucher, ปัดเศษลง\n"
        "   - amount ใส่เป็นเลขบวกตามที่พิมพ์ในใบ (เช่น '-11', '(11)', '11.00-' ให้ใส่ 11) ห้ามหักออกจากราคาสินค้าเอง\n"
        "   - ตั้ง is_actual_item=false และ priority=false ชื่อ item ให้ขึ้นต้นด้วย 'ส่วนลด'\n"
        "   - ห้ามใส่ส่วนลดเป็น 'ภาษีมูลค่าเพิ่ม (VAT)' เด็ดขาด ใบที่เขียนว่า 'VAT Included' / 'รวม VAT' ไม่มีบรรทัด VAT ให้บวก\n"
        "   - ห้ามดึงบรรทัดที่สรุปส่วนลดซ้ำ เช่น 'บิลนี้ประหยัด', 'คุณประหยัดไป', 'ส่วนลดรวม' ถ้ามีบรรทัดส่วนลดแยกอยู่แล้ว\n"
        "7. ข้ามบรรทัดที่ราคาเป็น 0.00 (เช่น แสตมป์, สิทธิ์แลกซื้อ, ของแถม) ไม่ต้องใส่ใน transactions\n"
        "8. ความถูกต้อง: ผลรวมของรายการ (is_actual_item=true) + รายการ (priority=true) − ส่วนลด (type='discount') ต้องเท่ากับ grand_total เสมอ\n\n"
        "🎯 ฟิลด์ข้อมูลที่บังคับในก้อน JSON:\n"
        "- grand_total: ยอดรวมสุทธิ (float หรือ null)\n"
        "- item: ชื่อสินค้า, 'ภาษีมูลค่าเพิ่ม (VAT)' หรือ 'ส่วนลด ...'\n"
        "- amount: จำนวนเงิน (float เป็นเลขบวกเสมอ)\n"
        "- category: ชื่อหมวดหมู่ (ต้องสะกดตรงตามรายการด้านบนเป๊ะๆ)\n"
        "- is_actual_item: boolean\n"
        "- priority: boolean\n"
        "- type: 'expense', 'tax' หรือ 'discount'\n"
    )

    try:
        # ใช้ chat.completions.create แบบปกติ (ไม่ stream เพื่อให้ได้ JSON ก้อนเดียวที่สมบูรณ์)
        response = client.chat.completions.create(
            model="typhoon-v2.5-30b-a3b-instruct",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.1,  # ปรับให้ต่ำลงเพื่อให้ผลลัพธ์คงที่ (Deterministic)
            max_tokens=3000,
            top_p=0.9,
            response_format={"type": "json_object"},  # บังคับให้ตอบเป็น JSON
        )

        # ดึงเนื้อหาออกมา
        content = response.choices[0].message.content
        # แปลง String JSON เป็น Python List/Dict
        data = json.loads(content)

        # ปรับ format เล็กน้อยเผื่อ LLM คืนค่ามาเป็น Dict ที่มี Key ครอบอีกที
        if isinstance(data["transactions"], dict) and "transactions" in data:
            return data

        return data

    except Exception as e:
        get_logger().error(
            module="ai_extract", message=f"extract_transactions failed: {e}", user_id=user_id
        )
        return None


def classify_categories(
    api_key: str, item_names: List[str], user_id: str, session: Session
) -> List[str] | None:
    """เลือกหมวดให้ชื่อรายการรายจ่ายที่บันทึกไปแล้ว (ช่องพิมพ์เร็ว จัดหมวดเบื้องหลัง)

    prompt สั้นกว่า `extract_transactions` เพราะไม่ต้องแยกยอด/VAT/ส่วนลด — คืนหมวดเรียงตามลำดับชื่อ
    หรือ None ถ้าเรียกไม่สำเร็จ / จำนวนไม่ตรง (ผู้เรียกปล่อยรายการไว้ที่ "อื่นๆ")
    """
    available_categories_str = Utilities.generate_system_prompt_categories(
        session=session, user_id=user_id
    )
    system_prompt = (
        "เลือกหมวดหมู่ให้ชื่อรายการรายจ่ายแต่ละรายการ จากรายการด้านล่างนี้เท่านั้น "
        "สะกดให้ตรงทุกตัวอักษร ห้ามคิดหมวดใหม่:\n"
        f"{available_categories_str}\n"
        "- 'อื่นๆ' (ใช้เมื่อไม่ตรงกับหมวดใดด้านบนเลยจริงๆ)\n\n"
        "หมวดเฉพาะมาก่อนหมวดกว้าง เช่น 'อาหารแมว' เข้าหมวดสัตว์เลี้ยงถ้ามี "
        "ของกินทั่วไปของคน เช่น ข้าว กาแฟ ชาบู เข้า 'อาหารและเครื่องดื่ม'\n"
        'ตอบเป็น JSON {"categories": [...]} เรียงตามลำดับรายการที่ได้รับ จำนวนเท่ากันพอดี'
    )
    try:
        client = OpenAI(api_key=api_key, base_url="https://api.opentyphoon.ai/v1")
        response = client.chat.completions.create(
            model="typhoon-v2.5-30b-a3b-instruct",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": json.dumps(item_names, ensure_ascii=False)},
            ],
            temperature=0.1,
            max_tokens=500,
            response_format={"type": "json_object"},
        )
        categories = json.loads(response.choices[0].message.content).get("categories")
        if not isinstance(categories, list) or len(categories) != len(item_names):
            get_logger().error(
                module="ai_classify",
                message="classify_categories: จำนวนหมวดไม่ตรงกับจำนวนรายการ",
                user_id=user_id,
                payload={"items": item_names, "categories": categories},
            )
            return None
        return [str(c) for c in categories]
    except Exception as e:
        get_logger().error(
            module="ai_classify", message=f"classify_categories failed: {e}", user_id=user_id
        )
        return None


def generate_monthly_insight(api_key: str, stats: Dict[str, Any]) -> str | None:
    """
    ให้ LLM เรียบเรียงคำแนะนำสั้นๆ จากตัวเลขสรุปของเดือน (`DBManagerForecast.get_month_insight_stats`)
    ตัวเลขทุกตัวคำนวณมาแล้ว LLM ห้ามคิดเลขเอง คืน None ถ้าเรียกไม่สำเร็จ (ผู้เรียกข้ามไปได้เลย)
    """
    system_prompt = (
        "คุณคือ 'จดนิด' ผู้ช่วยการเงินส่วนตัวที่เป็นกันเอง เขียนสรุปการใช้เงินของเดือนจากข้อมูล JSON ที่ได้รับ\n\n"
        "⚠️ กฎ:\n"
        "1. ใช้เฉพาะตัวเลขที่อยู่ใน JSON ห้ามคำนวณหรือประมาณตัวเลขใหม่เอง ห้ามแต่งข้อมูลที่ไม่มี\n"
        "2. ตอบเป็นภาษาไทย 3-5 บรรทัด แต่ละบรรทัดขึ้นต้นด้วย emoji หนึ่งตัว ไม่ใช้ markdown\n"
        "3. บรรทัดแรกเทียบยอดรวมกับเดือนก่อน (last_month_total) หรือกับงบ (total_budget) ถ้ามี\n"
        "4. ชี้รายการที่ซื้อซ้ำบ่อย (top_repeated) หรือหมวดที่เกินงบ แล้วให้คำแนะนำที่ทำได้จริง 1-2 ข้อ\n"
        "5. น้ำเสียงให้กำลังใจ ไม่ตำหนิ หน่วยเงินคือ บาท ใช้คำลงท้าย 'ครับ' เท่านั้น\n"
        "6. ผู้ใช้จดรายจ่ายอยู่แล้วทุกวัน ห้ามแนะนำให้เริ่มจดหรือจดให้ละเอียดขึ้น\n"
    )

    try:
        client = OpenAI(api_key=api_key, base_url="https://api.opentyphoon.ai/v1")
        response = client.chat.completions.create(
            model="typhoon-v2.5-30b-a3b-instruct",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": json.dumps(stats, ensure_ascii=False)},
            ],
            temperature=0.3,
            max_tokens=600,
        )
        content = (response.choices[0].message.content or "").strip()
        return content or None
    except Exception as e:
        # log ตรงนี้เพื่อให้ได้ stack trace — ผู้เรียกแค่ข้ามไปเมื่อได้ None
        get_logger().error(
            module="ai_monthly_insight", message=f"generate_monthly_insight failed: {e}"
        )
        return None
