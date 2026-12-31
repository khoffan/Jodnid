import os
import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from sqlmodel import JSON, Column, Field, Index, Relationship, Session, SQLModel, create_engine

from model.permissionEnum import PermissionEnum

load_dotenv()


# --- 1. ตาราง Users ---
class Users(SQLModel, table=True):
    line_user_id: str = Field(primary_key=True, index=True)
    display_name: Optional[str] = None
    email: Optional[str] = None
    picture_url: Optional[str] = None
    use_bypass_mode: bool = Field(default=False)
    is_onboarded: bool = Field(default=False)
    created_at: datetime = Field(default_factory=datetime.utcnow)

    # Relationships
    transactions: List["Transactions"] = Relationship(back_populates="user")
    temp_transactions: List["TempTransactions"] = Relationship(back_populates="user")
    attachments: List["Attachments"] = Relationship(back_populates="user")


# --- session ของเว็บ (cookie HttpOnly) เก็บแค่ hash ของ token ไม่เก็บตัวจริง ---
class WebSession(SQLModel, table=True):
    token_hash: str = Field(primary_key=True)
    user_id: str = Field(foreign_key="users.line_user_id", index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    expires_at: datetime


# --- ส่งต่อ login เข้า PWA บน iOS: LINE เด้งกลับมาที่ Safari ซึ่งไม่แชร์ cookie กับแอปบนหน้าจอโฮม ---
# PWA เริ่มคำขอ (ถือ claim token) → Safari login + ยืนยันรหัส (ผูก user_id) → PWA แลก claim token เป็น session
class LoginHandoff(SQLModel, table=True):
    id: str = Field(primary_key=True)
    claim_hash: str
    code: str
    user_id: Optional[str] = Field(default=None, foreign_key="users.line_user_id")
    expires_at: datetime


# --- Web Push: 1 แถวต่อ 1 เบราว์เซอร์/เครื่อง (endpoint ไม่ซ้ำ) ---
class PushSubscription(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    user_id: str = Field(foreign_key="users.line_user_id", index=True)
    endpoint: str = Field(unique=True)
    p256dh: str
    auth: str
    created_at: datetime = Field(default_factory=datetime.utcnow)


# --- ประวัติแจ้งเตือน: เก็บทุกครั้งที่ notify_user ถูกเรียก (ผู้ใช้ที่ไม่ได้เปิด push ก็เห็นในแอป) ---
class Notification(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: str = Field(foreign_key="users.line_user_id", index=True)
    title: str
    body: str
    url: str
    read_at: Optional[datetime] = Field(default=None)
    created_at: datetime = Field(default_factory=datetime.now)


# --- รายการประจำ (ค่าเช่า ค่ามือถือ) cron จดให้เดือนละครั้งในวันที่กำหนด ---
class RecurringTransaction(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    user_id: str = Field(foreign_key="users.line_user_id", index=True)
    item_name: str
    amount: float
    category: str  # ชื่อหมวด — ส่งเข้า save_transaction เหมือนหน้าจดรายการ
    transaction_type: str = Field(default="expense")
    day_of_month: int  # 1–28 ทุกเดือนมีวันนี้
    last_run: Optional[str] = None  # "YYYY-MM" เดือนล่าสุดที่จดแล้ว กันจดซ้ำ
    created_at: datetime = Field(default_factory=datetime.utcnow)


# --- 2. ตาราง Attachments (เก็บข้อมูลไฟล์แยกต่างหาก) ---
class Attachments(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    file_path: str  # เก็บ path เช่น uploads/user_id/date/msg_id.jpg
    file_type: str = Field(default="image/jpeg")  # image/png, image/jpeg
    created_at: datetime = Field(default_factory=datetime.utcnow)

    # Foreign Key
    user_id: str = Field(foreign_key="users.line_user_id")

    # Relationships
    user: Users = Relationship(back_populates="attachments")
    # เชื่อมกลับไปหา Transaction (ถ้ามี)
    transaction: Optional["Transactions"] = Relationship(back_populates="attachment")
    temp_transaction: Optional["TempTransactions"] = Relationship(back_populates="attachment")


# --- สแกนสลิปแบบงานเบื้องหลัง: ส่งรูปแล้วปิดแอปได้ อ่านเสร็จแล้วแจ้งเตือน กลับมาตรวจทีหลัง ---
# ยังไม่ใช่รายการ (ไม่ตัดงบ) จนกว่าผู้ใช้ตรวจแล้วกดบันทึก — ลบทิ้งหลังบันทึก / ผู้ใช้กดทิ้ง / เก่าเกิน 7 วัน
class ScanJob(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    user_id: str = Field(foreign_key="users.line_user_id", index=True)
    status: str = Field(default="processing")  # processing | done | failed
    attachment_id: Optional[str] = Field(default=None, foreign_key="attachments.id")
    # ผลแบบเดียวกับที่ POST /web/transaction/scan คืน (items, discounts, grand_total, possible_duplicate ...)
    result: Optional[Dict[str, Any]] = Field(default=None, sa_column=Column(JSON))
    error: Optional[str] = Field(default=None)  # ข้อความไทยที่แสดงให้ผู้ใช้
    created_at: datetime = Field(default_factory=datetime.now)
    finished_at: Optional[datetime] = Field(default=None)


# --- 3. ตาราง Categories ---
class Categories(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(max_length=100)
    icon: Optional[str] = None
    color_code: Optional[str] = None
    user_id: Optional[str] = Field(default=None, foreign_key="users.line_user_id")
    parent_id: Optional[int] = Field(default=None, foreign_key="categories.id")
    # ลำดับในกลุ่มพี่น้องเดียวกัน (parent_id เดียวกัน) น้อยขึ้นก่อน — admin จัดได้ที่หน้า Categories
    sort_order: int = Field(default=0)
    parent: Optional["Categories"] = Relationship(
        back_populates="children", sa_relationship_kwargs={"remote_side": "Categories.id"}
    )
    children: List["Categories"] = Relationship(back_populates="parent")
    transactions: List["Transactions"] = Relationship(back_populates="category")
    budgets: List["UserBudget"] = Relationship(back_populates="category")


# --- 4. ตาราง Transactions (กดยืนยันแล้ว) ---
class Transactions(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    amount: float
    item_name: str
    receiver_name: Optional[str] = None
    transaction_type: str = Field(default="expense")
    transaction_date: datetime = Field(default_factory=datetime.utcnow)

    source_type: str = Field(default="text")
    is_confirmed: bool = Field(default=False, index=True)
    undo_token: Optional[str] = Field(default_factory=lambda: str(uuid.uuid4()), index=True)

    # Foreign Keys
    user_id: str = Field(foreign_key="users.line_user_id")
    category_id: Optional[int] = Field(default=None, foreign_key="categories.id")
    attachment_id: Optional[str] = Field(
        default=None, foreign_key="attachments.id"
    )  # เชื่อมไปตารางรูป

    # Relationships
    user: Users = Relationship(back_populates="transactions")
    category: Optional[Categories] = Relationship(back_populates="transactions")
    attachment: Optional[Attachments] = Relationship(back_populates="transaction")

    # เวลาที่ Webhook จาก LINE สั่งลบหรือเช็คสถานะผ่านคู่หู user_id + undo_token จะได้ทำงานทันทีในระดับมิลลิวินาที
    __table_args__ = (Index("idx_user_undo_transaction", "user_id", "undo_token"),)


# --- 5. ตาราง TempTransactions (รอ Confirm) ---
class TempTransactions(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    user_id: str = Field(foreign_key="users.line_user_id")

    # เก็บข้อมูลจาก AI
    raw_data: List[Dict[str, Any]] = Field(default=[], sa_column=Column(JSON))

    # เพิ่ม Field ใหม่เหมือนตารางจริง
    source_type: str = Field(default="text")
    attachment_id: Optional[str] = Field(default=None, foreign_key="attachments.id")

    expires_at: datetime = Field(default_factory=lambda: datetime.utcnow() + timedelta(hours=24))

    # Relationships
    user: Users = Relationship(back_populates="temp_transactions")
    attachment: Optional[Attachments] = Relationship(back_populates="temp_transaction")


class UserBudget(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: str = Field(index=True)

    # เชื่อมโยงกับ Category (ใช้เฉพาะ Parent Category)
    category_id: int = Field(foreign_key="categories.id")

    amount: float  # งบประมาณที่ตั้งไว้ (Limit)
    current_spent: float = Field(default=0.0)  # ยอดที่ใช้ไปแล้วในเดือนนั้น

    month: int
    year: int

    # Relationship เพื่อให้ดึงชื่อ Category มาโชว์ในแอปได้ง่ายๆ
    category: Optional["Categories"] = Relationship(back_populates="budgets")


class CategoryMapping(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    alias_name: str = Field(index=True, unique=True)  # คำที่ AI ส่งมา เช่น "อาหารและเครื่องดื่ม"
    category_id: int = Field(foreign_key="categories.id")  # ชี้ไปยังหมวดหมู่จริงใน DB

    # ความสัมพันธ์
    category: Optional["Categories"] = Relationship()


class SystemConfiguration(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(index=True, unique=True)
    key: str = Field(index=True, unique=True)
    value: str
    value_type: str
    description: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class SystemLog(SQLModel, table=True):
    # ข้อมูลพื้นฐาน
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    timestamp: datetime = Field(default_factory=datetime.now, index=True)
    level: str = Field(index=True)  # INFO, WARNING, ERROR, CRITICAL

    # ระบุจุดที่เกิด
    module: str = Field(index=True)  # เช่น 'OCR_PROCESSOR', 'LINE_BOT_WEBHOOK'
    message: str  # ข้อความอธิบายสั้นๆ

    # ข้อมูลเชิงลึกสำหรับ Debug
    user_id: Optional[str] = Field(default=None, index=True)
    payload: Optional[Dict[str, Any]] = Field(
        default=None, sa_column=Column(JSON)
    )  # เก็บ JSON Data ต้นทาง
    stack_trace: Optional[str] = Field(default=None)  # เก็บ Traceback ยาวๆ เมื่อพัง

    # บริบทอื่นๆ
    environment: str = Field(default="production")  # dev / prod
    created_at: datetime = Field(default_factory=datetime.utcnow)


class Role(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(index=True, unique=True)  # เช่น 'admin', 'viewer'
    description: Optional[str] = Field(default=None)
    permissions: List[PermissionEnum] = Field(
        default=[], sa_column=Column(JSON)
    )  # เช่น ['config_read', 'config_write']

    administrators: List["Administrator"] = Relationship(back_populates="role_data")


class Administrator(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    line_user_id: Optional[str] = Field(default=None, index=True, unique=True)
    email: Optional[str] = Field(default=None, index=True, unique=True)
    name: Optional[str] = Field(default=None)
    profile: Optional[str] = Field(default=None)
    is_active: bool = Field(default=True)
    role_id: Optional[int] = Field(default=None, foreign_key="role.id")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    role_data: Optional[Role] = Relationship(back_populates="administrators")

    @property
    def role(self) -> Optional[str]:
        """ชื่อ role จากตาราง Role — ที่ require_role / audit_log อ่าน
        (ต้องโหลด role_data มาก่อนปิด session ดู get_current_user)"""
        return self.role_data.name if self.role_data else None


# --- session ของ admin console (cookie jodnid_admin_session) แยกจาก WebSession ของผู้ใช้ เก็บแค่ hash ---
class AdminSession(SQLModel, table=True):
    token_hash: str = Field(primary_key=True)
    admin_id: str = Field(foreign_key="administrator.id", index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    expires_at: datetime


# --- Database Connection ---
raw_url_db = os.getenv("DATABASE_URL")
engine = create_engine(
    raw_url_db,
    pool_size=10,  # 🟢 ท่อหลัก: เปิดสแตนด์บายรอไว้สูงสุด 10 คอนเนคชัน
    max_overflow=20,  # 🟡 ท่อสำรอง: ขยายเพิ่มได้อีกไม่เกิน 20 คอนเนคชันกรณีคนถล่มใช้งาน
    pool_timeout=30,  # ⏱️ ถ้ารอนานเกิน 30 วินาทีแล้วไม่มีท่อว่างให้หลุด Timeout
    pool_recycle=1800,  # ♻️ รีไซเคิลท่อทุกๆ 30 นาที ป้องกันท่อเน่า
    pool_pre_ping=True,  # 🏓 เช็คท่อก่อนใช้ทุกครั้ง ถ้าท่อหลุดจะเชื่อมต่อใหม่ให้อัตโนมัติ
)


def create_db_and_tables():
    print("Tables detected:", SQLModel.metadata.tables.keys())
    SQLModel.metadata.create_all(engine)
    print("Database structure updated with Attachments table.")


# --- Session Generator (สำหรับ FastAPI Dependency) ---
def get_session():
    """สร้าง Database Session และปิดให้อัตโนมัติเมื่อทำงานเสร็จ"""
    with Session(engine) as session:
        yield session
