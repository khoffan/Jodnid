"""
ชุดตรวจสอบ pipeline รับ-จ่ายแบบออฟไลน์ — ไม่เรียก API ภายนอกและไม่แตะฐานข้อมูลจริง

ครอบคลุมจุดที่เคยพังมาแล้วทั้งหมด รันได้ทุกครั้งก่อนแก้โค้ดในเส้นทางนี้
    python scripts/verify_pipeline.py

ส่วนที่ต้องยิง API จริง (คุณภาพการอ่านใบเสร็จ) อยู่ที่ scripts/ocr_bench.py แยกต่างหาก
"""

import io
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from PIL import Image, ImageDraw  # noqa: E402

RESULTS: list[tuple[str, bool, str]] = []


class _SilentLogger:
    """แทน logger กลาง (`get_logger()`) — ชั้น DB/AI log เองตอนพัง แต่สคริปต์นี้ห้ามเขียนลง DB จริง"""

    def info(self, *args, **kwargs):
        pass

    def error(self, *args, **kwargs):
        pass


try:
    import helper.logger  # noqa: E402

    helper.logger._shared_logger = _SilentLogger()
except Exception:
    pass  # ไม่มี .env → หัวข้อที่ต้องใช้ settings จะ FAIL เองพร้อมสาเหตุ


def check(name: str):
    """decorator ให้แต่ละหัวข้อรันแล้วเก็บผล ไม่ให้ข้อเดียวพังแล้วหยุดทั้งชุด"""

    def wrapper(fn):
        try:
            detail = fn() or ""
            RESULTS.append((name, True, detail))
        except AssertionError as e:
            RESULTS.append((name, False, str(e)))
        except Exception as e:
            RESULTS.append((name, False, f"{type(e).__name__}: {e}"))
        return fn

    return wrapper


def _make_receipt(width: int = 800, height: int = 3200) -> Image.Image:
    """ใบเสร็จจำลองที่มีบรรทัดยอดรวมอยู่โดดๆ ล่างสุด (จุดที่โค้ดเดิมทำหาย)"""
    img = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(img)
    y = 60
    for block in range(8):
        for line in range(6):
            draw.text((40, y), f"ITEM {block}-{line} .......... {block * 10 + line}.00", fill="black")
            y += 22
        y += 90
    draw.text((40, height - 120), "TOTAL 1,234.00", fill="black")
    return img


def _dark_pixels(img: Image.Image) -> int:
    return img.convert("L").point(lambda p: 0 if p < 185 else 255).histogram()[0]


def _to_jpeg(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=95)
    return buf.getvalue()


# ---------------------------------------------------------------- เตรียมรูป


@check("pre_process_image_file หมุนรูปตาม EXIF")
def _():
    from helper.utils import Utilities

    upright = _make_receipt(400, 900)
    rotated = upright.rotate(-90, expand=True)  # ภาพจริงถูกเก็บแบบตะแคง
    buf = io.BytesIO()
    exif = Image.Exif()
    exif[274] = 6  # Orientation = ต้องหมุน 90 องศาตามเข็ม
    rotated.save(buf, format="JPEG", exif=exif, quality=90)

    before = Image.open(io.BytesIO(buf.getvalue())).size
    after = Image.open(io.BytesIO(Utilities.pre_process_image_file(buf.getvalue()))).size
    assert after[1] > after[0], f"ยังตะแคงอยู่: {before} -> {after}"
    return f"{before} -> {after}"


@check("pre_process_image_file โหมด vlm คงภาพสี / legacy เป็นขาวดำ")
def _():
    from helper.utils import Utilities

    data = _to_jpeg(_make_receipt(600, 900))
    vlm = Image.open(io.BytesIO(Utilities.pre_process_image_file(data, mode="vlm")))
    legacy = Image.open(io.BytesIO(Utilities.pre_process_image_file(data, mode="legacy")))
    assert vlm.mode == "RGB", f"โหมด vlm ควรเป็น RGB แต่ได้ {vlm.mode}"
    assert legacy.mode == "L", f"โหมด legacy ควรเป็น L แต่ได้ {legacy.mode}"
    return f"vlm={vlm.mode} legacy={legacy.mode}"


@check("should_split_image แบ่งเฉพาะรูปที่ยาวผิดปกติ")
def _():
    from helper.utils import Utilities

    tall = _to_jpeg(_make_receipt(800, 3200))  # aspect 4.0
    normal = _to_jpeg(_make_receipt(800, 1200))  # aspect 1.5
    assert Utilities.should_split_image(tall), "รูปยาวควรถูกแบ่ง"
    assert not Utilities.should_split_image(normal), "รูปสัดส่วนปกติไม่ควรถูกแบ่ง"
    return "ยาว=แบ่ง / ปกติ=ไม่แบ่ง"


@check("split_image_into_text_blocks ไม่ทำข้อความหาย และเร็วพอ")
def _():
    from helper.utils import Utilities

    img = _make_receipt()
    data = _to_jpeg(img)

    started = time.monotonic()
    chunks = Utilities.split_image_into_text_blocks(data)
    elapsed_ms = (time.monotonic() - started) * 1000

    total_height = 0
    chunk_dark = 0
    for chunk in chunks:
        piece = Image.open(io.BytesIO(chunk))
        total_height += piece.height
        chunk_dark += _dark_pixels(piece)

    original_dark = _dark_pixels(img)
    assert total_height >= img.height, "ชิ้นที่ได้รวมกันไม่ครอบคลุมทั้งภาพ"
    assert chunk_dark >= original_dark * 0.99, (
        f"ข้อความหายไป เหลือ {chunk_dark / original_dark * 100:.1f}%"
    )
    assert elapsed_ms < 2000, f"ช้าเกินไป {elapsed_ms:.0f} ms"
    return f"{len(chunks)} ชิ้น, เก็บข้อความ {chunk_dark / original_dark * 100:.0f}%, {elapsed_ms:.0f} ms"


@check("_join_chunk_texts ตัดบรรทัดซ้ำตรงรอยต่อ")
def _():
    from ai.ocr import _join_chunk_texts

    first = "ร้านทดสอบ\nข้าวผัด 60.00\nน้ำเปล่า 10.00"
    second = "ข้าวผัด 60.00\nน้ำเปล่า 10.00\nรวม 70.00"
    joined = _join_chunk_texts([first, second])
    assert joined.count("ข้าวผัด") == 1, f"ยังซ้ำอยู่:\n{joined}"
    assert "รวม 70.00" in joined, "ข้อมูลท้ายชิ้นหลังหายไป"

    apart = _join_chunk_texts(["บรรทัด A", "บรรทัด B"])
    assert "บรรทัด A" in apart and "บรรทัด B" in apart, "ชิ้นที่ไม่ซ้ำกันต้องต่อครบ"
    return "ซ้ำถูกตัด / ไม่ซ้ำต่อครบ"


# ------------------------------------------------- ด่านคัดเอกสารการเงิน


@check("looks_like_money_document คัดถูกทั้งใบเสร็จจริงและข้อความมั่ว")
def _():
    from ai.ocr import looks_like_money_document

    slip = "Krungthai กรุงไทย\nโอนเงินสำเร็จ\nจำนวนเงิน 2,800.00 บาท\nค่าธรรมเนียม 0.00 บาท"
    receipt = "ใบเสร็จรับเงิน\nเนื้อวัว 92.00\nยอดสุทธิ : 269.00"
    assert looks_like_money_document(slip), "สลิปโอนเงินต้องผ่าน"
    assert looks_like_money_document(receipt), "ใบเสร็จต้องผ่าน"

    assert not looks_like_money_document("วันนี้อากาศดีจังเลยนะครับ"), "ข้อความทั่วไปไม่ควรผ่าน"
    assert not looks_like_money_document(""), "ข้อความว่างไม่ควรผ่าน"
    assert not looks_like_money_document("หน้า 12 บทที่ 3"), "ตัวเลขที่ไม่ใช่เงินไม่ควรผ่าน"
    return "สลิป/ใบเสร็จผ่าน, ข้อความทั่วไปไม่ผ่าน"


# ------------------------------------------- กติกาเลือกรายการที่จะบันทึก


@check("select_billable_items ตัดสินยอดถูกทุกรูปแบบใบเสร็จ")
def _():
    from model.db import select_billable_items

    cases = [
        # (ชื่อ, grand_total, รายการ, ยอดที่ควรบันทึก, ผลตรวจที่ควรได้)
        (
            "ใบแยก VAT",
            269.0,
            [
                {"amount": 92.0, "is_actual_item": True, "priority": False},
                {"amount": 150.0, "is_actual_item": True, "priority": False},
                {"amount": 9.4, "is_actual_item": True, "priority": False},
                {"amount": 17.6, "is_actual_item": False, "priority": True},
            ],
            269.0,
            True,
        ),
        (
            "ใบรวม VAT แล้ว",
            110.0,
            [
                {"amount": 110.0, "is_actual_item": True, "priority": False},
                {"amount": 7.2, "is_actual_item": False, "priority": True},
            ],
            110.0,
            True,
        ),
        (
            "มีบรรทัด Subtotal ปน",
            269.0,
            [
                {"amount": 92.0, "is_actual_item": True, "priority": False},
                {"amount": 150.0, "is_actual_item": True, "priority": False},
                {"amount": 9.4, "is_actual_item": True, "priority": False},
                {"amount": 251.4, "is_actual_item": False, "priority": False},
                {"amount": 17.6, "is_actual_item": False, "priority": True},
            ],
            269.0,
            True,
        ),
        ("สลิปโอนเงินรายการเดียว", 1500.0, [{"amount": 1500.0}], 1500.0, True),
        ("ไม่มี grand_total ให้เทียบ", None, [{"amount": 60.0}], 60.0, None),
        (
            "เลขไม่ลงตัวสักทาง",
            500.0,
            [
                {"amount": 92.0, "is_actual_item": True, "priority": False},
                {"amount": 7.0, "is_actual_item": False, "priority": True},
            ],
            99.0,
            False,
        ),
    ]

    for name, grand_total, items, expected_total, expected_matched in cases:
        picked, matched = select_billable_items(items, grand_total)
        total = sum(item["amount"] for item in picked)
        assert abs(total - expected_total) < 0.01, f"{name}: ยอด {total} ควรเป็น {expected_total}"
        assert matched is expected_matched, f"{name}: ผลตรวจ {matched} ควรเป็น {expected_matched}"

    return f"ผ่าน {len(cases)} รูปแบบ"


# ใบจริง 7-Eleven (VAT Included): สินค้า 113 − ส่วนลดเอ๊ะ 11 = ยอดสุทธิ 102
_SEVEN_ELEVEN_ITEMS = [
    {"item": "เลย์ร็อคฯ", "amount": 44.0, "is_actual_item": True, "priority": False},
    {"item": "ทิวลี่คอมโบ", "amount": 15.0, "is_actual_item": True, "priority": False},
    {"item": "ทิวลี่คลาสสิค", "amount": 20.0, "is_actual_item": True, "priority": False},
    {"item": "สิงห์เรดเลมอน", "amount": 17.0, "is_actual_item": True, "priority": False},
    {"item": "สิงห์เลมอนโซดา", "amount": 17.0, "is_actual_item": True, "priority": False},
]


@check("select_billable_items หักส่วนลดและกระจายตามสัดส่วนถูกทุกรูปแบบ")
def _():
    from model.db import resolve_billable, select_billable_items

    discount = {"item": "ส่วนลดเอ๊ะ", "amount": 11.0, "type": "discount",
                "is_actual_item": False, "priority": False}
    zero = {"item": "M-Stamp", "amount": 0.0, "is_actual_item": True, "priority": False}
    summary = {"item": "บิลนี้ประหยัด", "amount": 11.0, "type": "discount"}

    cases = [
        # (ชื่อ, grand_total, รายการ, ยอดที่ควรบันทึก, ผลตรวจที่ควรได้)
        ("ใบ 7-Eleven มีส่วนลด", 102.0, _SEVEN_ELEVEN_ITEMS + [discount], 102.0, True),
        ("บรรทัด 0.00 ถูกตัดทิ้ง", 102.0, _SEVEN_ELEVEN_ITEMS + [zero, discount], 102.0, True),
        ("บรรทัด 'ประหยัด' ซ้ำไม่ถูกหักสองรอบ", 102.0,
         _SEVEN_ELEVEN_ITEMS + [discount, summary], 102.0, True),
        ("ส่วนลดเป็นยอดติดลบ", 102.0,
         _SEVEN_ELEVEN_ITEMS + [{"item": "ส่วนลด", "amount": -11.0}], 102.0, True),
        # ส่วนลดถูกติดป้ายเป็น VAT (บั๊กเดิมจากใบจริง) ต้องไม่บันทึกเงียบๆ
        ("ส่วนลดถูกติดป้ายเป็น VAT", 102.0,
         _SEVEN_ELEVEN_ITEMS + [{"item": "VAT", "amount": 11.0, "is_actual_item": False,
                                 "priority": True}], 124.0, False),
        ("แยก VAT + ส่วนลด", 97.0,
         [{"amount": 100.0}, {"amount": 7.0, "priority": True},
          {"amount": 10.0, "type": "discount"}], 97.0, True),
        ("รวม VAT + ส่วนลด", 90.0,
         [{"amount": 100.0}, {"amount": 6.54, "priority": True},
          {"amount": 10.0, "type": "discount"}], 90.0, True),
        ("ส่วนลดเกินยอดสินค้า", 0.0,
         [{"amount": 50.0}, {"amount": 60.0, "type": "discount"}], 50.0, False),
        ("ไม่มี grand_total ยังหักส่วนลด (เส้นทางแก้ไข)", None,
         [{"amount": 100.0}, {"amount": 20.0, "type": "discount"}], 80.0, None),
        ("ไม่มี grand_total และส่วนลดเกินยอด", None,
         [{"amount": 10.0}, {"amount": 20.0, "type": "discount"}], 10.0, False),
    ]
    for name, grand_total, items, expected_total, expected_matched in cases:
        picked, matched = select_billable_items(items, grand_total)
        total = round(sum(item["amount"] for item in picked), 2)
        assert abs(total - expected_total) < 0.005, f"{name}: ยอด {total} ควรเป็น {expected_total}"
        assert matched is expected_matched, f"{name}: ผลตรวจ {matched} ควรเป็น {expected_matched}"
        assert all(item["amount"] > 0 for item in picked), f"{name}: มีแถวยอด <= 0 {picked}"

    # ปัดเศษ: 10 บาทกระจายลง 3 รายการเท่ากัน ต้องรวมได้ 20.00 พอดี และเศษไปที่รายการแพงสุด
    picked, _ = select_billable_items(
        [{"amount": 10.0}, {"amount": 10.0}, {"amount": 10.0}, {"amount": 10.0, "type": "discount"}]
    )
    amounts = [item["amount"] for item in picked]
    assert round(sum(amounts), 2) == 20.0, f"ปัดเศษ: ได้ {amounts}"
    assert sorted(amounts) == [6.66, 6.67, 6.67] or sorted(amounts) == [6.66, 6.66, 6.68], amounts

    # กระจายตามสัดส่วนข้ามหมวด: 100 + 300 ลด 40 → 90 + 270
    picked, _ = select_billable_items(
        [{"amount": 100.0, "category": "A"}, {"amount": 300.0, "category": "B"},
         {"amount": 40.0, "type": "discount"}], 360.0
    )
    assert [i["amount"] for i in picked] == [90.0, 270.0], picked

    # ห้ามแก้ dict ต้นฉบับ (ผลสแกนที่ส่งให้หน้าเว็บต้องคงราคาเต็มไว้)
    items = [dict(i) for i in _SEVEN_ELEVEN_ITEMS] + [dict(discount)]
    resolve_billable(items, 102.0)
    assert items[0]["amount"] == 44.0, "resolve_billable แก้ราคาต้นฉบับ"

    resolved = resolve_billable(_SEVEN_ELEVEN_ITEMS + [discount, summary], 102.0)
    assert len(resolved["discounts"]) == 1, resolved["discounts"]
    assert round(sum(i["amount"] for i in resolved["items"]), 2) == 113.0, resolved["items"]
    return f"ผ่าน {len(cases)} รูปแบบ + ปัดเศษ + กระจายข้ามหมวด + ไม่แก้ต้นฉบับ"


class _FakeLogger:
    def __init__(self):
        self.infos: list[str] = []
        self.errors: list[str] = []

    def info(self, module, message, user_id=None, payload=None):
        self.infos.append(message)

    def error(self, module, message, user_id=None, payload=None, exc=None):
        self.errors.append(message)


# ----------------------------------------------------------- Admin console


class _FakeQuery:
    def __init__(self, result):
        self._result = result

    def first(self):
        return self._result

    def all(self):
        return self._result or []


class _FakeSession:
    """session ปลอมไว้ตรวจ logic ของ DBManagerAdmin โดยไม่แตะฐานข้อมูลจริง"""

    def __init__(self, result=None):
        self._result = result
        self.added: list = []
        self.commits = 0

    def exec(self, _statement):
        return _FakeQuery(self._result)

    def add(self, obj):
        self.added.append(obj)

    def commit(self):
        self.commits += 1

    def refresh(self, _obj):
        pass

    def rollback(self):
        pass


def _admin_routes():
    from routes.api_administrator_v1 import AdministratorAPIs

    api = AdministratorAPIs(logger=_FakeLogger())
    api.setup_router()
    return api.router.routes


@check("สร้าง router ของ admin ได้โดยไม่แตะฐานข้อมูลตอน startup")
def _():
    routes = _admin_routes()
    assert routes, "ไม่มี route ถูกลงทะเบียน"
    return f"ลงทะเบียน {len(routes)} route โดยไม่ query DB"


def _walk_dependants(dependant):
    """ไล่ dependency ทั้งต้นไม้ เพราะ require_role() ห่อ get_current_user ไว้อีกชั้น"""
    yield dependant
    for sub in dependant.dependencies:
        yield from _walk_dependants(sub)


# route ของ admin ที่ตั้งใจให้เรียกได้โดยไม่มี session: login (ตัดสินสิทธิ์จากรายชื่อเอง),
# logout (session หมดอายุ / ถูกปิดใช้งานก็ต้องออกได้) — ทั้งคู่ยังผ่าน require_admin_origin ของ router
_ADMIN_PUBLIC_ROUTES = {
    "POST /api/administrator/auth/line",
    "POST /api/administrator/logout",
}


@check("ทุก route ของ admin ต้องผ่าน get_current_user")
def _():
    from middleware.auth import get_current_user

    unprotected = []
    routes = _admin_routes()
    for route in routes:
        key = f"{next(iter(route.methods))} {route.path}"
        guarded = any(d.call is get_current_user for d in _walk_dependants(route.dependant))
        if not guarded and key not in _ADMIN_PUBLIC_ROUTES:
            unprotected.append(key)

    assert not unprotected, f"route ที่ไม่มีการตรวจสิทธิ์: {', '.join(unprotected)}"
    return f"ป้องกันครบ {len(routes)} route"


# route ของผู้ใช้ที่ตั้งใจให้เรียกได้โดยไม่มี session: login (แลก code เอง), logout (ลบ cookie),
# health (บอกแค่ commit ที่รันอยู่)
_LIFF_PUBLIC_ROUTES = {
    "GET /api/health",
    "POST /api/user",
    "POST /api/user/logout",
    "POST /api/user/handoff/start",
    "POST /api/user/handoff/claim",
}


@check("ทุก route ของผู้ใช้ต้องผ่าน get_current_user (ยกเว้น login/logout)")
def _():
    from middleware.line_auth import get_current_user
    from routes.api_liff_v1 import LiffApi

    api = LiffApi(logger=_FakeLogger())
    api.setup_router()
    unprotected = []
    for route in api.router.routes:
        key = f"{next(iter(route.methods))} {route.path}"
        guarded = any(d.call is get_current_user for d in _walk_dependants(route.dependant))
        if not guarded and key not in _LIFF_PUBLIC_ROUTES:
            unprotected.append(key)

    assert not unprotected, f"route ที่ไม่ตรวจ token: {', '.join(unprotected)}"
    return f"ป้องกันครบ {len(api.router.routes) - len(_LIFF_PUBLIC_ROUTES)} route"


@check("ensure_same_user ยึด sub และปฏิเสธ user_id ของคนอื่น")
def _():
    from fastapi import HTTPException

    from middleware.line_auth import ensure_same_user

    assert ensure_same_user({"sub": "U_A"}) == "U_A"
    assert ensure_same_user({"sub": "U_A"}, "U_A") == "U_A"
    for user, claimed, expected in [({"sub": "U_A"}, "U_B", 403), ({}, None, 401)]:
        try:
            ensure_same_user(user, claimed)
        except HTTPException as e:
            assert e.status_code == expected, f"ได้ {e.status_code} แทน {expected}"
        else:
            raise AssertionError(f"{user} / {claimed} ต้องถูกปฏิเสธ")
    return "ตรงกัน = คืน sub / คนอื่น = 403 / ไม่มี sub = 401"


@check("route ที่เขียนข้อมูลต้องบังคับบทบาท admin")
def _():
    write_methods = {"POST", "PATCH", "PUT", "DELETE"}
    missing = []
    checked = 0

    for route in _admin_routes():
        if not (route.methods & write_methods):
            continue
        checked += 1
        guarded = any(
            getattr(d.call, "__qualname__", "").startswith("require_role")
            for d in _walk_dependants(route.dependant)
        )
        if not guarded:
            missing.append(f"{next(iter(route.methods))} {route.path}")

    missing = [item for item in missing if item not in _ADMIN_PUBLIC_ROUTES]
    assert not missing, f"route ที่เขียนข้อมูลแต่ไม่เช็คบทบาท: {', '.join(missing)}"
    return f"ตรวจ {checked} route ที่เขียนข้อมูล"


@check("require_role ปฏิเสธบทบาทที่ไม่ได้รับอนุญาต")
def _():
    import asyncio as _asyncio

    from fastapi import HTTPException

    from middleware.auth import ROLE_ADMIN, require_role

    class _Viewer:
        uid = "uid-viewer"
        email = "viewer@example.com"
        role = "viewer"

    class _Admin(_Viewer):
        role = "admin"

    dependency = require_role(ROLE_ADMIN)

    assert _asyncio.run(dependency(user=_Admin())).role == "admin", "admin ต้องผ่าน"

    try:
        _asyncio.run(dependency(user=_Viewer()))
        raise AssertionError("viewer ต้องถูกปฏิเสธ แต่กลับผ่าน")
    except HTTPException as e:
        assert e.status_code == 403, f"ควรได้ 403 แต่ได้ {e.status_code}"

    return "admin ผ่าน / viewer ได้ 403"


@check("การกระทำใน admin ถูกบันทึกเป็น audit log")
def _():
    import routes.api_administrator_v1 as admin_routes

    logger = _FakeLogger()
    captured: list = []

    class _Admin:
        id = "admin-1"
        uid = "uid-1"
        email = "admin@example.com"
        role = "admin"

    def capture(module, message, user_id=None, payload=None):
        captured.append({"module": module, "message": message, "payload": payload})

    logger.info = capture
    route = next(
        r for r in _admin_routes() if r.path.endswith("/config/toggle") and "PATCH" in r.methods
    )

    with patch.object(admin_routes, "audit_log", admin_routes.audit_log), patch.object(
        admin_routes.DBManagerAdmin, "update_system_config", return_value={"success": True}
    ), patch.object(admin_routes.Utilities, "clear_config_cache"):
        # เรียกผ่าน audit_log ตรงๆ เพราะ logger ใน closure ถูก bind ไว้ตอน setup_router
        admin_routes.audit_log(logger, _Admin(), "toggle_system_config", {"key": "is_ocr_active"})

    assert captured, "ไม่มี audit log ถูกเขียน"
    entry = captured[0]
    assert entry["module"] == "admin_audit", entry
    assert entry["payload"]["actor"] == "admin@example.com", entry
    assert entry["payload"]["action"] == "toggle_system_config", entry
    assert entry["payload"]["key"] == "is_ocr_active", entry
    assert route is not None
    return "module=admin_audit พร้อม actor/action/รายละเอียด"


@check("get_system_config_data เรียกด้วย session อย่างเดียวได้")
def _():
    import inspect

    from model.db import DBManagerAdmin

    params = list(inspect.signature(DBManagerAdmin.get_system_config_data).parameters)
    assert params == ["session"], f"signature ผิด: {params}"

    result = DBManagerAdmin.get_system_config_data(_FakeSession([]))
    assert result["success"] is True, result
    return "signature ถูก และเรียกได้จริง"


@check("get_current_user ปฏิเสธ admin ที่ถูกปิดใช้งาน")
def _():
    from fastapi import HTTPException

    import middleware.auth as auth_module

    class _DisabledAdmin:
        id = "admin-1"
        is_active = False

    request = type("R", (), {"cookies": {auth_module.ADMIN_SESSION_COOKIE: "tok"}})()
    with patch.object(
        auth_module.DBManagerAdmin, "get_admin_by_session", return_value=_DisabledAdmin()
    ):
        try:
            auth_module.get_current_user(request, None)
            raise AssertionError("ต้องปฏิเสธ แต่กลับผ่าน")
        except HTTPException as e:
            assert e.status_code == 403, f"ควรได้ 403 แต่ได้ {e.status_code}: {e.detail}"

    return "ตอบ 403 Forbidden"


@check("clear_config_cache ถูกเรียกหลังเขียน DB เสร็จ")
def _():
    import routes.api_administrator_v1 as admin_routes

    order: list[str] = []
    route = next(
        r for r in _admin_routes() if r.path.endswith("/config/update") and "PATCH" in r.methods
    )

    class _Admin:
        id = "admin-1"
        uid = "uid-1"
        email = "admin@example.com"
        role = "admin"

    with patch.object(
        admin_routes.DBManagerAdmin,
        "update_system_config",
        side_effect=lambda *a, **k: order.append("write") or {"success": True},
    ), patch.object(
        admin_routes.Utilities,
        "clear_config_cache",
        side_effect=lambda: order.append("clear_cache"),
    ):
        route.endpoint(
            data={"key": "is_maintenance_mode", "value": "true"},
            db=_FakeSession(),
            user=_Admin(),
        )

    assert order == ["write", "clear_cache"], f"ลำดับผิด: {order}"
    return " -> ".join(order)


@check("update/create system config คืน error แทนที่จะพังเมื่อชื่อซ้ำ")
def _():
    from sqlalchemy.exc import IntegrityError

    from model.db import DBManagerAdmin

    class _ConflictSession(_FakeSession):
        def commit(self):
            raise IntegrityError("duplicate", None, Exception("duplicate"))

    class _Existing:
        key = "k"
        value = "v"
        value_type = "string"
        description = None
        name = "old"
        updated_at = None

    result = DBManagerAdmin.update_system_config(
        _ConflictSession(_Existing()), key="k", value="v", name="ชื่อซ้ำ"
    )
    assert result["success"] is False and "ถูกใช้ไปแล้ว" in result["message"], result

    created = DBManagerAdmin.create_system_config(
        _ConflictSession(), "ชื่อซ้ำ", "k", "v", "string", None
    )
    assert created["success"] is False, created
    return "คืน success=False พร้อมข้อความภาษาไทย"


@check("get_system_status ไม่ล้มแม้ DB ใช้ไม่ได้ และบอกว่า Web Push พร้อมไหม")
def _():
    from core.config_settings import settings
    from model.db import DBManagerAdmin

    class _BrokenSession:
        def exec(self, _statement):
            raise RuntimeError("database is down")

    with patch.object(settings, "VAPID_PRIVATE_KEY", None):
        status = DBManagerAdmin.get_system_status(_BrokenSession())
    assert status["database"]["ok"] is False, "ต้องรายงานว่า DB ล่ม ไม่ใช่โยน exception"
    assert status["web_push"]["ok"] is False, "ไม่มี VAPID ต้องรายงานว่าใช้ไม่ได้"
    assert set(status["features"]) == {
        "is_ocr_active",
        "is_text_active",
        "is_maintenance_mode",
    }, status["features"]
    return "รายงานสถานะครบโดยไม่ล้ม"


@check("feature_enabled ค่าเริ่มต้นเป็นเปิดเสมอ")
def _():
    from helper.utils import Utilities

    with patch.object(Utilities, "get_config_value", side_effect=lambda key, default: default):
        assert Utilities.feature_enabled("is_ocr_active") is True, "ยังไม่ได้สร้าง config ต้องถือว่าเปิด"

    with patch.object(Utilities, "get_config_value", return_value=False):
        assert Utilities.feature_enabled("is_ocr_active") is False, "ตั้งเป็น false ต้องปิด"

    return "ไม่มี config = เปิด / false = ปิด"


@check("สวิตช์ใน admin ปิดการสแกน/พิมพ์เร็ว/บันทึกบนเว็บได้จริง (503 ข้อความไทย)")
def _():
    import inspect

    from fastapi import HTTPException

    from routes import api_liff_v1 as liff

    def status_of(flags, key):
        with patch.object(liff.Utilities, "get_config_value",
                          side_effect=lambda key, default=None: flags.get(key, default)):
            try:
                liff.ensure_feature(key)
                return 200
            except HTTPException as e:
                assert "ปรับปรุง" in e.detail, e.detail
                return e.status_code

    assert status_of({}, "is_ocr_active") == 200, "ไม่มี config ต้องใช้ได้"
    assert status_of({"is_ocr_active": False}, "is_ocr_active") == 503
    assert status_of({"is_ocr_active": False}, "is_text_active") == 200, "ปิด OCR ไม่กระทบข้อความ"
    assert status_of({"is_text_active": False}, "is_text_active") == 503
    assert status_of({"is_maintenance_mode": True}, None) == 503, "ปิดปรับปรุงต้องหยุดการบันทึก"

    # route ต้องเรียกสวิตช์ของตัวเองจริง
    src = inspect.getsource(liff.LiffApi.setup_router)
    for route, call in [("scan_web_receipt", 'ensure_feature("is_ocr_active")'),
                        ("parse_web_transaction", 'ensure_feature("is_text_active")'),
                        ("add_transaction", "ensure_feature()")]:
        body = src[src.index(f"def {route}("):]
        body = body[: body.index("@router.")]
        assert call in body, f"{route} ไม่ได้เรียก {call}"
    return "ปิด OCR/ข้อความ/ปิดปรับปรุง = 503, เปิด = ปกติ, route เรียกครบ 3 จุด"


# ---------------------------------------------------------------------------
# ชุดที่ใช้ SQLite ใน memory — ตรวจ logic ที่ต้องพึ่ง query จริง (ไม่แตะ DB จริง ไม่เพิ่ม dependency)
# ---------------------------------------------------------------------------


def _sqlite_session():
    from sqlalchemy.pool import StaticPool
    from sqlmodel import Session, SQLModel, create_engine

    import model.models  # noqa: F401 — ลงทะเบียนตารางทั้งหมดก่อน create_all

    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    SQLModel.metadata.create_all(engine)
    return Session(engine)


def _seed_budget_world(session):
    """ผู้ใช้ U_A: หมวดแม่ อาหาร + หมวดลูก กาแฟ, หมวดแม่ เดินทาง (ไม่มีรายจ่าย แต่ current_spent เพี้ยน)"""
    from datetime import datetime

    from model.models import Categories, Transactions, UserBudget, Users

    now = datetime.now()
    session.add(Users(line_user_id="U_A"))
    food = Categories(name="อาหาร", icon="🍜")
    travel = Categories(name="เดินทาง", icon="🚗")
    session.add_all([food, travel])
    session.commit()
    coffee = Categories(name="กาแฟ", icon="☕", parent_id=food.id)
    session.add(coffee)
    session.commit()

    def tx(amount, cat, tx_type="expense", when=now):
        session.add(Transactions(user_id="U_A", amount=amount, item_name="x", category_id=cat,
                                 transaction_type=tx_type, transaction_date=when,
                                 source_type="text"))

    tx(100, food.id)
    tx(50, coffee.id)  # ลูก → ต้องรวมขึ้นแม่
    tx(9999, food.id, tx_type="income")  # รายรับไม่นับ
    last_month = now.replace(day=1).replace(hour=0) - __import__("datetime").timedelta(days=1)
    tx(777, food.id, when=last_month)  # คนละเดือน ไม่นับ
    session.add(UserBudget(user_id="U_A", category_id=food.id, amount=1000, current_spent=0,
                           month=now.month, year=now.year))
    session.add(UserBudget(user_id="U_A", category_id=travel.id, amount=500, current_spent=321,
                           month=now.month, year=now.year))
    session.commit()
    return now, food.id, travel.id


@check("sync_user_budgets รวมยอดหมวดลูกขึ้นแม่ และ reset หมวดที่ไม่มีรายจ่ายเป็น 0")
def _():
    from sqlmodel import select

    from model.db import DBManagerBudget
    from model.models import UserBudget

    with _sqlite_session() as s:
        now, food_id, travel_id = _seed_budget_world(s)
        result = DBManagerBudget.sync_user_budgets(s, "U_A", now.month, now.year)
        spent = {b.category_id: b.current_spent for b in s.exec(select(UserBudget)).all()}
    assert spent[food_id] == 150, f"อาหาร (แม่+ลูก) ต้องเป็น 150 ได้ {spent[food_id]}"
    assert spent[travel_id] == 0, f"เดินทางไม่มีรายจ่าย ต้องเป็น 0 ได้ {spent[travel_id]}"
    assert result["updated"] == 2, f"ต้องรายงานว่าแก้ 2 หมวด ได้ {result}"
    return "อาหาร 0→150 (100 + กาแฟ 50), เดินทาง 321→0, ไม่นับรายรับ/เดือนอื่น"


@check("บันทึกบิลที่มีส่วนลดจากหน้าสแกน: ตัดงบหลังหักส่วนลด และ undo คืนงบครบ")
def _():
    from sqlmodel import select

    from model.db import DBManagerTransactions, build_temp_edit_view, merge_edit_discounts
    from model.models import Transactions, UserBudget

    raw = {
        "grand_total": 102.0,
        "transactions": [{**i, "category": "อาหาร"} for i in _SEVEN_ELEVEN_ITEMS] + [
            {"item": "ส่วนลดเอ๊ะ", "amount": 11.0, "type": "discount"},
        ],
    }

    def spent_of(s, food_id):
        s.expire_all()
        # current_spent เป็น float สะสม (แสดงผลด้วย :,.2f) จึงเทียบหลังปัด 2 ตำแหน่ง
        budget = s.exec(select(UserBudget).where(UserBudget.category_id == food_id)).first()
        return round(budget.current_spent, 2)

    with _sqlite_session() as s:
        _now, food_id, _travel_id = _seed_budget_world(s)
        # หน้าสแกนได้ view → ผู้ใช้กดบันทึก ส่ง items + discounts กลับมา (เหมือน /web/transaction/add)
        view = build_temp_edit_view(raw)
        items = merge_edit_discounts(view["items"], view["discounts"])
        result = DBManagerTransactions.confirm_and_save_transaction(s, user_id="U_A", items=items)
        assert round(result["total"], 2) == 102.0, result
        assert spent_of(s, food_id) == 102.0, f"งบอาหารต้องเป็น 102 ได้ {spent_of(s, food_id)}"
        rows = s.exec(select(Transactions).where(Transactions.undo_token == result["undo_token"])).all()
        assert len(rows) == 5 and all(r.amount > 0 for r in rows), [r.amount for r in rows]
        assert DBManagerTransactions.undo_transaction(s, "U_A", result["undo_token"])
        assert spent_of(s, food_id) == 0.0, f"undo แล้วต้องคืนเป็น 0 ได้ {spent_of(s, food_id)}"
    return "บันทึก ฿102 → undo ฿0"


@check("หน้า overview อ่านอย่างเดียว ไม่เขียนทับ current_spent")
def _():
    from sqlmodel import select

    from helper.utils import Utilities
    from model.models import UserBudget

    with _sqlite_session() as s:
        _now, food_id, travel_id = _seed_budget_world(s)
        overview = Utilities.get_user_overview(s, "U_A")
        s.expire_all()
        spent = {b.category_id: b.current_spent for b in s.exec(select(UserBudget)).all()}
    assert spent == {food_id: 0, travel_id: 321}, f"overview เขียนทับ current_spent: {spent}"
    assert overview["monthlyTotal"] == 150, f"monthlyTotal ต้องเป็น 150 ได้ {overview}"
    return "current_spent คงเดิมทุกหมวด และ monthlyTotal = 150"


@check("sync_all_budgets ซ่อมยอดของทุกคนที่มีงบในเดือนนั้น")
def _():
    from model.db import DBManagerBudget

    with _sqlite_session() as s:
        now, _f, _t = _seed_budget_world(s)
        result = DBManagerBudget.sync_all_budgets(s, now.month, now.year)
    assert result["users"] == 1 and result["updated"] == 2, f"ได้ {result}"
    return f"{result}"


@check("หมวดที่ใช้ได้ = ส่วนกลาง + ของตัวเอง ไม่รวมของคนอื่น")
def _():
    from model.db import DBManagerCategories
    from model.models import Categories

    with _sqlite_session() as s:
        s.add_all([Categories(name="ส่วนกลาง"), Categories(name="ของ A", user_id="U_A"),
                   Categories(name="ของ B", user_id="U_B")])
        s.commit()
        names = {c.name for c in DBManagerCategories.get_user_parent_categories(s, "U_A")}
    assert names == {"ส่วนกลาง", "ของ A"}, f"ได้ {names}"
    return "ส่วนกลาง + ของ A"


@check("admin จัดลำดับหมวดส่วนกลาง: ต่อท้ายตอนสร้าง, reorder ได้เฉพาะพี่น้องครบชุด")
def _():
    from model.db import DBManagerCategories

    with _sqlite_session() as s:
        ids = [DBManagerCategories.create_global_category(s, n)["data"]["id"]
               for n in ("ก", "ข", "ค")]
        kid = DBManagerCategories.create_global_category(s, "ย่อย", parent_id=ids[0])["data"]["id"]
        names = [c["name"] for c in DBManagerCategories.get_global_categories(s)
                 if c["parent_id"] is None]
        assert names == ["ก", "ข", "ค"], f"สร้างใหม่ไม่ต่อท้าย: {names}"

        bad = [ids[:2], [ids[0], kid], ids + [ids[0]], [*ids, 999]]
        results = [DBManagerCategories.reorder_global_categories(s, b)["success"] for b in bad]
        assert not any(results), f"reorder ผิดชุดแต่ผ่าน: {results}"

        ok = DBManagerCategories.reorder_global_categories(s, [ids[2], ids[0], ids[1]])
        assert ok["success"], ok
        names = [c.name for c in DBManagerCategories.get_user_parent_categories(s, "U_A")]
    assert names == ["ค", "ก", "ข"], f"ลำดับที่ผู้ใช้เห็นไม่ตาม: {names}"
    return "ค, ก, ข"


@check("ข้อมูล temp สำหรับหน้าแก้ไข คืนเฉพาะบรรทัดที่จะบันทึก + ยอดสุทธิ")
def _():
    from model.db import build_temp_edit_view

    raw = {
        "grand_total": 107.0,
        "transactions": [
            {"item": "ข้าว", "amount": 100, "is_actual_item": True, "priority": False},
            {"item": "รวม", "amount": 100, "is_actual_item": False, "priority": False},
            {"item": "VAT", "amount": 7, "is_actual_item": False, "priority": True},
        ],
    }
    view = build_temp_edit_view(raw)
    items = [i["item"] for i in view["items"]]
    assert items == ["ข้าว", "VAT"], f"ได้ {items}"
    assert view["grand_total"] == 107.0 and view["total_matched"] is True, f"ได้ {view}"
    # รายการที่ผู้ใช้แก้แล้วต้องถูกบันทึกทุกบรรทัด ไม่ถูกคัดซ้ำด้วย flag เดิม
    assert all(i["is_actual_item"] and not i["priority"] for i in view["items"]), view["items"]
    legacy = build_temp_edit_view(raw["transactions"])  # temp รุ่นเก่าเป็น list
    assert legacy["grand_total"] is None and len(legacy["items"]) == 2, legacy
    assert view["discounts"] == [] and legacy["discounts"] == [], view
    return "ข้าว + VAT (ตัดบรรทัดยอดรวม), ยอดสุทธิ 107 ลงตัว"


@check("หน้าแก้ไข: ส่วนลดแยก key + บันทึกกลับแล้วหักถูก + LIFF เก่าไม่ถูกตัดงบเพิ่ม")
def _():
    from model.db import build_temp_edit_view, merge_edit_discounts, select_billable_items

    raw = {
        "grand_total": 102.0,
        "transactions": _SEVEN_ELEVEN_ITEMS + [
            {"item": "ส่วนลดเอ๊ะ", "amount": 11.0, "type": "discount"},
            {"item": "บิลนี้ประหยัด", "amount": 11.0, "type": "discount"},
        ],
    }
    view = build_temp_edit_view(raw)
    # items ห้ามมีบรรทัดส่วนลด ไม่งั้น LIFF เวอร์ชันเก่าจะส่งกลับมาเป็นรายจ่าย
    assert all(i.get("type") != "discount" for i in view["items"]), view["items"]
    assert sum(i["amount"] for i in view["items"]) == 113.0, view["items"]
    assert [d["amount"] for d in view["discounts"]] == [11.0], view["discounts"]
    assert view["total_matched"] is True, view

    # LIFF ใหม่ส่ง discounts กลับ → บันทึก 102 (เส้นทางแก้ไขไม่มี grand_total)
    new_items = merge_edit_discounts(view["items"], view["discounts"])
    saved, matched = select_billable_items(new_items)
    assert round(sum(i["amount"] for i in saved), 2) == 102.0 and matched is None, saved

    # LIFF เก่าไม่ส่ง discounts → ราคาเต็ม 113 ไม่ใช่ 124
    saved_old, _ = select_billable_items(merge_edit_discounts(view["items"], None))
    assert sum(i["amount"] for i in saved_old) == 113.0, saved_old

    # ค่าขยะใน discounts ถูกทิ้ง
    junk = merge_edit_discounts([{"amount": 50.0}], [{"amount": "abc"}, {"amount": -5}, "x", {}])
    assert len(junk) == 1, junk
    return "แยก key, ใหม่ ฿102 / เก่า ฿113, ทิ้งค่าขยะ"


# ---------------------------------------------------------------------------
# admin console: audit log ต้องสะท้อนผลจริง, config ต้องตรวจชนิดค่า
# ---------------------------------------------------------------------------


class _AuditAdmin:
    id = "admin-1"
    uid = "uid-1"
    email = "admin@example.com"
    role = "admin"


def _admin_route(path_suffix: str, method: str):
    return next(r for r in _admin_routes() if r.path.endswith(path_suffix) and method in r.methods)


@check("audit log ของ admin ถูกเขียนหลังทำงานเสร็จ และบอกผลสำเร็จ/ล้มเหลว")
def _():
    import routes.api_administrator_v1 as admin_routes

    order: list[str] = []
    audits: list[dict] = []

    def fake_audit(_logger, _user, action, detail=None):
        order.append("audit")
        audits.append({"action": action, **(detail or {})})

    cases = [
        ("/config/update", "PATCH", "update_system_config",
         dict(data={"key": "k", "value": "v"}, db=_FakeSession(), user=_AuditAdmin())),
        ("/categories/{category_id}", "DELETE", "delete_global_category",
         dict(category_id=1, db=_FakeSession(), user=_AuditAdmin())),
    ]
    with patch.object(admin_routes, "audit_log", fake_audit),          patch.object(admin_routes.Utilities, "clear_config_cache"):
        for suffix, method, db_fn, kwargs in cases:
            order.clear()
            target = admin_routes.DBManagerAdmin if "config" in suffix                 else admin_routes.DBManagerCategories
            with patch.object(target, db_fn, side_effect=lambda *a, **k: order.append("write")
                              or {"success": False, "message": "x"}):
                _admin_route(suffix, method).endpoint(**kwargs)
            assert order[:2] == ["write", "audit"], f"{suffix}: ลำดับผิด {order}"

    assert all(a.get("success") is False for a in audits), f"ไม่บันทึกว่าล้มเหลว: {audits}"
    return "write → audit และบันทึก success=False เมื่อทำไม่สำเร็จ"


@check("ค่า config ถูกตรวจตามชนิด (boolean/int/json)")
def _():
    from model.db.admin import validate_config_value

    ok = [("true", "boolean"), ("False", "boolean"), ("12", "int"), ('{"a": 1}', "json"),
          ("", "string"), ("อะไรก็ได้", "string")]
    bad = [("yes", "boolean"), ("1.5", "int"), ("abc", "int"), ("{bad", "json"), ("x", "float")]
    wrong_ok = [c for c in ok if validate_config_value(*c) is not None]
    wrong_bad = [c for c in bad if validate_config_value(*c) is None]
    assert not wrong_ok and not wrong_bad, f"ปฏิเสธผิด {wrong_ok} / ปล่อยผ่านผิด {wrong_bad}"
    return f"ผ่าน {len(ok)} / ปฏิเสธ {len(bad)}"


@check("สร้าง/แก้ config ที่ค่าไม่ตรงชนิดถูกปฏิเสธ และแก้เป็นค่าว่างได้")
def _():
    from model.db import DBManagerAdmin

    with _sqlite_session() as s:
        created = DBManagerAdmin.create_system_config(s, "เปิด OCR", "is_ocr", "maybe", "boolean", None)
        assert created["success"] is False, f"สร้าง boolean='maybe' ได้: {created}"
        created = DBManagerAdmin.create_system_config(s, "ข้อความ", "msg", "สวัสดี", "string", None)
        assert created["success"], created
        updated = DBManagerAdmin.update_system_config(s, "msg", "", None, None)
        assert updated["success"], f"แก้เป็นค่าว่างไม่ได้: {updated}"
        DBManagerAdmin.create_system_config(s, "จำนวน", "limit", "5", "int", None)
        updated = DBManagerAdmin.update_system_config(s, "limit", "ห้า", None, None)
        assert updated["success"] is False, f"แก้ int เป็น 'ห้า' ได้: {updated}"

    import routes.api_administrator_v1 as admin_routes

    called = []
    with patch.object(admin_routes, "audit_log"),          patch.object(admin_routes.Utilities, "clear_config_cache"),          patch.object(admin_routes.DBManagerAdmin, "update_system_config",
                      side_effect=lambda *a, **k: called.append(a) or {"success": True}):
        _admin_route("/config/update", "PATCH").endpoint(
            data={"key": "msg", "value": ""}, db=_FakeSession(), user=_AuditAdmin()
        )
    assert called, "route ปฏิเสธค่าว่างก่อนถึง DB"
    return "boolean 'maybe' / int 'ห้า' ถูกปฏิเสธ, string ว่างได้"


# ---------------------------------------------------------------------------
# admin console: LINE Login + cookie session (docs/admin-line-login-spec.md)
# ยิงผ่าน router จริง + SQLite ในหน่วยความจำ; patch แค่การคุยกับ LINE (code = sub ของคนที่ login)
# ---------------------------------------------------------------------------

_ADMIN_ORIGIN = "https://admin.test"


@contextmanager
def _admin_auth_app():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from sqlalchemy.pool import StaticPool
    from sqlmodel import Session, SQLModel, create_engine

    import model.models as m
    import routes.api_administrator_v1 as admin_routes
    from core.config_settings import settings as _settings

    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as s:
        role = m.Role(name="admin", permissions=[])
        s.add(role)
        s.commit()
        s.add(m.Administrator(id="a-on", line_user_id="U_ON", role_id=role.id))
        s.add(m.Administrator(id="a-off", line_user_id="U_OFF", role_id=role.id, is_active=False))
        s.add(m.Administrator(id="a-mail", line_user_id="U_MAIL", email="seed@x", role_id=role.id))
        s.commit()

    def _session():
        with Session(engine) as s:
            yield s

    api = admin_routes.AdministratorAPIs(logger=_FakeLogger())
    api.setup_router()
    app = FastAPI()
    app.include_router(api.router)
    app.dependency_overrides[m.get_session] = _session

    with patch.object(_settings, "ADMIN_URL", _ADMIN_ORIGIN + "/"), patch.object(
        _settings, "LINE_CHANNEL_ID_ADMIN", "cid"
    ), patch.object(_settings, "LINE_CHANNEL_SECRET_ADMIN", "secret"), patch.object(
        admin_routes, "exchange_code_for_tokens", lambda code, *a: {"id_token": code}
    ), patch.object(
        admin_routes,
        "verify_id_token_with_line",
        lambda tok, cid: {"sub": tok, "name": "N", "email": f"{tok}@line"},
    ):
        yield TestClient(app, base_url=_ADMIN_ORIGIN), engine


def _admin_call(client, method, path, cookie=None, origin=_ADMIN_ORIGIN, **kw):
    """ยิงแบบคุม cookie เอง (ไม่ใช้ cookie jar ของ client)"""
    client.cookies.clear()
    headers = {}
    if origin:
        headers["Origin"] = origin
    if cookie:
        headers["Cookie"] = cookie
    return client.request(method, f"/api/administrator{path}", headers=headers, **kw)


def _admin_login(client, sub):
    return _admin_call(client, "POST", "/auth/line", json={"code": sub})


@check("admin LINE login: นอกรายชื่อ/ถูกปิด ไม่ได้ cookie, ผ่านแล้วได้ cookie HttpOnly และ DB เก็บแค่ hash")
def _():
    from sqlmodel import Session, select

    import model.models as m
    from middleware.auth import ADMIN_SESSION_COOKIE

    with _admin_auth_app() as (client, engine):
        r = _admin_login(client, "U_NOBODY")
        assert r.status_code == 401, (r.status_code, r.text)
        assert "set-cookie" not in r.headers, "คนนอกรายชื่อต้องไม่ได้ cookie"
        with Session(engine) as s:
            assert len(s.exec(select(m.Administrator)).all()) == 3, "ห้ามสร้างแถว Administrator ให้คนนอก"

        r = _admin_login(client, "U_OFF")
        assert r.status_code == 403, (r.status_code, r.text)
        assert "set-cookie" not in r.headers, "admin ที่ถูกปิดต้องไม่ได้ cookie"
        with Session(engine) as s:
            assert not s.exec(select(m.AdminSession)).all(), "ไม่ผ่านแล้วต้องไม่มี session ใน DB"

        r = _admin_login(client, "U_ON")
        assert r.status_code == 200, (r.status_code, r.text)
        assert r.json()["data"]["role"] == "admin", r.json()
        assert r.json()["data"]["email"] == "U_ON@line", "admin ที่ยังไม่มีอีเมลต้องได้อีเมลจาก LINE"
        r2 = _admin_login(client, "U_MAIL")
        assert r2.json()["data"]["email"] == "seed@x", "อีเมลเดิม (actor ใน audit) ห้ามถูกเขียนทับ"
        cookie = r.headers["set-cookie"].lower()
        for part in ("httponly", "samesite=lax", "path=/api/administrator", "max-age=604800"):
            assert part in cookie, f"cookie ขาด {part}: {cookie}"
        token = r.cookies.get(ADMIN_SESSION_COOKIE)
        with Session(engine) as s:
            rows = s.exec(select(m.AdminSession)).all()
        rows = [row for row in rows if row.admin_id == "a-on"]
        assert len(rows) == 1 and rows[0].token_hash != token, "DB ต้องเก็บ hash ไม่ใช่ token จริง"
    return "นอกรายชื่อ 401 / ถูกปิด 403 (ไม่มี cookie) / ผ่าน = cookie 7 วัน + hash ใน DB + อีเมลจาก LINE"


@check("admin session: ปลอม/หมดอายุ/logout แล้ว = 401, ปิดใช้งานกลางทาง = 403, cookie สองระบบใช้ข้ามกันไม่ได้")
def _():
    from datetime import datetime, timedelta

    from fastapi import HTTPException
    from sqlmodel import Session, select

    import model.models as m
    import middleware.line_auth as user_auth
    from middleware.auth import ADMIN_SESSION_COOKIE, DISABLED_DETAIL
    from middleware.line_auth import SESSION_COOKIE

    with _admin_auth_app() as (client, engine):
        token = _admin_login(client, "U_ON").cookies.get(ADMIN_SESSION_COOKIE)
        good = f"{ADMIN_SESSION_COOKIE}={token}"
        r = _admin_call(client, "GET", "/me", cookie=good)
        assert r.status_code == 200, f"cookie ที่ถูกต้องต้องผ่าน: {r.status_code} {r.text}"

        r = _admin_call(client, "GET", "/me", cookie=f"{ADMIN_SESSION_COOKIE}=forged")
        assert r.status_code == 401, "cookie ปลอมต้องได้ 401"
        # cookie ของ dashboard (คนละชื่อ) ใช้กับ route ของ admin ไม่ได้
        r = _admin_call(client, "GET", "/me", cookie=f"{SESSION_COOKIE}={token}")
        assert r.status_code == 401, "cookie ชื่อ jodnid_session ต้องใช้กับ admin ไม่ได้"
        # และ cookie ของ admin ใช้กับ route ผู้ใช้ไม่ได้
        try:
            user_auth.get_current_user(
                type("R", (), {"cookies": {ADMIN_SESSION_COOKIE: token}})(), None
            )
            raise AssertionError("cookie ของ admin ต้องใช้กับ route ผู้ใช้ไม่ได้")
        except HTTPException as e:
            assert e.status_code == 401, e.status_code

        with Session(engine) as s:
            admin = s.get(m.Administrator, "a-on")
            admin.is_active = False
            s.add(admin)
            s.commit()
        r = _admin_call(client, "GET", "/me", cookie=good)
        assert r.status_code == 403 and r.json()["detail"] == DISABLED_DETAIL, r.text
        with Session(engine) as s:
            admin = s.get(m.Administrator, "a-on")
            admin.is_active = True
            s.add(admin)
            row = s.exec(select(m.AdminSession)).first()
            row.expires_at = datetime.utcnow() - timedelta(seconds=1)
            s.add(row)
            s.commit()
        assert _admin_call(client, "GET", "/me", cookie=good).status_code == 401, "หมดอายุ = 401"

        token = _admin_login(client, "U_ON").cookies.get(ADMIN_SESSION_COOKIE)
        good = f"{ADMIN_SESSION_COOKIE}={token}"
        r = _admin_call(client, "POST", "/logout", cookie=good)
        assert r.status_code == 200, f"logout: {r.status_code} {r.text}"
        assert "path=/api/administrator" in r.headers.get("set-cookie", "").lower(), r.headers
        assert _admin_call(client, "GET", "/me", cookie=good).status_code == 401, "logout แล้ว = 401"
    return "ปลอม/หมดอายุ/logout 401, ปิดใช้งาน 403, cookie ข้ามระบบไม่ได้"


@check("admin route ที่เขียนข้อมูลต้องมี Origin ของ admin console (กัน CSRF)")
def _():
    from middleware.auth import ADMIN_SESSION_COOKIE

    with _admin_auth_app() as (client, _engine):
        token = _admin_login(client, "U_ON").cookies.get(ADMIN_SESSION_COOKIE)
        good = f"{ADMIN_SESSION_COOKIE}={token}"
        body = {"json": {"key": "is_ocr_active", "value": "true"}}
        for origin in ("https://evil.example", None):
            r = _admin_call(client, "PATCH", "/config/toggle", cookie=good, origin=origin, **body)
            assert r.status_code == 403, f"Origin={origin} ต้องได้ 403 แต่ได้ {r.status_code}"
            r = _admin_call(client, "POST", "/auth/line", origin=origin, json={"code": "U_ON"})
            assert r.status_code == 403 and "set-cookie" not in r.headers, "login ต้องเช็ค Origin"
        r = _admin_call(client, "GET", "/me", cookie=good, origin=None)
        assert r.status_code == 200, "GET ไม่ต้องมี Origin"
    return "Origin ผิด/ไม่มี = 403 ทั้ง PATCH และ login, GET ผ่าน"


@check("import ของเว็บทุกตัวสะกดตัวพิมพ์ตรงกับชื่อไฟล์จริง (build บน Linux/Vercel)")
def _():
    import re

    root = Path(__file__).resolve().parent.parent / "web"
    pattern = re.compile(r"""(?:from|import)\s+["'](\.{1,2}/[^"']+)["']""")
    exts = ("", ".js", ".jsx", ".ts", ".tsx", "/index.js", "/index.jsx", "/index.ts", "/index.tsx")
    checked, broken = 0, []
    for src in root.glob("*/src/**/*"):
        if src.suffix not in (".js", ".jsx", ".ts", ".tsx") or "node_modules" in src.parts:
            continue
        for spec in pattern.findall(src.read_text("utf-8", errors="ignore")):
            checked += 1
            ok = False
            for ext in exts:
                target = (src.parent / (spec + ext)).resolve()
                if not target.is_file():
                    continue
                # เทียบชื่อจริงบนดิสก์ทีละชั้น (Windows หาไฟล์เจอแม้ตัวพิมพ์ไม่ตรง แต่ Linux ไม่เจอ)
                rel = Path(spec + ext)
                cur = src.parent
                ok = True
                for part in rel.parts:
                    if part in (".", ".."):
                        cur = cur.parent if part == ".." else cur
                        continue
                    if part not in {c.name for c in cur.iterdir()}:
                        ok = False
                        break
                    cur = cur / part
                if ok:
                    break
            if not ok:
                broken.append(f"{src.relative_to(root)}: {spec}")
    assert not broken, f"import ที่ตัวพิมพ์ไม่ตรง/หาไม่เจอ: {broken[:5]}"
    return f"ตรวจ {checked} import"


# ---------------------------------------------------------------------------
# web app: ประวัติรายการ / แก้ไข / ลบ / export — ยอดงบต้องตามไปด้วย
# ---------------------------------------------------------------------------


def _seed_web_world(session):
    """U_A มีรายการเดือนนี้ 3 (อาหาร 100, เดินทาง 40, รายรับ 1000) + เดือนก่อน 1 + ไม่มีหมวด 1, U_B 1"""
    from datetime import datetime, timedelta

    from model.models import Categories, Transactions, UserBudget, Users

    now = datetime.now()
    last_month = now.replace(day=1) - timedelta(days=1)
    session.add_all([Users(line_user_id="U_A"), Users(line_user_id="U_B")])
    food, travel = Categories(name="อาหาร", icon="🍜"), Categories(name="เดินทาง", icon="🚗")
    session.add_all([food, travel])
    session.commit()

    def tx(tx_id, amount, cat, tx_type="expense", when=now, user="U_A"):
        session.add(Transactions(id=tx_id, user_id=user, amount=amount, item_name=tx_id,
                                 category_id=cat, transaction_type=tx_type,
                                 transaction_date=when, source_type="text"))

    tx("food", 100, food.id)
    tx("travel", 40, travel.id)
    tx("salary", 1000, food.id, tx_type="income")
    tx("old", 70, food.id, when=last_month)
    tx("nocat", 5, None)
    tx("b_tx", 999, food.id, user="U_B")
    for cat_id, spent in ((food.id, 100), (travel.id, 40)):
        session.add(UserBudget(user_id="U_A", category_id=cat_id, amount=1000,
                               current_spent=spent, month=now.month, year=now.year))
    session.commit()
    return now, food.id, travel.id


def _spent(session, category_id):
    from sqlmodel import select

    from model.models import UserBudget

    session.expire_all()
    return session.exec(
        select(UserBudget).where(UserBudget.user_id == "U_A", UserBudget.category_id == category_id)
    ).first().current_spent


@check("ประวัติรายการบนเว็บ: กรองเดือน/หมวด, แบ่งหน้า, ยอดรวมของเดือน, ไม่หายเมื่อไม่มีหมวด")
def _():
    from model.db import DBManagerTransactions

    with _sqlite_session() as s:
        now, food_id, _travel = _seed_web_world(s)
        page = DBManagerTransactions.get_user_transactions(s, "U_A", now.month, now.year)
        ids = {i["id"] for i in page["items"]}
        assert ids == {"food", "travel", "salary", "nocat"}, f"ได้ {ids}"
        assert page["total"] == 4 and page["totals"] == {"income": 1000, "expense": 145}, page
        assert all("category_icon" in i for i in page["items"]), page["items"][0]
        only_food = DBManagerTransactions.get_user_transactions(
            s, "U_A", now.month, now.year, category_id=food_id
        )
        assert {i["id"] for i in only_food["items"]} == {"food", "salary"}, only_food
        paged = DBManagerTransactions.get_user_transactions(
            s, "U_A", now.month, now.year, limit=2, offset=0
        )
        assert len(paged["items"]) == 2 and paged["total"] == 4, paged

        def ids_of(**kw):
            page = DBManagerTransactions.get_user_transactions(s, "U_A", now.month, now.year, **kw)
            return {i["id"] for i in page["items"]}

        assert ids_of(q="อาหาร") == {"food", "salary"}, "ค้นตามชื่อหมวด"
        assert ids_of(q="อาหาร", all_time=True) == {"food", "salary", "old"}, "ค้นทุกเดือน"
        assert ids_of(q="trav") == {"travel"}, "ค้นตามชื่อรายการ"
        assert ids_of(q="%") == set(), "% ต้องเป็นตัวอักษร ไม่ใช่ wildcard"
        assert ids_of(min_amount=50, max_amount=500) == {"food"}, "ช่วงยอด"
        assert "b_tx" not in ids_of(all_time=True), "เห็นของคนอื่น"
    return "เดือนนี้ 4 รายการ, รายรับ 1000 / รายจ่าย 145, กรองหมวด/แบ่งหน้า/ค้นหาได้"


@check("session เว็บ: cookie ถูกต้องได้ sub ของเจ้าของ, หมดอายุ/ลบแล้ว/ปลอม ได้ 401, DB ไม่เก็บ token จริง")
def _():
    import asyncio
    from datetime import datetime, timedelta

    from fastapi import HTTPException
    from sqlmodel import select
    from starlette.requests import Request

    from middleware.line_auth import SESSION_COOKIE, get_current_user
    from model.db import DBManagerUsers
    from model.models import WebSession

    def call(session, token):
        headers = [(b"cookie", f"{SESSION_COOKIE}={token}".encode())] if token else []
        req = Request({"type": "http", "headers": headers})
        try:
            return get_current_user(req, session)["sub"]
        except HTTPException as e:
            return e.status_code

    with _sqlite_session() as session:
        _seed_web_world(session)
        token = DBManagerUsers.create_web_session(session, "U_A")
        assert call(session, token) == "U_A"
        assert session.get(WebSession, token) is None, "เก็บ token จริงลง DB"
        assert call(session, "ปลอม") == 401 and call(session, None) == 401

        old = DBManagerUsers.create_web_session(session, "U_B")
        for row in session.exec(select(WebSession)).all():
            if row.user_id == "U_B":
                row.expires_at = datetime.utcnow() - timedelta(seconds=1)
                session.add(row)
        session.commit()
        assert call(session, old) == 401, "session หมดอายุยังใช้ได้"

        DBManagerUsers.delete_web_session(session, token)
        assert call(session, token) == 401, "logout แล้วยังใช้ได้"
    return "ผ่าน 5 กรณี"


@check("ส่งต่อ login เข้า PWA: ต้องยืนยันรหัสถูก, รับได้ครั้งเดียว, ต้องถือ claim token, หมดอายุแล้วใช้ไม่ได้")
def _():
    from datetime import datetime, timedelta

    from sqlmodel import select

    from model.db import DBManagerUsers
    from model.models import LoginHandoff

    with _sqlite_session() as session:
        _seed_web_world(session)
        h = DBManagerUsers.start_login_handoff(session)
        state, claim = h["state"], h["claim_token"]
        hashes = [r.claim_hash for r in session.exec(select(LoginHandoff))]
        assert claim not in hashes, "เก็บ claim token จริงลง DB"

        assert DBManagerUsers.claim_login_handoff(session, state, claim) == ("pending", None)
        wrong_code = state[:-4] + ("0000" if h["code"] != "0000" else "1111")
        assert not DBManagerUsers.approve_login_handoff(session, wrong_code, "U_A"), "รหัสผิดยังผ่าน"
        assert DBManagerUsers.approve_login_handoff(session, state, "U_A")
        assert not DBManagerUsers.approve_login_handoff(session, state, "U_B"), "ยืนยันซ้ำทับผู้ใช้ได้"
        assert DBManagerUsers.claim_login_handoff(session, state, "ปลอม") == ("gone", None)
        assert DBManagerUsers.claim_login_handoff(session, state, claim) == ("ok", "U_A")
        assert DBManagerUsers.claim_login_handoff(session, state, claim) == ("gone", None), "รับซ้ำได้"

        h2 = DBManagerUsers.start_login_handoff(session)
        row = session.get(LoginHandoff, h2["state"][2:].partition(".")[0])
        row.expires_at = datetime.utcnow() - timedelta(seconds=1)
        session.add(row)
        session.commit()
        assert not DBManagerUsers.approve_login_handoff(session, h2["state"], "U_A"), "หมดอายุยังยืนยันได้"
        assert DBManagerUsers.claim_login_handoff(session, h2["state"], h2["claim_token"]) == ("gone", None)
    return "ผ่าน 9 กรณี"


@check("สแกนเบื้องหลัง: อ่านเสร็จเก็บผล + แจ้งเตือน, พังเก็บข้อความไทย, ของคนอื่นไม่เห็น, ค้างนานตีเป็นไม่สำเร็จ")
def _():
    from datetime import datetime, timedelta

    import routes.api_liff_v1 as liff
    from model.db import DBManagerScanJobs
    from model.db.scan_jobs import STALE_ERROR
    from model.models import ScanJob

    class _Logger:
        def info(self, **_):
            pass

        def error(self, **_):
            pass

    pushes = []
    old = (liff.engine, liff._read_receipt, liff.notify_user)
    with _sqlite_session() as session:
        _seed_web_world(session)
        try:
            liff.engine = session.get_bind()
            liff.notify_user = lambda db, uid, **kw: pushes.append((uid, kw["title"], kw["url"]))

            # อ่านสำเร็จ → done + ผลแปลงเป็น JSON ได้ (datetime ใน possible_duplicate) + แจ้งเตือนลิงก์ไปหน้าตรวจ
            ok = DBManagerScanJobs.create_job(session, "U_A")
            liff._read_receipt = lambda *a: (
                {"items": [{"amount": 60}], "grand_total": 60, "possible_duplicate": {"date": datetime.now()}},
                None,
            )
            liff._process_scan_job(_Logger(), ok.id, "U_A", b"x", b"x")
            job = DBManagerScanJobs.get_job(session, "U_A", ok.id)
            assert job["status"] == "done" and job["result"]["grand_total"] == 60, job
            assert isinstance(job["result"]["possible_duplicate"]["date"], str), "datetime ไม่ถูกแปลง"
            assert pushes[-1] == ("U_A", "🧾 อ่านสลิปเสร็จแล้ว", f"/add?scan={ok.id}"), pushes

            # อ่านไม่ได้ → failed + ข้อความไทยของ ScanFailed, exception อื่น → ข้อความกลาง
            bad = DBManagerScanJobs.create_job(session, "U_A")

            def _fail(*_a):
                raise liff.ScanFailed(422, "อ่านรูปนี้ไม่ได้")

            liff._read_receipt = _fail
            liff._process_scan_job(_Logger(), bad.id, "U_A", b"x", b"x")
            job = DBManagerScanJobs.get_job(session, "U_A", bad.id)
            assert job["status"] == "failed" and job["error"] == "อ่านรูปนี้ไม่ได้", job
            assert pushes[-1][1] == "⚠️ อ่านสลิปไม่สำเร็จ", pushes

            # ผู้ใช้กดทิ้งระหว่างอ่าน → ไม่แจ้งเตือน
            gone = DBManagerScanJobs.create_job(session, "U_A")
            assert DBManagerScanJobs.delete_job(session, "U_A", gone.id)
            n = len(pushes)
            liff._read_receipt = lambda *a: ({"items": []}, None)
            liff._process_scan_job(_Logger(), gone.id, "U_A", b"x", b"x")
            assert len(pushes) == n, "งานที่ถูกทิ้งแล้วยังแจ้งเตือน"

            # ของคนอื่น: อ่าน/ลบไม่ได้ และไม่อยู่ในรายการ
            assert DBManagerScanJobs.get_job(session, "U_B", ok.id) is None
            assert not DBManagerScanJobs.delete_job(session, "U_B", ok.id)
            assert DBManagerScanJobs.list_jobs(session, "U_B") == []

            # ค้าง processing นาน (server restart) → failed, เก่าเกิน 7 วัน → ลบ
            stale = ScanJob(user_id="U_A", created_at=datetime.now() - timedelta(minutes=30))
            old_job = ScanJob(user_id="U_A", status="done", created_at=datetime.now() - timedelta(days=8))
            session.add_all([stale, old_job])
            session.commit()
            stale_id, old_id = stale.id, old_job.id
            ids = {j["id"]: j for j in DBManagerScanJobs.list_jobs(session, "U_A")}
            assert ids[stale_id]["status"] == "failed" and ids[stale_id]["error"] == STALE_ERROR
            assert old_id not in ids, "งานเก่าเกิน 7 วันไม่ถูกลบ"
        finally:
            liff.engine, liff._read_receipt, liff.notify_user = old
    return "done/failed/ทิ้งแล้วไม่แจ้ง/กันคนอื่น/ค้างนาน/หมดอายุ"


@check("Web Push: payload เข้ารหัสแล้วผู้รับถอดได้ตรง, 410 ลบ subscription, ไม่มีเครื่อง = ไม่ถึง")
def _():
    import base64
    import json
    from types import SimpleNamespace

    import http_ece
    import pywebpush
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    import helper.notify as notify
    from core.config_settings import settings
    from model.db import DBManagerPush

    b64 = lambda raw: base64.urlsafe_b64encode(raw).rstrip(b"=").decode()  # noqa: E731
    point = lambda k: k.public_key().public_bytes(  # noqa: E731
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    vapid, browser = ec.generate_private_key(ec.SECP256R1()), ec.generate_private_key(ec.SECP256R1())
    auth = b"0123456789abcdef"
    sub = SimpleNamespace(endpoint="https://push.example/abc", p256dh=b64(point(browser)), auth=b64(auth))

    sent = {}

    def fake_post(url, data=None, headers=None, timeout=None, **_):
        sent.update(url=url, data=data, headers=headers)
        return SimpleNamespace(status_code=201, text="", headers={})

    old_post, old_key = pywebpush.requests.post, settings.VAPID_PRIVATE_KEY
    pywebpush.requests.post = fake_post
    settings.VAPID_PRIVATE_KEY = b64(vapid.private_numbers().private_value.to_bytes(32, "big"))
    try:
        assert notify.send_web_push(sub, {"title": "ทดสอบ", "body": "งบ"}) == 201
        plain = http_ece.decrypt(sent["data"], private_key=browser, auth_secret=auth, version="aes128gcm")
        assert json.loads(plain) == {"title": "ทดสอบ", "body": "งบ"}, plain
        assert sent["headers"]["authorization"].startswith("vapid t="), "ไม่มี VAPID JWT"

        codes = iter([])
        old_send = notify.send_web_push
        notify.send_web_push = lambda s, payload: next(codes)
        try:
            with _sqlite_session() as session:
                _seed_web_world(session)
                DBManagerPush.save_subscription(session, "U_A", "https://p/1", "k", "a")
                codes = iter([201])
                assert notify.notify_user(session, "U_A", title="t", body="b") is True
                codes = iter([410])
                assert notify.notify_user(session, "U_A", title="t", body="b") is False
                assert DBManagerPush.get_subscriptions(session, "U_A") == [], "410 แล้วไม่ลบ"
                assert notify.notify_user(session, "U_A", title="t", body="b") is False, "ไม่มีเครื่อง"
                # เครื่องเดิมเปลี่ยนบัญชี → ย้ายไปเป็นของคนใหม่ ไม่ซ้ำ
                assert DBManagerPush.save_subscription(session, "U_A", "https://p/2", "k", "a")[1]
                # กดเปิดซ้ำบนเครื่องเดิม = ไม่ใช่เครื่องใหม่ → ไม่ส่งแจ้งเตือนต้อนรับซ้ำ
                assert not DBManagerPush.save_subscription(session, "U_A", "https://p/2", "k", "a")[1]
                assert DBManagerPush.save_subscription(session, "U_B", "https://p/2", "k", "a")[1]
                assert not DBManagerPush.get_subscriptions(session, "U_A")
                assert len(DBManagerPush.get_subscriptions(session, "U_B")) == 1
                assert not DBManagerPush.delete_subscription(session, "https://p/2", "U_A")
        finally:
            notify.send_web_push = old_send
    finally:
        pywebpush.requests.post, settings.VAPID_PRIVATE_KEY = old_post, old_key
    return "ถอดรหัสตรง, 201 ถึง, 410 ลบ subscription, ไม่มีเครื่อง = ไม่ถึง, ย้ายเจ้าของ endpoint, เครื่องใหม่เท่านั้นได้ต้อนรับ"


@check("รายการประจำ: จดเมื่อถึงวัน เดือนละครั้ง ไม่จดย้อนตอนสร้าง และลบของคนอื่นไม่ได้")
def _():
    from datetime import datetime

    from sqlmodel import select

    from model.db import DBManagerRecurring
    from model.models import Transactions

    with _sqlite_session() as s:
        _seed_web_world(s)
        mar10 = datetime(2026, 3, 10, 9)
        late = DBManagerRecurring.create_recurring(
            s, "U_A", {"item_name": "ค่าเน็ต", "amount": 599, "category": "อาหาร", "day_of_month": 5}, mar10
        )
        rent = DBManagerRecurring.create_recurring(
            s, "U_A", {"item_name": "ค่าเช่า", "amount": 5000, "category": "อาหาร", "day_of_month": 15}, mar10
        )
        assert late.last_run == "2026-03", "วันเลยมาแล้วต้องเริ่มเดือนหน้า"

        def saved():
            return s.exec(select(Transactions).where(Transactions.source_type == "recurring")).all()

        assert DBManagerRecurring.run_due(s, mar10) == [] and not saved()
        assert [r.id for r in DBManagerRecurring.run_due(s, datetime(2026, 3, 15, 8))] == [rent.id]
        assert DBManagerRecurring.run_due(s, datetime(2026, 3, 20, 8)) == [], "จดเบิ้ลในเดือนเดียวกัน"
        assert len(saved()) == 1 and saved()[0].transaction_date.day == 15, saved()
        assert len(DBManagerRecurring.run_due(s, datetime(2026, 4, 16, 8))) == 2, "เดือนถัดไปต้องจดทั้งคู่"
        assert len(saved()) == 3
        assert not DBManagerRecurring.delete_recurring(s, "U_B", rent.id), "ลบของคนอื่นได้"
        assert DBManagerRecurring.delete_recurring(s, "U_A", rent.id)
    return "มี.ค. จด 1 (ค่าเน็ตเริ่มเม.ย.), รันซ้ำไม่เบิ้ล, เม.ย. จด 2"


@check("กราฟเทียบเดือน: เรียงเก่า→ใหม่, แยกรับ/จ่าย, รวมหมวดตามแม่, ไม่ปนของคนอื่น")
def _():
    from model.db import DBManagerDashboard

    with _sqlite_session() as s:
        now, food_id, travel_id = _seed_web_world(s)
        t = DBManagerDashboard.get_monthly_trend(s, "U_A", 3, now)
        assert len(t["months"]) == 3 and (t["months"][-1]["year"], t["months"][-1]["month"]) == (
            now.year, now.month), t["months"]
        cur, prev = t["months"][-1], t["months"][-2]
        assert cur["expense"] == 145 and cur["income"] == 1000, cur
        assert cur["by_category"] == {str(food_id): 100, str(travel_id): 40, "none": 5}, cur
        assert prev["expense"] == 70, "เดือนก่อนต้องมี old 70 (U_B 999 ห้ามปน)"
        assert {c["name"] for c in t["categories"]} == {"อาหาร", "เดินทาง"}
    return "3 เดือน, เดือนนี้ จ่าย 145 / รับ 1000, เดือนก่อน 70"


@check("สแกนบนเว็บ: ผูกรูปของคนอื่นไม่ได้ และส่วนลดถูกกระจายตอนบันทึกโดยตัดงบเท่ายอดจ่ายจริง")
def _():
    from model.db import DBManagerTransactions, merge_edit_discounts
    from model.models import Attachments

    with _sqlite_session() as session:
        _now, food, _travel = _seed_web_world(session)
        session.add(Attachments(id="att_a", user_id="U_A", file_path="x.jpg", file_type="image/jpeg"))
        session.commit()
        assert DBManagerTransactions.owns_attachment(session, "att_a", "U_A")
        assert not DBManagerTransactions.owns_attachment(session, "att_a", "U_B")
        assert not DBManagerTransactions.owns_attachment(session, "nope", "U_A")

        items = [
            {"note": n, "amount": a, "category": "อาหาร", "is_actual_item": True, "source_type": "image"}
            for n, a in (("ข้าว", 80), ("น้ำ", 20))
        ]
        result = DBManagerTransactions.confirm_and_save_transaction(
            session,
            user_id="U_A",
            items=merge_edit_discounts(items, [{"item": "ส่วนลด", "amount": 10}]),
            attachment_id="att_a",
        )
        assert result["count"] == 2 and abs(result["total"] - 90) < 0.01, result
        assert abs(_spent(session, food) - 190) < 0.01
    return "รูปคนอื่นถูกปฏิเสธ, 100 − 10 = ตัดงบ 90"


@check("สแกนสลิปซ้ำ: เตือนเมื่อชุดจากรูปยอดรวมเท่ากันใน 7 วัน ไม่นับข้อความ/คนอื่น/เกินช่วง")
def _():
    from datetime import timedelta

    from model.db import DBManagerTransactions
    from model.models import Attachments

    find = DBManagerTransactions.find_recent_scan_duplicate
    with _sqlite_session() as s:
        now, _food, _travel = _seed_web_world(s)
        s.add(Attachments(id="att_dup", user_id="U_A", file_path="x.jpg", file_type="image/jpeg"))
        s.commit()
        items = [
            {"note": n, "amount": a, "category": "อาหาร", "is_actual_item": True, "source_type": "image"}
            for n, a in (("ข้าว", 80), ("น้ำ", 20))
        ]
        DBManagerTransactions.confirm_and_save_transaction(
            s, user_id="U_A", items=items, attachment_id="att_dup"
        )
        hit = find(s, "U_A", 100.0)
        assert hit and hit["count"] == 2 and hit["total"] == 100, hit
        assert find(s, "U_A", 100.004), "ปัดเศษสตางค์แล้วไม่เจอ"
        assert find(s, "U_A", 101) is None, "ยอดต่างกันแต่ยังเตือน"
        assert find(s, "U_B", 100) is None, "เห็นสลิปของคนอื่น"
        assert find(s, "U_A", 100, now=now + timedelta(days=8)) is None, "เกิน 7 วันยังเตือน"
        assert find(s, "U_A", 0) is None
        # รายการที่จดด้วยข้อความ (ไม่มีรูปแนบ) ยอดเท่ากันไม่นับ
        DBManagerTransactions.confirm_and_save_transaction(
            s, user_id="U_A", items=[{"note": "ค่าข้าว", "amount": 55, "category": "อาหาร"}]
        )
        assert find(s, "U_A", 55) is None, "รายการจากข้อความถูกนับเป็นสลิปซ้ำ"
    return "ชุด 80+20 เจอที่ 100, ยอดต่าง/คนอื่น/เกิน 7 วัน/ข้อความ ไม่เตือน"


@check("แก้รายการบนเว็บแล้วย้ายยอดงบตามหมวด/จำนวน/ชนิด")
def _():
    from model.db import DBManagerTransactions

    with _sqlite_session() as s:
        _now, food_id, travel_id = _seed_web_world(s)
        moved = DBManagerTransactions.update_user_transaction(
            s, "U_A", "food", {"amount": 150, "category_id": travel_id}
        )
        assert moved["success"], moved
        assert (_spent(s, food_id), _spent(s, travel_id)) == (0, 190), "ย้ายหมวดแล้วงบไม่ตาม"
        DBManagerTransactions.update_user_transaction(s, "U_A", "food", {"type": "income"})
        assert _spent(s, travel_id) == 40, "เปลี่ยนเป็นรายรับแล้วยังตัดงบ"
        other = DBManagerTransactions.update_user_transaction(s, "U_A", "b_tx", {"amount": 1})
        assert other["success"] is False, "แก้รายการของคนอื่นได้"
        bad = DBManagerTransactions.update_user_transaction(s, "U_A", "travel", {"amount": -5})
        assert bad["success"] is False, "ยอมรับจำนวนติดลบ"
    return "อาหาร 100→0, เดินทาง 40→190→40 (เปลี่ยนเป็นรายรับ), ของคนอื่นแก้ไม่ได้"


@check("ลบรายการบนเว็บแล้วคืนยอดงบ (ไม่ติดลบ) และลบของคนอื่นไม่ได้")
def _():
    from model.db import DBManagerTransactions
    from model.models import Transactions

    with _sqlite_session() as s:
        _now, food_id, _travel = _seed_web_world(s)
        assert DBManagerTransactions.delete_user_transaction(s, "U_A", "food")["success"]
        assert _spent(s, food_id) == 0 and s.get(Transactions, "food") is None
        assert DBManagerTransactions.delete_user_transaction(s, "U_A", "b_tx")["success"] is False
        assert s.get(Transactions, "b_tx") is not None
        assert DBManagerTransactions.delete_user_transaction(s, "U_A", "salary")["success"]
        assert _spent(s, food_id) == 0, "ลบรายรับแล้วไปลดงบ"
    return "อาหาร 100→0, ลบรายรับไม่แตะงบ, ของคนอื่นยังอยู่"


@check("จดจากเว็บแล้วกดเลิกทำ: คืนงบทั้งชุด และคนอื่นเลิกทำด้วย token เดียวกันไม่ได้")
def _():
    from sqlmodel import select

    from model.db import DBManagerTransactions
    from model.models import Transactions

    with _sqlite_session() as s:
        now, food_id, _t = _seed_web_world(s)
        items = [
            {"amount": "60.00", "category": "อาหาร", "type": "expense", "note": "ค่าข้าว",
             "date": now.date().isoformat(), "is_actual_item": True, "priority": False,
             "source_type": "web"},
            {"amount": "25000.00", "category": "อาหาร", "type": "income", "note": "เงินเดือน",
             "date": now.date().isoformat(), "is_actual_item": True, "priority": False,
             "source_type": "web"},
        ]
        result = DBManagerTransactions.confirm_and_save_transaction(
            s, user_id="U_A", edit=False, items=items
        )
        token = result["undo_token"]
        assert _spent(s, food_id) == 160, "รายจ่ายไม่ถูกตัดงบ / รายรับไปตัดงบ"
        web_rows = s.exec(select(Transactions).where(Transactions.source_type == "web")).all()
        assert len(web_rows) == 2, "source_type ไม่ใช่ web"
        assert DBManagerTransactions.undo_transaction(s, "U_B", token) is False
        assert _spent(s, food_id) == 160, "คนอื่นเลิกทำได้"
        assert DBManagerTransactions.undo_transaction(s, "U_A", token) is True
        assert _spent(s, food_id) == 100 and s.get(Transactions, "food") is not None
    return "อาหาร 100→160→100, U_B เลิกทำไม่ได้, รายการเดิมไม่หาย"


@check("export CSV ของเดือน: มี BOM ให้ Excel อ่านภาษาไทยได้ และเฉพาะของผู้ใช้คนนั้น")
def _():
    import csv
    import io

    from model.db import DBManagerTransactions

    with _sqlite_session() as s:
        now, _f, _t = _seed_web_world(s)
        text = DBManagerTransactions.export_user_transactions_csv(s, "U_A", now.month, now.year)
    assert text.startswith("\ufeff"), "ไม่มี BOM"
    rows = list(csv.reader(io.StringIO(text.lstrip("\ufeff"))))
    assert rows[0][0] == "วันที่" and len(rows) == 5, rows
    assert not any("b_tx" in r for r in rows), "มีรายการของคนอื่น"
    return f"{len(rows) - 1} แถว + หัวตาราง"


@check("แก้รายการโดยไม่เปลี่ยนวันคงเวลาเดิม และ CSV กันสูตร Excel")
def _():
    from model.db import DBManagerTransactions
    from model.models import Transactions

    with _sqlite_session() as s:
        now, food_id, _t = _seed_web_world(s)
        before = s.get(Transactions, "food").transaction_date
        DBManagerTransactions.update_user_transaction(
            s, "U_A", "food", {"item_name": "ข้าวมันไก่", "date": before.date().isoformat()}
        )
        s.expire_all()
        after = s.get(Transactions, "food").transaction_date
        assert after == before, f"เวลาเปลี่ยนจาก {before} เป็น {after}"
        DBManagerTransactions.update_user_transaction(s, "U_A", "travel", {"item_name": "=1+1"})
        text = DBManagerTransactions.export_user_transactions_csv(s, "U_A", now.month, now.year)
        only_food = DBManagerTransactions.export_user_transactions_csv(
            s, "U_A", now.month, now.year, category_id=food_id
        )
    assert "'=1+1" in text and ",=1+1," not in text, "ไม่ได้กันสูตร"
    assert "=1+1" not in only_food, "export ไม่ได้กรองตามหมวด"
    return "เวลาเดิมคงอยู่, '=1+1 ใน CSV, export กรองหมวดได้"


@check("หน้า Onboarding มือถือ/จอคอม ไม่เรียก API เอง — logic บันทึกงบอยู่ใน useOnboarding ที่เดียว")
def _():
    import re

    src = Path(__file__).resolve().parent.parent / "web" / "dashboard" / "src" / "features" / "dashboard"
    hook = (src / "hooks" / "useOnboarding.js").read_text("utf-8")
    for needle in ("saveBudget", "setOnboardStatus", "/api/categories/add"):
        assert needle in hook, f"useOnboarding ไม่มี {needle}"

    forbidden = re.compile(r"\bapi\.|saveBudget|setOnboardStatus|/api/|common/lib/api")
    screens = sorted(src.glob("pages/*Onboarding*.jsx"))
    assert {p.name for p in screens} >= {"MobileOnboarding.jsx", "WebOnboarding.jsx"}, screens
    offenders = [p.name for p in screens if forbidden.search(p.read_text("utf-8"))]
    assert not offenders, f"หน้าจอที่เรียก API เอง: {offenders}"
    return f"ตรวจ {len(screens)} หน้าจอ"

# ------------------------------------------------ คาดการณ์ยอดสิ้นเดือน + คำแนะนำรายเดือน


def _seed_forecast_world(session):
    """
    U_F ณ 10 พ.ย. 2026 (เดือน 30 วัน → เหลือ 20 วัน) ใช้มาแล้ว 40 วัน
    อาหาร: วันละ 100 + กาแฟ(ลูก) วันละ 10 ตลอด 28 วัน + ค่าเช่า 4,000 ก้อนเดียว งบ 6,000
    เดินทาง: 600 ครั้งเดียว งบ 500 / ช้อปปิ้ง: ไม่มีรายจ่าย งบ 1,000
    """
    from datetime import datetime, timedelta

    from model.models import Categories, Transactions, UserBudget, Users

    now = datetime(2026, 11, 10, 12, 0)
    session.add(Users(line_user_id="U_F"))
    food, travel, shop = (Categories(name=n, icon=i) for n, i in
                          [("อาหาร", "🍜"), ("เดินทาง", "🚗"), ("ช้อปปิ้ง", "🛍️")])
    session.add_all([food, travel, shop])
    session.commit()
    coffee = Categories(name="กาแฟ", icon="☕", parent_id=food.id)
    session.add(coffee)
    session.commit()

    def tx(amount, cat, when, name="x", tx_type="expense"):
        session.add(Transactions(user_id="U_F", amount=amount, item_name=name, category_id=cat,
                                 transaction_type=tx_type, transaction_date=when,
                                 source_type="text"))

    today = now.replace(hour=9)
    for back in range(28):
        tx(100, food.id, today - timedelta(days=back), name="ค่าข้าว" if back % 2 else "ข้าว")
        tx(10, coffee.id, today - timedelta(days=back), name="กาแฟ")
    tx(50, food.id, today - timedelta(days=40))  # เก่ากว่า 28 วัน: กำหนดวันแรกที่ใช้ แต่ไม่นับในอัตรา
    tx(4000, food.id, datetime(2026, 11, 2, 10), name="ค่าเช่าห้อง")  # ก้อนเดียว ไม่คูณ
    tx(600, travel.id, datetime(2026, 11, 5, 10))
    tx(9999, food.id, datetime(2026, 11, 3, 10), tx_type="income")  # รายรับไม่นับ
    for cat, amount in [(food.id, 6000), (travel.id, 500), (shop.id, 1000)]:
        session.add(UserBudget(user_id="U_F", category_id=cat, amount=amount, current_spent=0,
                               month=11, year=2026))
    session.commit()
    return now, food.id, travel.id, shop.id


@check("คาดยอดสิ้นเดือน: รวมหมวดลูกขึ้นแม่ ไม่คูณรายการก้อนใหญ่ และตัดสินสถานะงบถูก")
def _():
    from model.db import DBManagerForecast

    with _sqlite_session() as s:
        now, food_id, travel_id, shop_id = _seed_forecast_world(s)
        fc = DBManagerForecast.get_month_forecast(s, "U_F", now=now)
    cats = {c["category_id"]: c for c in fc["categories"]}
    food, travel, shop = cats[food_id], cats[travel_id], cats[shop_id]
    assert fc["days_left"] == 20 and fc["rate_days"] == 28, fc
    # เดือนนี้ 10 วัน × 110 + ค่าเช่า 4,000 = 5,100 / อัตรา 110 ต่อวัน (ไม่รวมค่าเช่า) × 20 วัน
    assert food["spent"] == 5100 and food["daily_rate"] == 110, food
    assert food["projected"] == 7300 and food["status"] == "at_risk", food
    assert travel["status"] == "over" and shop["status"] == "ok", (travel, shop)
    return "อาหาร 5,100 → คาด 7,300 (at_risk), เดินทาง over, ช้อปปิ้ง ok"


@check("ข้อความเตือนจาก cron แสดงเฉพาะหมวดเสี่ยง และไม่ส่งอะไรเลยถ้างบปลอดภัยทุกหมวด")
def _():
    from helper.utils import Utilities
    from model.db import DBManagerForecast

    with _sqlite_session() as s:
        now, *_ids = _seed_forecast_world(s)
        fc = DBManagerForecast.get_month_forecast(s, "U_F", now=now)
    text = Utilities.create_forecast_text(fc, only_risky=True)
    assert text.startswith("⚠️") and "อาหาร" in text and "เดินทาง" in text, text
    assert "ช้อปปิ้ง" not in text, "หมวดที่ปลอดภัยไม่ควรโผล่ในข้อความเตือน"
    assert "ลดลงวันละ ~65 บาท" in text, text  # (7,300 - 6,000) / 20
    safe = {**fc, "categories": [c for c in fc["categories"] if c["status"] == "ok"]}
    assert Utilities.create_forecast_text(safe, only_risky=True) is None
    full = Utilities.create_forecast_text(fc)
    assert "ช้อปปิ้ง" in full and "รวมคาดว่า" in full, full
    return "เตือน 2 หมวด, แนะนำลดวันละ 65, งบปลอดภัย → ไม่ส่ง"


@check("สถิติรายเดือนสำหรับ AI: รวมชื่อ 'ค่าข้าว'/'ข้าว' และ LLM ล่มคืน None ไม่ทำ cron พัง")
def _():
    from ai.text_nlp import generate_monthly_insight
    from model.db import DBManagerForecast

    with _sqlite_session() as s:
        _now, *_ids = _seed_forecast_world(s)
        stats = DBManagerForecast.get_month_insight_stats(s, "U_F", 11, 2026)
    top = {t["item"]: t for t in stats["top_repeated"]}
    assert top["ข้าว"]["count"] == 10, top  # 1-10 พ.ย. รวมทั้ง "ค่าข้าว" และ "ข้าว"
    assert stats["total_spent"] == 5700 and stats["largest"][0]["item"] == "ค่าเช่าห้อง", stats
    assert stats["last_month_total"] == 18 * 110 + 50, stats["last_month_total"]
    with patch("ai.text_nlp.OpenAI", side_effect=RuntimeError("down")):
        assert generate_monthly_insight("k", stats) is None
    return f"ข้าว ×10, เดือนนี้ {stats['total_spent']:,.0f} เดือนก่อน {stats['last_month_total']:,.0f}"



@check("ทุกจุดที่เรียก DBManager*/Utilities ส่ง argument ตรงกับ signature จริง")
def _():
    # กันแบบ 7b: ลบ parameter ออกจากฟังก์ชันแต่ลืมแก้ที่เรียก → พังตอนผู้ใช้กดบันทึกบน production
    import ast
    import inspect

    import model.db as mdb
    from helper.utils import Utilities

    owners = {name: getattr(mdb, name) for name in dir(mdb) if name.startswith("DBManager")}
    owners["Utilities"] = Utilities
    root = Path(__file__).resolve().parent.parent
    files = [p for d in ("routes", "helper", "model/db") for p in (root / d).glob("*.py")]
    calls, bad = 0, []
    for path in files + [root / "index.py"]:
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and isinstance(node.func.value, ast.Name)
                and node.func.value.id in owners
            ):
                continue
            where = f"{path.name}:{node.lineno} {node.func.value.id}.{node.func.attr}"
            fn = getattr(owners[node.func.value.id], node.func.attr, None)
            if fn is None:
                bad.append(f"{where} ไม่มีอยู่จริง")
                continue
            if any(isinstance(a, ast.Starred) for a in node.args) or any(
                k.arg is None for k in node.keywords
            ):
                continue
            calls += 1
            try:
                inspect.signature(fn).bind(*node.args, **{k.arg: None for k in node.keywords})
            except TypeError as exc:
                bad.append(f"{where}: {exc}")
    assert not bad, bad
    return f"ตรวจ {calls} จุด"



@check("ลบบัญชี: ทุกตารางที่มี user_id ถูกลบครบ ไม่แตะผู้ใช้อื่นและหมวดกลาง แม้บังคับ foreign key")
def _():
    import inspect
    from datetime import datetime

    from sqlalchemy import event
    from sqlalchemy.pool import StaticPool
    from sqlmodel import Session, SQLModel, create_engine, func, select

    import model.models as m
    from model.db import DBManagerUsers

    # กันลืม: เพิ่มตารางใหม่ที่มี user_id แล้วไม่ได้ใส่ใน delete_user_account = FAIL ทันที
    src = inspect.getsource(DBManagerUsers.delete_user_account)
    owned = [
        mapper.class_.__name__
        for mapper in SQLModel._sa_registry.mappers
        if {"user_id", "line_user_id"} & set(mapper.columns.keys())
        # line_user_id ของ admin = LINE ของผู้ดูแล ไม่ผูกกับตาราง Users
        and mapper.class_.__name__ != "Administrator"
    ]
    missing = [name for name in owned if name not in src]
    assert not missing, f"ตารางที่มี user_id แต่ไม่ถูกลบตอนลบบัญชี: {missing}"

    # Postgres บังคับ foreign key — เปิดใน SQLite ด้วยเพื่อตรวจลำดับการลบ
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    event.listen(engine, "connect", lambda conn, _r: conn.execute("pragma foreign_keys=ON"))
    SQLModel.metadata.create_all(engine)
    with Session(engine) as s:
        glob = m.Categories(name="อาหาร")
        s.add(glob)
        s.commit()
        for uid in ("U_A", "U_B"):
            s.add(m.Users(line_user_id=uid))
            s.commit()
            parent = m.Categories(name=f"แม่{uid}", user_id=uid)
            s.add(parent)
            s.commit()
            child = m.Categories(name=f"ลูก{uid}", user_id=uid, parent_id=parent.id)
            s.add(child)
            s.commit()
            s.add(m.CategoryMapping(alias_name=f"alias{uid}", category_id=child.id))
            att = m.Attachments(file_path="p", user_id=uid)
            s.add(att)
            s.commit()
            s.add(
                m.Transactions(
                    amount=1, item_name="x", user_id=uid, category_id=child.id, attachment_id=att.id
                )
            )
            s.add(m.TempTransactions(user_id=uid, attachment_id=att.id))
            s.add(m.UserBudget(user_id=uid, category_id=glob.id, amount=1, month=1, year=2026))
            s.add(
                m.RecurringTransaction(
                    user_id=uid, item_name="r", amount=1, category="อาหาร", day_of_month=1
                )
            )
            s.add(m.PushSubscription(user_id=uid, endpoint=f"e{uid}", p256dh="p", auth="a"))
            # งานสแกนอ้าง attachment — ถ้าลบ Attachments ก่อนจะชน foreign key
            s.add(m.ScanJob(user_id=uid, status="done", attachment_id=att.id, result={"items": []}))
            s.add(m.SystemLog(level="INFO", module="ocr_pipeline", message="m", user_id=uid))
            s.add(
                m.LoginHandoff(
                    id=f"h{uid}", claim_hash="c", code="1234", user_id=uid,
                    expires_at=datetime(2099, 1, 1),
                )
            )
            s.commit()
            DBManagerUsers.create_web_session(s, uid)

        counts = DBManagerUsers.delete_user_account(s, "U_A")
        assert counts is not None, "ลบไม่สำเร็จ (ดู log account_delete)"
        assert DBManagerUsers.delete_user_account(s, "U_A") is None, "ลบซ้ำต้องได้ None"

        def left(model, uid):
            key = model.line_user_id if model is m.Users else model.user_id
            return s.exec(select(func.count()).select_from(model).where(key == uid)).one()

        models = [getattr(m, name) for name in owned]
        gone = {x.__name__: left(x, "U_A") for x in models}
        kept = {x.__name__: left(x, "U_B") for x in models}
        assert all(n == 0 for n in gone.values()), gone
        assert all(n >= 1 for n in kept.values()), kept
        assert s.get(m.Categories, glob.id), "หมวดกลางหาย"
    return f"ลบครบ {len(owned)} ตาราง, U_B ยังอยู่ครบ, หมวดกลางไม่หาย"


def main() -> int:
    passed = sum(1 for _n, ok, _d in RESULTS if ok)
    width = max(len(name) for name, _ok, _d in RESULTS)

    print()
    for name, ok, detail in RESULTS:
        mark = "PASS" if ok else "FAIL"
        print(f"  [{mark}] {name.ljust(width)}  {detail}")

    print(f"\n  ผ่าน {passed}/{len(RESULTS)} หัวข้อ")
    return 0 if passed == len(RESULTS) else 1


if __name__ == "__main__":
    raise SystemExit(main())
