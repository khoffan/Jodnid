"""
เพิ่ม / แก้ไข / ปิดใช้งาน ผู้ดูแลระบบ (Administrator)

เป็น **ทางเดียว** ที่สร้าง admin ได้ — ไม่มี endpoint ไหนสร้างแถว `Administrator`
(LINE Login ยืนยันแค่ว่าเป็นใคร สิทธิ์มาจากรายชื่อในตารางนี้เท่านั้น)

ระบุ admin ด้วย LINE user id ของ channel admin
(LINE Developers Console → channel ของ admin → Basic settings → "Your user ID")
role ผูกจากตาราง `Role` (สร้างแถว admin / viewer ให้ถ้ายังไม่มี)

    python scripts/seed_admin.py --line-user-id Uxxxxxxxx --name "ชื่อ"
    python scripts/seed_admin.py --line-user-id Uxxxxxxxx --role viewer
    python scripts/seed_admin.py --line-user-id Uxxxxxxxx --deactivate
    python scripts/seed_admin.py --list

admin เดิมที่ยังไม่ผูก LINE: ใส่ --email ของแถวนั้นคู่กับ --line-user-id
--email / --name เป็นแค่ป้ายชื่อใน audit log (อีเมลได้จาก LINE ตอน login ถ้ายังว่าง)
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy.orm import selectinload  # noqa: E402
from sqlmodel import Session, select  # noqa: E402

from middleware.auth import KNOWN_ROLES, ROLE_ADMIN, ROLE_VIEWER  # noqa: E402
from model.models import Administrator, Role, engine  # noqa: E402
from model.permissionEnum import PermissionEnum  # noqa: E402

# ค่าเริ่มต้นตอนตาราง Role ยังว่าง — viewer ได้เฉพาะสิทธิ์ดู/อ่าน
DEFAULT_ROLES = {
    ROLE_ADMIN: ("แก้ไขได้ทุกอย่าง", list(PermissionEnum)),
    ROLE_VIEWER: (
        "เข้าดูได้อย่างเดียว",
        [p for p in PermissionEnum if p.value.endswith(("_view", "_read"))],
    ),
}


def get_or_create_role(session: Session, name: str) -> Role:
    role = session.exec(select(Role).where(Role.name == name)).first()
    if role:
        return role

    description, permissions = DEFAULT_ROLES[name]
    role = Role(name=name, description=description, permissions=[p.value for p in permissions])
    session.add(role)
    session.commit()
    session.refresh(role)
    print(f"สร้าง role '{name}' ในตาราง Role แล้ว (id={role.id})")
    return role


def list_admins(session: Session) -> None:
    admins = session.exec(
        select(Administrator)
        .options(selectinload(Administrator.role_data))
        .order_by(Administrator.created_at)
    ).all()
    if not admins:
        print("ยังไม่มีผู้ดูแลระบบในตาราง Administrator")
        return

    print(f"ผู้ดูแลระบบทั้งหมด {len(admins)} คน\n")
    print(f"  {'สถานะ':<8} {'role':<8} {'email':<32} line_user_id")
    for admin in admins:
        status = "ใช้งาน" if admin.is_active else "ปิดอยู่"
        print(
            f"  {status:<8} {admin.role or '-':<8} {admin.email or '-':<32} "
            f"{admin.line_user_id or '-'}"
        )


def upsert_line_admin(session: Session, args: argparse.Namespace) -> int:
    admin = session.exec(
        select(Administrator).where(Administrator.line_user_id == args.line_user_id)
    ).first()
    if not admin and args.email:
        # ผูก LINE เข้ากับแถว admin เดิมที่ยังไม่มี line_user_id
        admin = session.exec(select(Administrator).where(Administrator.email == args.email)).first()
        if admin and admin.line_user_id and admin.line_user_id != args.line_user_id:
            print(f"แถวนี้ผูกกับ LINE อื่นอยู่แล้ว ({admin.line_user_id}) — ไม่เปลี่ยนให้")
            return 1

    if args.deactivate or args.activate:
        if not admin:
            print(f"ไม่พบผู้ดูแลระบบ line_user_id: {args.line_user_id}")
            return 1
        admin.is_active = bool(args.activate)
        session.add(admin)
        session.commit()
        print(f"{'เปิด' if admin.is_active else 'ปิด'}การใช้งาน {args.line_user_id} แล้ว")
        return 0

    created = admin is None
    if created:
        admin = Administrator(line_user_id=args.line_user_id)
    admin.line_user_id = args.line_user_id
    if args.email:
        admin.email = args.email
    if args.name:
        admin.name = args.name
    if args.role or admin.role_id is None:
        admin.role_id = get_or_create_role(session, args.role or ROLE_ADMIN).id
    session.add(admin)
    session.commit()
    session.refresh(admin)
    label = admin.email or admin.name or admin.line_user_id
    print(f"{'สร้าง' if created else 'อัปเดต'}ผู้ดูแลระบบแล้ว: {label} (role={admin.role})")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="จัดการผู้ดูแลระบบของ JodNid")
    parser.add_argument("--line-user-id", help="LINE user id ของ admin (จาก channel ของ admin)")
    parser.add_argument("--email", help="อีเมล (ป้ายชื่อใน audit log / ใช้หาแถว admin เดิม)")
    parser.add_argument("--name", help="ชื่อที่แสดง")
    parser.add_argument(
        "--role",
        choices=KNOWN_ROLES,
        help="admin = แก้ไขได้ทุกอย่าง, viewer = เข้าดูได้อย่างเดียว (ค่าเริ่มต้น admin)",
    )
    parser.add_argument("--list", action="store_true", help="แสดงผู้ดูแลระบบทั้งหมด")
    parser.add_argument("--deactivate", action="store_true", help="ปิดการใช้งานผู้ดูแลระบบคนนี้")
    parser.add_argument("--activate", action="store_true", help="เปิดการใช้งานผู้ดูแลระบบคนนี้")
    args = parser.parse_args()

    if args.deactivate and args.activate:
        print("เลือก --activate กับ --deactivate พร้อมกันไม่ได้")
        return 1

    with Session(engine) as session:
        if args.list:
            list_admins(session)
            return 0

        if not args.line_user_id:
            parser.print_help()
            return 1

        return upsert_line_admin(session, args)


if __name__ == "__main__":
    raise SystemExit(main())
