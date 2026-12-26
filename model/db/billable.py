"""กติกาการเลือกรายการที่ต้องบันทึกจริงจากผลที่ LLM สกัดมา"""

from typing import Any, Dict, List, Optional


BILLABLE_TOTAL_TOLERANCE = 1.0


def _amount_of(item: Dict[str, Any]) -> float:
    try:
        return float(str(item.get("amount", 0)).replace(",", "").strip())
    except (TypeError, ValueError):
        return 0.0


def _sum(items: List[Dict[str, Any]]) -> float:
    return sum(_amount_of(item) for item in items)


def _dedupe_discounts(discounts: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """ตัดบรรทัดที่สรุปส่วนลดซ้ำ เช่น "บิลนี้ประหยัด 11" ที่เท่ากับผลรวมส่วนลดบรรทัดอื่นพอดี"""
    if len(discounts) < 2:
        return discounts
    amounts = [_amount_of(d) for d in discounts]
    for i, amount in enumerate(amounts):
        if abs(amount - (sum(amounts) - amount)) <= 0.01:
            return [d for j, d in enumerate(discounts) if j != i]
    return discounts


def _apply_discount(items: List[Dict[str, Any]], discount: float) -> List[Dict[str, Any]]:
    """กระจายส่วนลดลงแต่ละรายการตามสัดส่วนราคา ปัด 2 ตำแหน่ง เศษไปไว้ที่รายการแพงสุด
    ผลรวมจึงเท่ากับยอดหลังหักพอดีทุกสตางค์ และไม่มีแถวติดลบในประวัติ
    """
    if discount <= 0 or not items:
        return items
    amounts = [_amount_of(item) for item in items]
    total = sum(amounts)
    shared = [round(a - discount * a / total, 2) for a in amounts]
    largest = max(range(len(amounts)), key=lambda i: amounts[i])
    shared[largest] = round(shared[largest] + round(total - discount, 2) - sum(shared), 2)
    return [
        {**item, "amount": amount}
        for item, amount in zip(items, shared)
        if amount > 0
    ]


def resolve_billable(
    transactions: List[Dict[str, Any]],
    grand_total: float = None,
    tolerance: float = BILLABLE_TOTAL_TOLERANCE,
) -> Dict[str, Any]:
    """
    ตัดสินว่าบิลนี้ต้องบันทึกอะไร โดยยึด `grand_total` เป็นตัวตัดสิน — กติกาทั้งหมดอยู่ที่นี่ที่เดียว

    เชื่อ flag `priority` จาก LLM อย่างเดียวไม่ได้ เพราะใบเสร็จไทยมีสองแบบปนกัน
    - แบบแยก VAT: ราคาสินค้ายังไม่รวม VAT ต้องบวกบรรทัด VAT เพิ่มถึงจะได้ยอดสุทธิ
    - แบบรวม VAT: ราคาสินค้ารวม VAT แล้ว บรรทัด VAT แสดงไว้เพื่อบอกข้อมูลเฉยๆ
    LLM ติด `priority=true` ให้ทั้งสองแบบเหมือนกัน ถ้าบวกหมดใบแบบที่สองจะเกิน
    ถ้าไม่บวกเลยใบแบบแรกจะขาด จึงต้องเทียบผลรวมกับ `grand_total` (ซึ่งวัดแล้วแม่นกว่า flag มาก)

    ส่วนลด (`type: "discount"` ยอดเป็นเลขบวกตามที่พิมพ์ในใบ หรือยอดติดลบ) ใช้หลักเดียวกัน
    ลองหักทุกบรรทัดก่อน แล้วค่อยลองตัดบรรทัดที่สรุปซ้ำ ("บิลนี้ประหยัด") หรือไม่หักเลย
    แบบที่ลงตัวก่อนชนะ — ทุกแบบที่ลงตัวให้ยอดตัดงบเท่า `grand_total` อยู่แล้ว ต่างกันแค่บรรทัดที่แสดง

    คืน dict
    - `items`         รายการราคาเต็มที่ถูกเลือก (ไว้แสดงใน Flex / หน้าแก้ไข)
    - `discounts`     บรรทัดส่วนลดที่ถูกหัก
    - `billable`      รายการหลังกระจายส่วนลดแล้ว = สิ่งที่จะถูกบันทึกและตัดงบจริง
    - `total_matched` ผลการตรวจยอด 3 ค่า
      - `True`  ยอดลงตัวกับ `grand_total`
      - `False` เลขไม่ลงตัวสักทาง หรือส่วนลดมากกว่ายอดสินค้า = AI อ่านตัวเลขเพี้ยน ควรให้ผู้ใช้ยืนยัน
      - `None`  ไม่มี `grand_total` ให้เทียบ (เช่นข้อความสั้นๆ อย่าง "ค่าข้าว 60") จึงตรวจไม่ได้
        ต้องแยกจาก `False` ให้ชัด ไม่งั้นการจดด้วยข้อความทุกครั้งจะถูกบังคับให้ยืนยันไปหมด
    """
    base: List[Dict[str, Any]] = []
    extra: List[Dict[str, Any]] = []
    discounts: List[Dict[str, Any]] = []
    for item in transactions or []:
        if not isinstance(item, dict):
            continue
        amount = _amount_of(item)
        if item.get("type") == "discount" or amount < 0:
            if amount != 0:
                discounts.append({**item, "type": "discount", "amount": abs(amount)})
        elif amount == 0:
            continue  # บรรทัด 0.00 เช่น M-Stamp / สิทธิ์แลกซื้อ ไม่มีอะไรให้บันทึก
        elif item.get("priority", False):
            # ยอดเสริมที่ "อาจ" ต้องบวกเพิ่ม เช่น VAT / Service Charge ที่แยกบรรทัดมา
            extra.append(item)
        elif item.get("is_actual_item", True):
            base.append(item)
        # ที่เหลือคือบรรทัดสรุปยอด (Subtotal) ซึ่งซ้ำกับรายการอื่นอยู่แล้ว ตัดทิ้งได้

    def result(items, used_discounts, matched):
        discount = _sum(used_discounts)
        if discount >= _sum(items) > 0 or (discount > 0 and not items):
            # ส่วนลดเท่ากับหรือมากกว่ายอดสินค้า ห้ามบันทึกยอดติดลบ ให้ผู้ใช้ตรวจเอง
            return {"items": items, "discounts": [], "billable": items, "total_matched": False}
        return {
            "items": items,
            "discounts": used_discounts,
            "billable": _apply_discount(items, discount),
            "total_matched": matched,
        }

    if grand_total is None:
        return result(base + extra, discounts, None)

    discount_options = [discounts]
    deduped = _dedupe_discounts(discounts)
    if len(deduped) != len(discounts):
        discount_options.append(deduped)
    if discounts:
        discount_options.append([])

    # ใช้ทุกบรรทัดที่ LLM ให้มาก่อน แล้วค่อยลองตัดออกทีละแบบ
    for items in (base + extra, base):
        for used in discount_options:
            if abs(_sum(items) - _sum(used) - grand_total) <= tolerance:
                matched = result(items, used, True)
                if matched["total_matched"]:
                    return matched
        if not extra:
            break

    return result(base + extra, discounts, False)


def select_billable_items(
    transactions: List[Dict[str, Any]],
    grand_total: float = None,
    tolerance: float = BILLABLE_TOTAL_TOLERANCE,
) -> tuple[List[Dict[str, Any]], Optional[bool]]:
    """
    เลือกรายการที่ต้องบันทึกจริง (หลังหักส่วนลดแล้ว) — ดูกติกาเต็มที่ `resolve_billable()`

    คืน (รายการที่ต้องบันทึก, ผลการตรวจยอด `True` / `False` / `None`)
    """
    resolved = resolve_billable(transactions, grand_total, tolerance)
    return resolved["billable"], resolved["total_matched"]


def build_temp_edit_view(raw_data: Any) -> Dict[str, Any]:
    """ข้อมูลสำหรับหน้าแก้ไขใบเสร็จ: เฉพาะบรรทัดที่จะถูกบันทึกจริง + ยอดสุทธิจากใบเสร็จ

    ผู้ใช้จึงเห็นรายการตรงกับยอดที่จะตัดงบ บรรทัดที่ส่งออกไปถูกตั้ง `is_actual_item=True, priority=False`
    เพราะเมื่อผู้ใช้แก้แล้ว รายการนั้นคือยอดสุดท้าย ตอนบันทึก (ไม่มี grand_total) จึงถูกบันทึกครบทุกบรรทัด
    ไม่ถูกคัดซ้ำด้วย flag เดิมของ LLM

    `items` เป็นราคาเต็ม ส่วนลดแยกไว้ใน `discounts` (ไม่ปนใน `items`) เพราะ LIFF เวอร์ชันเก่า
    ไม่รู้จักบรรทัดส่วนลด ถ้าปนไปจะถูกส่งกลับมาเป็นรายจ่ายแล้วตัดงบเพิ่ม — แยกไว้แบบนี้ เวอร์ชันเก่า
    แค่ไม่ส่ง `discounts` กลับมา (บันทึกราคาเต็ม) ส่วนเวอร์ชันใหม่ส่งกลับมาให้ backend กระจายตอนบันทึก
    """
    if isinstance(raw_data, dict):
        transactions = raw_data.get("transactions", [])
        grand_total = raw_data.get("grand_total")
    else:  # temp รุ่นเก่าเก็บเป็น list ของรายการ ไม่มี grand_total
        transactions, grand_total = raw_data or [], None

    resolved = resolve_billable(transactions, grand_total)
    items = [{**item, "is_actual_item": True, "priority": False} for item in resolved["items"]]
    discounts = [
        {"item": d.get("item") or "ส่วนลด", "amount": d["amount"], "type": "discount"}
        for d in resolved["discounts"]
    ]
    return {
        "items": items,
        "discounts": discounts,
        "grand_total": grand_total,
        "total_matched": resolved["total_matched"],
    }


def merge_edit_discounts(
    items: List[Dict[str, Any]], discounts: Any
) -> List[Dict[str, Any]]:
    """รวมส่วนลดที่หน้าแก้ไขส่งกลับมาเข้ากับรายการ ให้ `resolve_billable()` กระจายตอนบันทึก
    รับเฉพาะยอดที่เป็นตัวเลขมากกว่า 0 — ค่าอื่นทิ้งไป
    """
    merged = list(items or [])
    for d in discounts if isinstance(discounts, list) else []:
        if isinstance(d, dict) and _amount_of(d) > 0:
            merged.append(
                {"item": d.get("item") or "ส่วนลด", "amount": _amount_of(d), "type": "discount"}
            )
    return merged
