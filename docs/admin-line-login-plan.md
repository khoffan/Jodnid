# แผนย้าย admin console จาก Firebase Auth → LINE Login + session ของเราเอง

ร่างเมื่อ 2026-12-16 — ตัดสินใจครบแล้ว ยังไม่ได้เริ่มทำ

## เป้าหมาย

- admin เข้าสู่ระบบด้วย LINE แล้ว backend ตัดสินสิทธิ์จาก**รายชื่อในตาราง `Administrator` เท่านั้น**
  (LINE ยืนยันแค่ว่าเป็นใคร ใครมี LINE ก็ login ผ่านหน้า LINE ได้ — คนที่ไม่อยู่ในรายชื่อต้องไม่ได้ session)
- ลบ Firebase ออกทั้งหมด: `firebase-admin` (backend), `firebase` (admin), `FIREBASE_ACCOUNT_KEY`,
  ตัวแปร `VITE_FIREBASE_*` และ Firebase project
- ใช้กลไกเดียวกับ dashboard (LINE Login → cookie session ใน DB) — ทั้งโปรเจกต์เหลือระบบ login แบบเดียว

## สิ่งที่ไม่เปลี่ยน

- `require_role(ROLE_ADMIN)`, `audit_log`, ตาราง `Role` และกฎ "route ของ admin ต้องมี dependency ตรวจสิทธิ์ทุกตัว"
- การเพิ่ม admin ทำผ่าน `scripts/seed_admin.py` เท่านั้น — ไม่มี endpoint ไหนสร้างแถว `Administrator`
- response interceptor ของ admin ที่พาออกจากระบบเมื่อได้ 401 / 403 "ถูกปิดใช้งาน"

## การออกแบบ

### ชั้นป้องกัน

1. **LINE channel แยกของ admin (แนะนำ)** อยู่ใต้ provider เดียวกับ channel ของ dashboard
   (LINE user id ข้าม provider ไม่เหมือนกัน) ตั้งสถานะ **Developing** → login ได้เฉพาะคนที่เป็น
   Admin/Tester ของ channel — คนนอกโดน LINE ปฏิเสธก่อนถึง backend (ต้องลองกับ channel จริงก่อนพึ่ง)
2. **รายชื่อใน `Administrator`** — `line_user_id` ต้องตรง และ `is_active = true` ไม่งั้นตอบ 401/403
   **ไม่สร้าง session** และ log `admin_auth` (เห็นความพยายามเข้า)
3. **session ของ admin แยกจากของผู้ใช้** — คนละตาราง คนละ cookie; session ของ dashboard ใช้เรียก
   `/api/administrator/*` ไม่ได้ และกลับกัน
4. **ปิดสิทธิ์มีผลทันที** — ตรวจ `is_active` ทุก request (เหมือนตอนนี้)

### Backend

| ส่วน | รายละเอียด |
|---|---|
| `Settings` | เพิ่ม `ADMIN_LINE_CHANNEL_ID`, `ADMIN_LINE_CHANNEL_SECRET`, `ADMIN_LINE_REDIRECT_URI` (+ `.env.example`) |
| `middleware/line_auth.py` | `exchange_code_for_tokens` รับ channel id/secret/redirect เป็น argument (ใช้ร่วม dashboard/admin) และดัก timeout/เน็ตหลุด → 502 ข้อความไทย |
| `Administrator` | เพิ่ม `line_user_id` (unique, nullable ช่วงย้าย), `email` เป็น nullable (LINE ไม่ให้อีเมล — scope `profile openid`) |
| ตารางใหม่ `AdminSession` | `token_hash` (PK, เก็บ hash ไม่เก็บ token จริง), `admin_id` FK, `created_at`, `expires_at` — แบบเดียวกับ `WebSession` |
| cookie | `jodnid_admin_session`, HttpOnly, Secure (prod), SameSite=Lax, `path=/api/administrator`, อายุ 7 วัน |
| `POST /api/administrator/auth/line` | `{code}` → แลก token กับ channel ของ admin → verify → หา `Administrator` จาก `sub` → ตรวจ `is_active` → ออก cookie + อัปเดตชื่อ/รูปจาก LINE; ไม่ผ่าน = 401/403 + log, ไม่ออก cookie |
| `GET /api/administrator/me` | แทน `POST /sync` — คืนแถว admin ปัจจุบัน (ใช้ตอนเปิดแอป) |
| `POST /api/administrator/logout` | ลบ session ใน DB + ลบ cookie (ไม่ต้องผ่านการตรวจสิทธิ์ — session หมดอายุแล้วก็ต้อง logout ได้) |
| `get_current_user` (admin) | อ่าน cookie → `AdminSession` ที่ยังไม่หมดอายุ → `Administrator` (+ `role_data`) → ตรวจ `is_active` |
| กัน CSRF | SameSite=Lax + route เขียนข้อมูล (POST/PATCH/DELETE) ตรวจ header `Origin` ต้องเป็นโดเมนของ admin |
| `audit_log` | actor = `email or name or line_user_id` (email อาจว่าง) |
| Alembic | revision เดียว: คอลัมน์ `line_user_id`, `email` nullable, ตาราง `adminsession` |

### Admin console (web/admin-jodnid)

| ส่วน | รายละเอียด |
|---|---|
| `vercel.json` | เพิ่ม rewrite `/api/(.*)` → backend บน Render **ไว้ก่อน** SPA rewrite (เหมือน dashboard) ให้ cookie เป็น first-party; ตั้ง `VITE_API_BASE_URL` เป็นค่าว่างบน production |
| `common/lib/api.js` | `withCredentials: true`, ลบ interceptor ที่แนบ Firebase token, คง interceptor พาออกจากระบบ |
| หน้า login | ปุ่ม "เข้าสู่ระบบด้วย LINE" + `state` สุ่ม (กัน CSRF ของ OAuth) → หน้า `/login/callback` แลก code |
| `auth.store.js` | เปิดแอป = `GET /me`; ไม่มี `onAuthStateChanged` / `verifyAdmin` แบบ Firebase แล้ว |
| `ProfilePage` | แสดงอย่างเดียว: ชื่อ/รูปจาก LINE + role — ลบส่วนเปลี่ยนรหัสผ่านและช่องเบอร์โทร |
| ลบ | `firebase` dependency, `common/firebase/firebase_config.js`, `config.firebase`, `VITE_FIREBASE_*` |

### scripts/seed_admin.py

- `--line-user-id <id>` แทน `--email` / Firebase (หา id ได้ที่ LINE Developers Console → channel → Basic settings → "Your user ID")
- คง `--role`, `--deactivate`, `--list`; ลบ `--reset-password` และการ import Firebase
- `--email` / `--name` เป็นแค่ป้ายชื่อใน audit log (ไม่บังคับ)

### verify_pipeline.py — หัวข้อที่ต้องมี

- LINE user ที่ไม่อยู่ใน `Administrator` → 401 และ**ไม่มี** `Set-Cookie`
- admin ที่ `is_active = false` → 403 และไม่มี session
- cookie ของ dashboard ใช้กับ `/api/administrator/*` ไม่ได้ / cookie ของ admin ใช้กับ route ผู้ใช้ไม่ได้
- session หมดอายุ / ลบแล้ว / ปลอม → 401; DB ไม่เก็บ token จริง
- route เขียนข้อมูลที่ `Origin` ไม่ตรง → 403
- หัวข้อเดิม (ทุก route ของ admin มี dependency, write route ใช้ `require_role` + `audit_log`) ยังผ่าน

## ขั้นตอนย้าย (ไม่มีช่วงที่ admin เข้าไม่ได้)

1. **Backend รองรับทั้งสองแบบ** — เพิ่มทุกอย่างข้างบน แต่ `get_current_user` ยังรับ Firebase bearer
   token ด้วย → deploy → `alembic upgrade head` → `seed_admin.py --line-user-id <ของคุณ>` ผูกกับแถว
   admin เดิม
2. **สลับ admin console ไป LINE** — deploy หน้า login ใหม่ + rewrite `/api` → ทดสอบ login / ปิดสิทธิ์ /
   viewer / logout บน production ถ้าพัง ย้อนเฉพาะหน้าเว็บได้ เพราะ backend ยังรับ Firebase อยู่
3. **เก็บกวาด** — ลบทางของ Firebase ใน `get_current_user`, ลบ `firebase-admin`, `FIREBASE_ACCOUNT_KEY`
   (Settings, `.env.example`, Render), `VITE_FIREBASE_*` (Vercel), migration ลบคอลัมน์ `uid`,
   อัปเดต CLAUDE.md (ส่วน Auth) แล้วค่อยลบ Firebase project

## ตัดสินใจแล้ว (2026-12-16)

1. **แยก LINE channel ของ admin** ตั้งสถานะ Developing + เพิ่มเจ้าของเป็น Tester (กัน 2 ชั้น)
2. **อายุ session ของ admin 7 วัน** (dashboard 30 วัน)
3. **ไม่เก็บเบอร์โทรแล้ว** — ลบช่องเบอร์ในหน้าโปรไฟล์ (ขั้น 2) และคอลัมน์ `phone` (ขั้น 3)
   หน้าโปรไฟล์เหลือแสดงชื่อ/รูปจาก LINE + role ไม่ต้องมี `PATCH /me`

## งานที่เจ้าของโปรเจกต์ต้องทำเอง

- สร้าง LINE Login channel ของ admin (ถ้าเลือกแยก) ตั้ง Callback URL เป็น `https://<โดเมน admin>/login/callback`
  และเพิ่มตัวเองเป็น Admin/Tester ของ channel
- ใส่ env ใหม่บน Render / Vercel ตามขั้น 1–2 และลบ env ของ Firebase ในขั้น 3
