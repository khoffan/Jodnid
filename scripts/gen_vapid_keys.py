"""สร้างคู่กุญแจ VAPID สำหรับ Web Push แล้วพิมพ์บรรทัดที่ต้องเอาไปใส่ .env (ฝั่ง backend เท่านั้น)

    python scripts/gen_vapid_keys.py

สร้างครั้งเดียวแล้วอย่าเปลี่ยน — เปลี่ยนเมื่อไหร่ subscription เดิมทุกเครื่องใช้ไม่ได้
"""

import base64

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


if __name__ == "__main__":
    key = ec.generate_private_key(ec.SECP256R1())
    public = key.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    print(f"VAPID_PUBLIC_KEY={b64url(public)}")
    print(f"VAPID_PRIVATE_KEY={b64url(key.private_numbers().private_value.to_bytes(32, 'big'))}")
