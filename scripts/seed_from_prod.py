"""
ดึงข้อมูลของผู้ใช้คนเดียวจาก production มาเป็นไฟล์ seed แล้วโหลดเข้า DB ในเครื่อง

ข้อมูลที่ดึง: แถว Users ของคนนั้น + Categories ส่วนกลางและของเขา + Attachments, Transactions,
TempTransactions, UserBudget ของเขา (รูปจริงไม่ได้ดึง — Attachments เก็บแค่ path/URL)

1) export — ต่อ production แบบ READ ONLY (เขียนอะไรไม่ได้) แล้วเขียนไฟล์ JSON

    python scripts/seed_from_prod.py export --source-url "<postgres url ของ production>" --name khoofan

   เทียบ display_name แบบไม่สนตัวพิมพ์เล็ก/ใหญ่ ถ้าเจอหลายคนหรือไม่เจอ จะแสดงรายชื่อให้เลือก
   แล้วรันใหม่ด้วย --line-user-id แทน
   ไฟล์ออกที่ seed_data/<ชื่อ>.json (อยู่ใน .gitignore — เป็นข้อมูลการเงินจริง ห้าม commit)

2) load — เขียนลง DB ตาม DATABASE_URL ใน .env (DB ที่ใช้ dev)
   SQLite ที่ยังไม่มีตารางจะถูกสร้างตารางให้เอง, Postgres ต้อง `alembic upgrade head` ก่อน

    python scripts/seed_from_prod.py load --file seed_data/khoofan.json

   ใช้ id เดิมทุกแถวและ merge ตาม primary key → รันซ้ำได้ แต่แถวในเครื่องที่ id ชนกันจะถูกทับ
   ปฏิเสธถ้า DATABASE_URL ชี้ไป DB เดียวกับที่ export มา (กันเขียนทับ production)
"""

import argparse
import hashlib
import json
import os
import sys
import tempfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

# อ่าน .env ที่ root ของโปรเจกต์ (ไม่ขึ้นกับว่ารันจากโฟลเดอร์ไหน)
load_dotenv(ROOT / ".env")

# import model.models สร้าง engine จาก DATABASE_URL ทันที (os.getenv) — export ไม่ได้ใช้ DB ในเครื่องเลย
# จึงไม่บังคับให้มี: ใส่ SQLite ชั่วคราวไว้ให้ import ผ่าน (ไม่มีการต่อจริง ไฟล์ไม่ถูกสร้าง)
if sys.argv[1:2] == ["export"] and not os.environ.get("DATABASE_URL"):
    os.environ["DATABASE_URL"] = "sqlite:///" + str(Path(tempfile.gettempdir()) / "jodnid_unused.db")
if sys.argv[1:2] == ["load"] and not os.environ.get("DATABASE_URL"):
    sys.exit("ไม่พบ DATABASE_URL ใน .env — ตั้งให้ชี้ไป DB ที่ใช้ dev (ไม่ใช่ production) ก่อน load")

from sqlalchemy import DateTime, func, inspect, or_, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402
from sqlmodel import Session, SQLModel, create_engine, select  # noqa: E402

from model.models import (  # noqa: E402
    Attachments,
    Categories,
    TempTransactions,
    Transactions,
    UserBudget,
    Users,
    engine,
)

OUT_DIR = ROOT / "seed_data"
# ลำดับนี้คือลำดับ insert ตอน load — ตารางที่ถูกอ้างถึง (FK) ต้องมาก่อน
TABLES = [Users, Categories, Attachments, Transactions, TempTransactions, UserBudget]


def db_fingerprint(url: str) -> str:
    """host/port/ชื่อ DB เท่านั้น — ไม่เก็บรหัสผ่านลงไฟล์"""
    u = make_url(url)
    return hashlib.sha256(f"{u.host}:{u.port}/{u.database}".encode()).hexdigest()


def find_user(session: Session, name: str | None, line_user_id: str | None) -> Users:
    if line_user_id:
        user = session.get(Users, line_user_id)
        if user:
            return user
        sys.exit(f"ไม่พบ line_user_id {line_user_id}")
    matches = session.exec(
        select(Users).where(func.lower(Users.display_name) == name.lower())
    ).all()
    if len(matches) == 1:
        return matches[0]
    candidates = session.exec(
        select(Users).where(Users.display_name.ilike(f"%{name}%"))
    ).all()
    print(f"เจอ display_name = '{name}' {len(matches)} คน ใกล้เคียง:")
    for u in candidates:
        print(f"  {u.line_user_id}  {u.display_name}")
    sys.exit("รันใหม่ด้วย --line-user-id <id ด้านบน>")


def export(args: argparse.Namespace) -> None:
    source = create_engine(args.source_url)
    with Session(source) as session:
        if source.dialect.name == "postgresql":
            # ต้องเป็นคำสั่งแรกของ transaction — หลังจากนี้ INSERT/UPDATE/DELETE จะ error ทันที
            session.connection().execute(text("SET TRANSACTION READ ONLY"))
        user = find_user(session, args.name, args.line_user_id)
        uid = user.line_user_id
        rows = {
            "Users": [user],
            # ส่วนกลาง (user_id NULL) + ของเขา, แม่ก่อนลูก เพราะ parent_id เป็น FK
            "Categories": sorted(
                session.exec(
                    select(Categories).where(
                        or_(Categories.user_id.is_(None), Categories.user_id == uid)
                    )
                ).all(),
                key=lambda c: (c.parent_id is not None, c.id),
            ),
            "Attachments": session.exec(select(Attachments).where(Attachments.user_id == uid)).all(),
            "Transactions": session.exec(
                select(Transactions).where(Transactions.user_id == uid)
            ).all(),
            "TempTransactions": session.exec(
                select(TempTransactions).where(TempTransactions.user_id == uid)
            ).all(),
            "UserBudget": session.exec(select(UserBudget).where(UserBudget.user_id == uid)).all(),
        }
        data = {
            "source_fingerprint": db_fingerprint(args.source_url),
            "exported_at": datetime.now().isoformat(),
            "line_user_id": uid,
            "tables": {name: [r.model_dump() for r in items] for name, items in rows.items()},
        }

    out = Path(args.out) if args.out else OUT_DIR / f"{user.display_name or uid}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print(f"export {user.display_name} → {out}")
    for name, items in rows.items():
        print(f"  {name}: {len(items)}")


def load(args: argparse.Namespace) -> None:
    data = json.loads(Path(args.file).read_text(encoding="utf-8"))
    target_url = engine.url.render_as_string(hide_password=False)
    if db_fingerprint(target_url) == data["source_fingerprint"]:
        sys.exit("DATABASE_URL ชี้ไป DB เดียวกับที่ export มา (production) — ไม่โหลด")
    print(f"โหลดเข้า {engine.url.host}/{engine.url.database}")

    if engine.dialect.name == "sqlite":
        # SQLite ที่ใช้ dev มักเป็นไฟล์ใหม่ยังไม่มีตาราง — สร้างเฉพาะที่ขาด (ที่มีอยู่แล้วไม่แตะ)
        SQLModel.metadata.create_all(engine)
    elif not inspect(engine).has_table("users"):
        # Postgres ต้องสร้างตารางผ่าน Alembic ไม่งั้น alembic upgrade ครั้งต่อไปจะชนตารางที่มีอยู่
        sys.exit("DB ปลายทางยังไม่มีตาราง — รัน `alembic upgrade head` ก่อน แล้วค่อย load")

    with Session(engine) as session:
        for model in TABLES:
            items = data["tables"][model.__name__]
            date_cols = [c.name for c in model.__table__.columns if isinstance(c.type, DateTime)]
            for row in items:
                for col in date_cols:
                    if row.get(col):
                        row[col] = datetime.fromisoformat(row[col])
                session.merge(model(**row))
            # flush ทีละตาราง ให้แถวที่ FK อ้างถึงลง DB ก่อนตารางถัดไป
            session.flush()
            print(f"  {model.__name__}: {len(items)}")
        if engine.dialect.name == "postgresql":
            # insert แบบระบุ id เอง → sequence ไม่ขยับ, ถ้าไม่ตั้งใหม่ INSERT ครั้งต่อไปจะชน id
            for table in ("categories", "userbudget"):
                session.connection().execute(
                    text(
                        f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), "
                        f"COALESCE((SELECT MAX(id) FROM {table}), 1))"
                    )
                )
        session.commit()
    print("เสร็จ")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)

    p_export = sub.add_parser("export", help="production → ไฟล์ JSON (read only)")
    p_export.add_argument("--source-url", required=True, help="DB URL ของ production")
    who = p_export.add_mutually_exclusive_group(required=True)
    who.add_argument("--name", help="display_name ของผู้ใช้ เช่น khoofan")
    who.add_argument("--line-user-id")
    p_export.add_argument("--out", help="ค่าเริ่มต้น seed_data/<display_name>.json")

    p_load = sub.add_parser("load", help="ไฟล์ JSON → DB ตาม DATABASE_URL")
    p_load.add_argument("--file", required=True)

    args = parser.parse_args()
    export(args) if args.command == "export" else load(args)


if __name__ == "__main__":
    main()
