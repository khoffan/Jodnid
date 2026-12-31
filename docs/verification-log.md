# บันทึกการตรวจสอบ (Verification Log)

โปรเจกต์นี้ไม่มี test suite และไม่มี CI ([CLAUDE.md](../CLAUDE.md)) การยืนยันว่าโค้ดใช้ได้จริง
จึงต้องรันเองแล้วบันทึกผลไว้ที่นี่ **เพิ่มรายการใหม่ไว้บนสุดเสมอ**

เครื่องมือที่ใช้ประจำ:

| คำสั่ง | ตรวจอะไร | ต้องต่อเน็ต / DB |
|---|---|---|
| `python scripts/verify_pipeline.py` | กติกาและ flow ของเส้นทางรับ-จ่ายทั้งหมด | ไม่ต้อง |
| `python scripts/ocr_bench.py --images uploads --labels bench_labels.json --variants vlm --stage full --user-id <LINE_USER_ID>` | คุณภาพการอ่านใบเสร็จจริง | ต้อง (Typhoon API + DB) |

---

## 2027-01-01 (+07) — กระดิ่งแจ้งเตือน (ตาราง Notification)

- `verify_pipeline.py` ผ่าน 57/57 (เพิ่มแถว `Notification` ในหัวข้อลบบัญชี)
- ตรวจบน SQLite ในเครื่อง: `notify_user` เก็บประวัติแม้ไม่ได้ตั้ง VAPID, เรียงใหม่สุดก่อน,
  `mark_notifications_read` ไม่แตะของผู้ใช้อื่น
- dashboard `npm run build` + eslint ผ่าน
- DB local: `alembic upgrade head` → `a4d8e2b6c9f1` ผ่าน, `alembic check` เหลือแค่ drift nullable 3 จุดเดิม
- ทดสอบหน้าเว็บจริงด้วย Playwright (ผู้ใช้ทดสอบ + 3 แจ้งเตือนผ่าน `notify_user`): มือถือ 390px และจอคอม 1280px
  กระดิ่งขึ้น "ยังไม่ได้อ่าน 3 รายการ", เปิดแล้วเรียงใหม่สุดก่อน, กดรายการงบ → ไป `/overview`
  และ API คืน `unread: 0`, console ไม่มี error — ลบผู้ใช้ทดสอบด้วย `delete_user_account` แล้ว
- prod ยังไม่ได้รัน migration `a4d8e2b6c9f1`

## 2026-12-27 (+07) — ขั้น 3b: ลบ `administrator.uid` / `phone` (ของเดิมสมัย Firebase)

- migration `f3a9c1e5b7d2` บน DB local: upgrade → downgrade → upgrade ผ่าน, `compare_metadata` เหลือแค่ 3 จุด
  nullable เดิม (`transactions.is_confirmed`, `users.use_bypass_mode`, `users.is_onboarded` — เหมือนบน prod)
- `python scripts/verify_pipeline.py` → **ผ่าน 57/57**
- `scripts/seed_admin.py --list` ทำงานได้หลังลบคอลัมน์

## 2026-12-26 — admin จัดลำดับหมวดหมู่ + ตัวเลือกไอคอน

- `python scripts/verify_pipeline.py` → ผ่าน 57/57 (เพิ่มหัวข้อ "admin จัดลำดับหมวดส่วนกลาง")
- migration `e7b2d4f8a1c5` ทดลองบน SQLite: เพิ่มคอลัมน์ + backfill `sort_order = id` ถูกต้อง
- admin `npm run lint`/`build` ผ่าน, ทดสอบหน้า Categories ด้วย Playwright (mock API): ลูกศรส่ง
  `ordered_ids` ครบกลุ่มพี่น้อง, ปุ่มบนสุด/ล่างสุดถูกปิด, เลือกไอคอนจากตารางและวางเองได้

## 2026-12-24 18:30 (+07) — สแกนสลิปแบบงานเบื้องหลัง บน production

- migration `c4d8e2a6f1b3` รันบน prod ก่อน deploy (สร้างตาราง `scanjob` อย่างเดียว ตรวจด้วย `--sql` ก่อน)
- deploy `37d19dc` (PR #12): `/api/health` ขึ้น commit ใหม่ 18:22, `GET /api/web/scan-jobs` ไม่มี cookie → 401
- ผู้ใช้สแกนสลิปจริงบน production: อ่านผ่าน และได้ Web Push แจ้งเตือนว่าอ่านเสร็จ

## 2026-12-24 (+07) — สแกนสลิปแบบงานเบื้องหลัง (ปิดแอปได้ระหว่างอ่าน)

- ตารางใหม่ `ScanJob` + migration `c4d8e2a6f1b3` — ทดสอบ upgrade/downgrade บน SQLite ที่มีตารางอื่นครบ:
  คอลัมน์ตรงกับ model (`compare_metadata` ไม่มีความต่าง), downgrade ลบตารางได้
  (รัน `alembic upgrade head` ทั้งสายที่นี่ไม่ได้ เพราะ `migrations/env.py` และ revision เก่าบางตัวไม่ได้อยู่ใน repo)
- `python scripts/verify_pipeline.py` → **ผ่าน 56/56** (หัวข้อใหม่: อ่านเสร็จเก็บผล + แจ้งเตือนลิงก์ `/add?scan=`,
  อ่านไม่ได้เก็บข้อความไทย, ทิ้งระหว่างอ่านไม่แจ้งเตือน, ของคนอื่นอ่าน/ลบไม่ได้, ค้าง processing เกิน 5 นาทีเป็น failed,
  เก่าเกิน 7 วันถูกลบ; หัวข้อลบบัญชีเพิ่ม `ScanJob` ที่อ้าง attachment)
- Playwright (iPhone 13) กับ backend จริง + OCR/AI จำลอง (อ่าน 4 วิ): รอในหน้า → หน้าตรวจเปิดเอง → บันทึก
  (2 รายการ web_image ผูกรูป) งานหายจาก server; ส่งรูปแล้วออกจากหน้า → กลับมาเห็น "สลิปรอตรวจ" → ตรวจ → ยกเลิก = ทิ้ง;
  อ่านไม่ได้ขึ้นข้อความไทยและทิ้งงาน; เปิด `/add?scan=<id>` เปิดหน้าตรวจตรง; ระหว่างรออ่านพิมพ์จดอย่างอื่นได้;
  ไม่มี error / 4xx / 5xx — **ยังไม่ได้ลองกับ Typhoon จริง และ Web Push จริงถึงเครื่อง**

## 2026-12-24 (+07) — admin console แบบจอคอมตาม design (Overview / Logs / Users / Configs / Categories / Login)

- `python scripts/verify_pipeline.py` → **ผ่าน 55/55**
- backend (อ่านอย่างเดียว ไม่แก้ตาราง ไม่ต้อง migration) ทดสอบกับ SQLite: `/metrics` มี `daily` (7 วัน แยกพิมพ์/สแกน),
  `cron` (รอบล่าสุด + จำนวนครั้งในวันนั้น — 2 รอบ = แจ้งเตือนซ้ำ), `push_devices`; `/users?segment=` (not_onboarded /
  no_push / inactive) + `counts` + ตัวเลขต่อคน; `/categories` มี `uses_30d`; `/logs?days=`; `/status` มี `latency_ms`
- Playwright 1440×1000 กับ uvicorn + vite จริง (cookie session ของ admin): ทุกหน้าโหลดได้ ไม่ล้นจอ ไม่มี error / 4xx / 5xx;
  เลือก log เห็น payload + stack trace, J/K/Esc ทำงาน; ตัวกรองผู้ใช้, ค้นหาจากแถบบน (Ctrl+K) ล้างตัวกรองเดิม,
  Sync budgets, ลิงก์ "ดู log ของผู้ใช้นี้" กรองตาม user; สลับ kill switch แล้วประวัติการแก้ไขอัปเดต
- admin lint + build ผ่าน — **ยังไม่ได้ลองบน production** (LINE Login จริง, ข้อมูลจริง)

## 2026-12-23 (+07) — คำทักทายในหน้า "จด" + แจ้งเตือนต้อนรับตอนเปิดแจ้งเตือนเครื่องใหม่

- `python scripts/verify_pipeline.py` → **ผ่าน 55/55** (หัวข้อ Web Push เพิ่มตรวจ: เครื่องใหม่ / ย้ายบัญชี = เปิดใหม่,
  กดเปิดซ้ำเครื่องเดิม = ไม่ใช่ใหม่)
- `POST /api/web/push/subscribe` ผ่าน `TestClient` (SQLite, แทน `send_welcome_push` ด้วยตัวนับ): เครื่องใหม่ส่งต้อนรับ 1 ครั้ง,
  กดเปิดซ้ำเครื่องเดิมไม่ส่ง, เครื่องที่สองของคนเดิมส่งอีก 1 ครั้ง — **ยังไม่ได้ส่ง push จริงถึงเครื่อง** (ไม่มี VAPID จริงในเครื่องทดสอบ)
- หน้า "จด" (Playwright, เวลาไทย): 07:30 "สวัสดีตอนเช้า", 14:00 "ตอนบ่าย", 19:00 "ตอนเย็น", 23:30 "ดึกแล้วนะ" พร้อมชื่อผู้ใช้
  ทั้งมือถือ (iPhone 13) และจอคอม ไม่ล้นจอ ไม่มี error — dashboard lint/build ผ่าน

## 2026-12-16 (+07) — ลบโค้ด Firebase ออก (ขั้น 3a)

- `get_current_user` ของ admin เหลือแค่ cookie session, ลบ `POST /sync` + `sync_administrator_profile`,
  `seed_admin.py` ใช้ `--line-user-id` อย่างเดียว, ลบ `firebase-admin` และ `FIREBASE_ACCOUNT_KEY` ออกจาก Settings
- คอลัมน์ `uid`/`phone` และ Firebase project ยังอยู่ (ขั้น 3b)
- `python scripts/verify_pipeline.py` → **ผ่าน 55/55** — ลบ 3 หัวข้อที่ทดสอบทาง Firebase
  (sync ไม่สร้าง admin, /sync ไม่เปลี่ยนอีเมล, token Firebase ไม่รั่วข้อความ); ย้ายการตรวจ
  "ห้ามสร้างแถว Administrator ให้คนนอกรายชื่อ" ไปไว้ในหัวข้อ LINE login; หัวข้อ admin ถูกปิดใช้งานเปลี่ยนเป็นทาง cookie
- import `index` และ `seed_admin.py --help` โดยบล็อก import ชื่อ `firebase*` → ผ่าน (ไม่มีโค้ดไหนดึง Firebase แล้ว)
- admin-jodnid lint + build ผ่าน

## 2026-12-16 (+07) — ขออีเมลจาก LINE Login (dashboard + admin)

- scope เป็น `profile openid email` ทั้งสองแอป (channel ได้สิทธิ์ OC_EMAIL แล้ว)
- dashboard: ผู้ใช้ใหม่ได้ email/รูปตั้งแต่สร้าง (เดิมได้แค่ชื่อ — อัปเดตเฉพาะผู้ใช้เดิม)
- admin: ใส่อีเมลจาก LINE เฉพาะแถวที่ยังว่าง และไม่ชนกับ admin คนอื่น (อีเมล = actor ใน audit log)
- `verify_pipeline.py` → **ผ่าน 58/58** (หัวข้อ admin LINE login ตรวจทั้งได้อีเมลและไม่ทับอีเมลเดิม)
- `get_or_create_user` กับ SQLite ในหน่วยความจำ: ผู้ใช้ใหม่ได้ email+รูป, ผู้ใช้เดิมอีเมลอัปเดต
- landing `/privacy`: แจ้งว่าเก็บอีเมล (เมื่อกดอนุญาตใน LINE) + วันที่มีผล 16 ธ.ค. 2569

## 2026-12-16 (+07) — admin LINE Login ขั้น 2 บน production

- migration `a7c3e1f9d2b4` บน prod + `seed_admin.py --email ... --line-user-id ...` ผูก LINE กับ admin เดิม
- deploy ขั้น 1 (`25c9ae3`, ยืนยันด้วย `/api/health`) แล้วตามด้วยขั้น 2 (`b90f21f`)
- รอบแรกหลัง login ได้ "กรุณาเข้าสู่ระบบ": `VITE_API_BASE_URL` บน Vercel ยังชี้ Render ตรง → cookie เป็น
  third-party ไม่ถูกส่งกลับ — ตั้งเป็นค่าว่างแล้ว redeploy (ค่า `VITE_*` ฝังตอน build)
- เจ้าของโปรเจกต์ทดสอบบน production: login ด้วย LINE ผ่าน, toggle config ผ่าน (Origin ผ่าน Vercel rewrite ถึง Render)

## 2026-12-16 (+07) — admin LINE Login ขั้น 1: backend รับทั้ง cookie session และ Firebase

- ตาม [admin-line-login-spec.md](admin-line-login-spec.md) ขั้น 1: `POST /api/administrator/auth/line`, `GET /me`,
  `POST /logout`, ตาราง `adminsession`, `Administrator.line_user_id`, `require_admin_origin` ระดับ router,
  `seed_admin.py --line-user-id`
- `python scripts/verify_pipeline.py` → **ผ่าน 58/58** หัวข้อใหม่ 3 ข้อ (ยิงผ่าน router จริง + SQLite ในหน่วยความจำ,
  patch แค่การคุยกับ LINE): นอกรายชื่อ 401 / ถูกปิด 403 ไม่มี `Set-Cookie`; cookie ปลอม/หมดอายุ/logout 401,
  ปิดใช้งานกลางทาง 403, cookie ของ dashboard กับ admin ใช้ข้ามกันไม่ได้; Origin ผิด/ไม่มี 403 ทั้ง PATCH และ login
- `alembic upgrade head` → `downgrade -1` → `upgrade head` บน DB ในเครื่อง ผ่านทั้งสองทาง
- `seed_admin.py --email ... --line-user-id U_TEST_FAKE` ผูกกับแถวเดิมได้, ใส่ id อื่นซ้ำ → ปฏิเสธ (คืนค่าแล้ว)
- ยังไม่ได้ลอง login ด้วย LINE จริง — รอขั้น 2 บน production

## 2026-12-15 (+07) — เตือนสลิปซ้ำในหน้าตรวจผลสแกน

- ที่มา: 1 ธ.ค. สลิปเดียวกันถูกบันทึกด่วนลง "อื่นๆ" 2 รอบ แล้วลบตรงใน DB → `current_spent` ค้าง 3,151.72
  (โหมดบันทึกด่วนหายไปพร้อม LINE bot แล้ว แต่บนเว็บยังกดบันทึกสลิปเดิมซ้ำเองได้)
- `DBManagerTransactions.find_recent_scan_duplicate()` หาชุด (undo_token) ที่มีรูปแนบและยอดรวม = ยอดสุทธิของสลิป
  ภายใน 7 วัน → `POST /api/web/transaction/scan` ส่ง `possible_duplicate` → `ScanReview` ขึ้น ⚠️ (ไม่บล็อก)
- `python scripts/verify_pipeline.py` (env จำลอง เพราะ `.env` ในเครื่องมีแค่ `DATABASE_URL`) → **ผ่าน 44/55**
  หัวข้อใหม่ "สแกนสลิปซ้ำ" ผ่าน; 11 หัวข้อที่ไม่ผ่านเป็นฝั่ง admin ทั้งหมด พังตอน init Firebase ด้วย key ปลอม
  (`RuntimeError: invalid FIREBASE_ACCOUNT_KEY`) ไม่เกี่ยวกับงานนี้ — ต้องรันซ้ำด้วย `.env` จริง
- ลองกับ `dev.db` (อ่านอย่างเดียว): สแกน TikTok Pay Later ซ้ำวันที่ 2 ธ.ค. → เจอ, วันที่ 15 ธ.ค. → ไม่เจอ (เกิน 7 วัน),
  สลิป 7-11 เช้านี้ ฿123 → เจอชุด 4 รายการ
- dashboard lint/build ผ่าน **ยังไม่ได้สแกนจริงผ่านเว็บ** (ต้อง login + Typhoon OCR)

## 2026-12-14 16:40 (+07) — เก็บงานค้างจาก backlog: admin auth ใช้ `Depends(get_session)` + พาออกเมื่อหลุดสิทธิ์

- `middleware/auth.py` `get_current_user` รับ session ผ่าน `Depends(get_session)` แทนเปิด `Session(engine)` เอง
  (FastAPI แชร์ session เดียวกับ route ใน request เดียวกัน) — แก้ 2 หัวข้อใน `verify_pipeline.py` ให้ส่ง session ตรง
- `python scripts/verify_pipeline.py` → **ผ่าน 54/54**
- รันจริงผ่าน `TestClient` (SQLite, patch `verify_id_token`): admin ปกติ `GET /api/administrator/logs` → 200,
  admin ถูกปิดใช้งาน → 403 "บัญชีผู้ดูแลนี้ถูกปิดใช้งาน", uid ที่ไม่ใช่ admin → 401; uvicorn จริง: ไม่มี token → 401,
  token ปลอม → 401 ข้อความไทย
- admin console: response interceptor พาออกจากระบบเมื่อได้ 401 หรือ 403 "ถูกปิดใช้งาน" (403 ขาดสิทธิ์ของ viewer ไม่พาออก)
  — lint/build ผ่าน **ยังไม่ได้ทดสอบในเบราว์เซอร์** (ต้องใช้ Firebase จริง)
- `web/admin-jodnid/package-lock.json` sync กับ `package.json` แล้ว (`npm ci` ผ่าน — เดิมพังเพราะขาด `@emnapi/runtime`)
- dashboard: `/setup` สลับ Mobile/Web ตามจอจริง (Playwright 390 → 1200 → 390 px สลับถูก), การ์ดคาดการณ์ไม่หายเมื่อดึงใหม่
  ตอนกลับเข้าแอปไม่สำเร็จ — lint/build ผ่าน

## 2026-12-14 11:51 (+07) — ปุ่มลบบัญชีและข้อมูลทั้งหมด (`DELETE /api/user/me`, หน้า `/account`)

- `DBManagerUsers.delete_user_account()` ลบ 11 ตารางที่มี `user_id` ใน transaction เดียว (ลูกก่อนแม่),
  รูปใบเสร็จลบเป็น BackgroundTasks (`Utilities.delete_user_images` — Cloudinary prefix `jodnid/<user_id>/`
  หรือ `uploads/<user_id>` ตอน TEST_MODE), log การลบไม่มี `user_id`
- TestClient + SQLite (เปิด `pragma foreign_keys=ON` ให้เหมือน Postgres): ไม่มี cookie → 401; ลบ → 200 +
  cookie ถูกล้าง; ลบซ้ำ → 401; U_A เหลือ 0 ทุกตาราง, U_B ครบ, หมวดกลางอยู่; `uploads/U_A` หาย `uploads/U_B` อยู่
- `verify_pipeline.py` เพิ่มหัวข้อ "ลบบัญชี" (ตรวจทั้งพฤติกรรม และ FAIL ถ้ามีตาราง `user_id` ใหม่ที่ไม่ได้ลบ)
  → **54/54**
- e2e ใน Chromium 390px (uvicorn + vite จริง): เมนูมือถือมี "บัญชีของฉัน"; ปุ่มยืนยัน disabled จนพิมพ์
  "ลบบัญชี" ตรง; Esc ปิดได้และล้างช่อง; ลบแล้วไป `/login` พร้อม "✅ ลบบัญชีและข้อมูลทั้งหมดเรียบร้อยแล้ว",
  cookie + localStorage ว่าง, DB เหลือแค่แถว log `account_delete` (user_id = None), ไม่มี page error
- dashboard lint (ไฟล์ที่แตะ) + build ผ่าน; landing lint + build ผ่าน
- **ยังไม่ได้ทดสอบ** การลบรูปบน Cloudinary จริง (ต้องใช้ key production) — หลัง deploy ให้ลองลบบัญชีทดสอบที่มีรูป
  แล้วดูใน Cloudinary ว่าโฟลเดอร์หาย และหน้า log ของ admin มีแถว "ลบรูปใบเสร็จบน Cloudinary N รูป"

## 2026-12-14 09:17 (+07) — log ครบทุกจุด: error จริงเข้า SystemLog พร้อม stack trace

- `index.py` มี exception handler กลาง → 500 ทุกตัวลง `SystemLog` (module `unhandled`)
- `JodNidLogger` แนบ stack trace เฉพาะตอนมี exception จริง (รับ `exc=` ได้) + `get_logger()` ตัวกลาง
  ให้ชั้น DBManager / `ai/` / `helper/` log แทน `print()`; cron ยุบ log ในลูปเหลือบรรทัดสรุป
- route แก้/ลบ/เลิกทำ/รายการประจำ/login/push มี log; cron token ผิด + admin auth ไม่ผ่านมี log (ไม่บันทึก token)
- `verify_pipeline.py` และ `ocr_bench.py` เปลี่ยน logger กลางเป็นตัวเงียบ → สคริปต์ไม่เขียน SystemLog จริง
- TestClient + SQLite ในเครื่อง: route โยน exception → `500` detail ไทย และแถว ERROR มี stack;
  cron token ผิด → `403` + แถว INFO; `logger.error` นอก except → `stack_trace = None`;
  DBManager พัง → แถว ERROR มี `user_id` และ stack; web push พัง 5 ครั้งติด → log 1 แถว
- `verify_pipeline.py` → **53/53** — ยังไม่ได้ลองบน Postgres / production จริง

## 2026-12-13 (+07) — หน้าสรุปรวมเป็น `/summary` สลับรายวัน/รายเดือนในหน้า

- `get_dashboard_data` เพิ่ม `total_income`, `category_icons` (key เดิมไม่เปลี่ยน); cron push ชี้ `/summary`;
  `/summary/daily`, `/summary/monthly` เด้งไป `/summary?view=…`
- เรียกกับ DB ในเครื่อง: monthly ได้ income/icons ครบ, daily `date` เป็น `HH:MM` — พบว่า `current_spent`
  รวม 6,193 แต่รายจ่ายจริงเดือนนี้ 3,041 (ข้อมูลในเครื่องเพี้ยน ใช้ `sync_user_budgets` ซ่อม)
- `verify_pipeline.py` → **53/53**; dashboard `lint` + `build` ผ่าน — ยังไม่ได้เปิดดูในเบราว์เซอร์จริง

## 2026-12-13 (+07) — `GET /api/health` บอก commit ที่ production รันอยู่

- คืน `{"status": "ok", "commit": <7 ตัวแรกของ RENDER_GIT_COMMIT>}` (local ไม่มี env = `"local"`) ไม่แตะ DB
  ไม่ต้อง login → เพิ่มใน `_LIFF_PUBLIC_ROUTES`
- TestClient: `200 {'status': 'ok', 'commit': 'local'}`; ตั้ง env แล้ว `Settings()` อ่านได้ `082260b`
- `verify_pipeline.py` → **53/53**

## 2026-12-13 (+07) — badge AI ใน "เพิ่งจด" อัปเดตเมื่อจัดหมวดเสร็จ

- เพิ่ม `GET /api/web/transaction/batch?undo_token=` (`get_current_user`) → `get_batch_categories()`
  คืนหมวดปัจจุบันของชุดที่บันทึก กรองด้วย `user_id` จาก token; `/add` ไม่เปลี่ยน
- หน้าเว็บถามทุก 3 วินาที ไม่เกิน 60 วินาที: กำลังจัด → "✨ AI จัดเป็น …" 4 วินาที → ปกติ / ไม่สำเร็จ "AI ไม่แน่ใจ"
- `verify_pipeline.py` → **53/53**; dashboard `lint` + `build` ผ่าน
- เรียก `get_batch_categories` กับ DB ในเครื่อง: เจ้าของได้ 4 แถวพร้อมหมวด, user อื่นได้ `[]`
  — ยังไม่ได้เปิดดู badge ในเบราว์เซอร์จริง

## 2026-12-13 (+07) — ปรับหน้า /add ให้เน้นสแกนสลิปกับพิมพ์เร็ว

- แก้เฉพาะหน้าเว็บ (`AddTransactionPage.jsx`): การ์ดสแกนขึ้นบนสุด (ปุ่มถ่ายรูปใส่ `capture` แยกจากปุ่มเลือกรูป),
  ชิป "แตะเพื่อจดซ้ำ" จากประวัติ (บันทึกทันทีผ่าน `save()` เดิม), รายการ "เพิ่งจด" (ลบออกเมื่อเลิกทำ),
  ฟอร์มละเอียดพับไว้ — payload ที่ส่ง `/add` ไม่เปลี่ยน
- `verify_pipeline.py` → **53/53**; dashboard `lint` + `build` ผ่าน; ยังไม่ได้เปิดดูในเบราว์เซอร์จริง

## 2026-12-12 (+07) — พิมพ์เร็วบันทึกทันที ให้ AI จัดหมวดเบื้องหลัง + แถบสถานะตอนรอ

- วัด Typhoon จริง (`extract_transactions`, "ค่าข้าว 110 ชาเย็น 35 ค่าน้ำ 38") 9 ครั้ง: 5.7–28 วินาที
  ไม่มี retry (httpx log 200 ครั้งเดียวทุกรอบ) token เข้า 1351 ออก 163 → ช้าที่ตัว API ไม่ใช่ prompt
- หน้าเว็บแยกยอดเองแล้วบันทึกทันที ชื่อใหม่เป็น "อื่นๆ" + `auto_category` → `/add` รัน `_auto_categorize`
  ใน `BackgroundTasks` (`classify_categories` prompt สั้น → `recategorize_batch` ย้ายหมวด + งบผ่าน `_adjust_budget`
  เฉพาะรายการที่ยังเป็น "อื่นๆ") — ย้ายการหาหมวดจากชื่อใน `save_transaction` ไปเป็น `_find_category()` ใช้ร่วม
- `verify_pipeline.py` → **53/53**; dashboard `lint` + `build` ผ่าน
- ทดสอบจริง (uvicorn + Postgres localhost + Typhoon จริง): `/add` ตอบ 280 ms, หลัง AI
  ข้าวมันไก่ → อาหารและเครื่องดื่ม, ค่าแท็กซี่ → การเดินทาง, รายการที่ไม่ได้ขอ auto ยังเป็น "อื่นๆ";
  เลิกทำก่อน AI ตอบ → ไม่มี error (log "จัดหมวด 0/1"); undo ครบแล้วงบรวมเท่าเดิม 76401.51
- แถบสถานะ (`BusyStatus`): Playwright มือถือ 390px + API ปลอมหน่วงเวลา เห็นขั้นตอน/ตัวนับ/ข้อความรอนานครบ

---

## 2026-12-12 (+07) — route `async def` ที่เรียก DB/IO แบบ sync → `def` ทั้งหมด

- เปลี่ยน 12 ตัว: user (`/user`, `/user/onboarded`, `/user/onboarding-status`), `/dashboard`, `/overview/stats`,
  `/budget/setup`, `/budgets`, `/categories/parent`, `/categories/add`, admin `/sync`, `/config/create`,
  cron `/remind-to-record` และ `get_current_user` ของ admin (Firebase + DB)
  — `/user` ใช้ httpx แบบ sync แทน (`exchange_code_for_tokens` / `verify_id_token_with_line`)
- ที่เหลือเป็น `async def` ได้เพราะไม่บล็อก: `/`, `verify_cron_token`, `require_role` dependency
- ปัญหาที่ตามมาเมื่อรันขนานจริง แก้ในชุดเดียวกัน:
  - logger ยืม pool เดียวกับ request → request ถือ connection ครบ pool แล้วรอ connection ไปเขียน log
    จะค้างกันเอง → logger ใช้ engine แยก (pool 2 + overflow 8)
  - `get_or_create_user` login ครั้งแรกซ้อนกัน → ชน primary key → จับ `IntegrityError` แล้วอ่านแถวเดิม
  - `setup_user_budget` ไม่มี unique (user, หมวด, เดือน, ปี) → lock แถว `Users` (`FOR UPDATE`) ก่อนค้นหา/สร้าง
- `verify_pipeline.py` ปรับ 3 หัวข้อที่เรียก endpoint/`get_current_user` ผ่าน `asyncio.run` → **53/53**
- ทดสอบจริง (uvicorn + Postgres localhost): GET `/dashboard` ×60 พร้อมกัน (เกิน pool 30, log ทุกครั้ง) ได้ 200 ครบ
  max 639 ms; `/budgets`, `/categories/parent`, `/user/onboarding-status`, `/overview/stats` ×20 ได้ 200 ครบ;
  `/budget/setup` หมวดใหม่ ×10 พร้อมกัน → แถวงบ 1 แถว; `get_or_create_user` ×8 พร้อมกัน → ไม่มี error, 1 แถว;
  `/user` code ปลอม → 400 จาก LINE; admin token ปลอม → 401; bench add/undo 25 ชุด `current_spent` คงเดิม;
  server log ไม่มี error — ไม่ได้รัน `/cron/remind-to-record` (จะส่ง push จริง)

---

## 2026-12-12 23:08 (+07) — `add_transaction` เป็น `def` + logger/งบปลอดภัยเมื่อรันขนาน

- `POST /api/web/transaction/add` เคยเป็น `async def` แต่เรียก DB แบบ sync → บล็อก event loop ทั้ง server
  ระหว่างบันทึก เปลี่ยนเป็น `def` แล้วเจอบั๊กเดิมที่ถูกบังไว้สองตัว:
  - logger ตัวเดียวของทั้งแอปถือ Session เดียว → คำขอพร้อมกันได้ 500
    (`InvalidRequestError: This session is provisioning a new connection`) → `JodNidLogger` เปิด Session ใหม่ทุกครั้งที่เขียน
  - `current_spent` อ่านมาบวกใน Python แล้วเขียนกลับ → ยิงพร้อมกันแล้วยอดงบหาย 16 บาทใน 25 ชุด →
    `_add_spent()` สั่ง `UPDATE ... SET current_spent = current_spent + :delta` (clamp ที่ 0) ใช้ทั้งบันทึก/undo/แก้/ลบ
- `python scripts/verify_pipeline.py` → **53/53**
- bench ในเครื่อง (uvicorn + Postgres localhost, cookie session จริง, add แล้ว undo ทุกชุด) 3 รอบ × 25 ชุด
  รวมยิงพร้อมกัน 10 คำขอ: ไม่มี error ใน log, `current_spent` ก่อน/หลัง = 3372.72 เท่าเดิม;
  add 1 รายการ median 15–29 ms

---

## 2026-12-11 (+07) — `hotfix/add-transaction-temp-id`: บันทึกรายการบนเว็บพัง (หลัง 7b)

- อาการบน production: `POST /api/web/transaction/add` → `TypeError: confirm_and_save_transaction() got an
  unexpected keyword argument 'temp_id'` — 7b ลบ parameter แต่ route ยังส่ง `temp_id=None`
- `verify_pipeline.py` ไม่จับได้เพราะไม่มีหัวข้อไหนเรียก route นี้ → เพิ่มหัวข้อ "ทุกจุดที่เรียก
  DBManager*/Utilities ส่ง argument ตรงกับ signature จริง" (AST + `inspect.signature().bind`, 88 จุด)
  โค้ดก่อนแก้ → FAIL ชี้ `api_liff_v1.py:295`, หลังแก้ → **53/53**
- smoke ในเครื่อง (TestClient + cookie session จริง + Postgres localhost): ก่อนแก้ได้ `TypeError` เดียวกัน,
  หลังแก้ add → 201 + `undo_token`, undo → 200

---

## 2026-12-11 (+07) — `feature/remove-bot`: ขั้น 7b ตัดโค้ด LINE bot

- `python scripts/verify_pipeline.py` → **52/52** (ลดจาก 65 เพราะลบหัวข้อของ Flex / webhook / bypass /
  web-only; หัวข้อใหม่: สวิตช์ admin ปิดการสแกน/พิมพ์เร็ว/บันทึกบนเว็บได้จริง → 503 ข้อความไทย)
- `python -c "import index"` ผ่าน (ไม่มี `linebot` แล้ว), admin `npm run lint` / `npm run build` ผ่าน
- ยังไม่ได้ลองบน production — ต้อง deploy Render เอง ไม่มี migration

---

## 2026-12-11 (+07) — `feature/pwa-login-handoff`: login ใน PWA บน iOS

- `python scripts/verify_pipeline.py` → **65/65** (หัวข้อใหม่: ส่งต่อ login 9 กรณี — รหัสผิด, ยืนยันซ้ำ,
  claim token ปลอม, รับซ้ำ, หมดอายุ; DB ไม่เก็บ claim token จริง)
- `npm run lint` / `npm run build` ผ่าน
- จอ 390px จำลอง `display-mode: standalone` กับ uvicorn + Postgres ในเครื่อง (ยืนยันฝั่ง Safari ด้วยสคริปต์
  แทน LINE): กดเข้าสู่ระบบ → ไป LINE ด้วย state `h.<id>.<รหัส>` → หน้ารอแสดงรหัส → กดก่อนยืนยันได้
  "ยังไม่ได้ยืนยัน" → ยืนยันแล้วกลับมา (visibilitychange) ได้ cookie เข้า `/add` รีโหลดยังอยู่;
  หน้า callback ใน Safari แสดงรหัส + คำเตือน, code ปลอมได้ข้อความไทยไม่ใช่ error ดิบของ LINE
- ยังไม่ได้ทดสอบบน iPhone จริง

## 2026-12-11 (+07) — `feature/remove-liff` ขั้น 7a: ตัด LIFF

- `python scripts/verify_pipeline.py` → **64/64** (ลบหัวข้อ Flex→route LIFF 1 ข้อ; route ของผู้ใช้ป้องกันครบ 26 route)
- `npm run lint` / `npm run build` ผ่าน, bundle ไม่มี `liff` แล้ว
- จอ 390px และ 1280px กับ uvicorn + Postgres ในเครื่อง: ไม่มี session → `/login`; login แล้วเปิดตรงทุก route
  (`/overview`, `/summary/daily|monthly`, `/setup`, `/trends`, `/recurring`, `/`) ได้หน้าที่ขอ
  ไม่มี request ไหนแนบ `Authorization`, ไม่มี console error; `/setup` มือถือเป็น stepper จอคอมเป็นหน้าเดียว;
  logout แล้ว cookie หาย
- เจอ/แก้ระหว่างทาง: store เริ่ม `loading: false` → `AuthGuard` พาไป `/login` ก่อน `initApp` ทำงาน
  deep link ทุกหน้าเด้งไป `/` (เดิม LiffPage render ก่อนจึงบังไว้) → เริ่มที่ `true`;
  `/login/callback` ไม่ยิง `/me` ซ้อนกับ `completeLineLogin`
- ยังไม่ได้ตรวจ: LINE Login จริง (แลก `code`)

---

## 2026-12-11 (+07) — `feature/web-first` ขั้น 6: ค้นหา, รายการประจำ, กราฟเทียบเดือน, จดตอนออฟไลน์

- `python scripts/verify_pipeline.py` → **65/65** หัวข้อใหม่/เพิ่ม: ค้นหา (ชื่อ/หมวด/ทุกเดือน/ช่วงยอด/`%` ไม่เป็น
  wildcard/ไม่เห็นของคนอื่น), รายการประจำ (ถึงวันค่อยจด, ไม่เบิ้ลในเดือนเดียว, ไม่จดย้อนตอนสร้าง, ลบของคนอื่นไม่ได้),
  กราฟเทียบเดือน (เรียงเดือน, แยกรับ/จ่าย, รวมหมวดตามแม่, ไม่ปนของคนอื่น)
- `alembic upgrade` → `downgrade -1` → `upgrade` ผ่าน (`93768c5b4091`)
- จอ 390px + uvicorn + Postgres ในเครื่อง (ข้อมูล seed):
  - ค้นหา "ข้าว" ทุกเดือน → 146 รายการ, เพิ่มยอด ≥ 100 → 25 รายการ, ป้ายยอดสุทธิเป็น "(ผลค้นหา)"
  - `/trends` 6 เดือน: เดือนนี้ ฿2,962 น้อยกว่าเดือนก่อน 58%, เลือกหมวด + 12 เดือนได้
  - `/recurring` เพิ่ม/ลบได้ ข้อความบอกเริ่มเดือนนี้/เดือนหน้าถูก
  - ออฟไลน์: เปิดแอปตอนเน็ตหลุด → เข้าหน้าจดได้ → จด "ทดสอบออฟไลน์ 45" เข้าคิว → เน็ตกลับ → ส่งเอง คิวว่าง
    → ค้นเจอ 1 รายการ, logout ล้างโปรไฟล์ในเครื่อง; ลบรายการทดสอบผ่าน `delete_user_transaction` แล้ว
  - ไม่มี console error / API 4xx-5xx
- ยังไม่ได้ตรวจ: ยิง cron `/api/cron/recurring` จริง (ตรวจ `run_due` ใน verify แทน), มือถือจริง

---

## 2026-12-11 (+07) — `feature/web-first` ขั้น 5: สวิตช์ย้ายไปเว็บ + สถิติช่องทาง

- `python scripts/verify_pipeline.py` → **63/63** หัวข้อใหม่: เปิด `is_web_only_mode` แล้ว webhook ตอบลิงก์เว็บ
  ด้วย reply 1 ข้อความ ไม่เรียก push ไม่ไปด่าน onboarding ไม่ส่งเข้า background
- `get_admin_metrics` กับ Postgres ในเครื่อง → `sources_this_month = {'web': 4, 'text': 13}`
- `seed_config.py` ในเครื่องสร้าง `is_web_only_mode = false`
- admin console: `npm run lint` / `npm run build` ผ่าน — ยังไม่ได้เปิดดูหน้าจริง (ต้อง login Firebase)
- ยังไม่ได้ตรวจ: webhook จริงจาก LINE ตอนเปิดสวิตช์

---

## 2026-12-11 (+07) — `feature/web-first` ขั้น 4: Web Push

- `python scripts/verify_pipeline.py` → **62/62** หัวข้อใหม่: เข้ารหัส payload ด้วย `pywebpush` จริงแล้วถอดด้วย
  กุญแจฝั่งผู้รับได้ตรง + มี VAPID JWT, 201 ไม่ส่ง LINE, 410 ลบ subscription แล้วตกไป LINE, endpoint ย้ายเจ้าของได้
- `alembic upgrade` → `downgrade -1` → `upgrade` ผ่าน
- จอ 390px + uvicorn + Postgres ในเครื่อง + VAPID ชั่วคราว (ไม่แตะ `.env`):
  - กดเปิดแจ้งเตือน → ได้ subscription FCM จริง บันทึกลง DB → กด "ทดลองส่ง" → ส่งผ่าน FCM จริง
    แจ้งเตือนขึ้นใน SW (`getNotifications()` เห็น "🔔 จดนิด")
  - push ผ่าน CDP → SW แสดง title/body และเก็บ url ไว้เปิดตอนแตะ
  - context แบบ incognito: Chrome ไม่รองรับ push → ขึ้น "เปิดแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง"
  - `pushManager.subscribe` ใน Chromium ทดสอบค้างนาน → ใส่ timeout 20 วิ กันปุ่มค้าง
- ไม่ได้ยิง cron จริง (จะส่ง LINE ไปหาผู้ใช้ใน DB ที่ไม่มี subscription) — logic ตรวจใน verify แทน
- ยังไม่ได้ตรวจ: มือถือจริง (Android/iOS), แตะแจ้งเตือนแล้วเปิดหน้า

---

## 2026-12-11 (+07) — `feature/web-first` ขั้น 3: session cookie 30 วัน + เปิดตอนออฟไลน์

- ตาราง `websession` (Alembic `1a29d250be7c`) เก็บ sha256 ของ token, cookie `jodnid_session`
  HttpOnly + SameSite=Lax + Secure (ยกเว้น `TEST_MODE`) อายุ 30 วัน; `get_current_user` รับ Bearer ก่อน แล้วค่อย cookie
- เพิ่ม `GET /api/user/me`, `POST /api/user/logout` (public — ต้องลบ cookie ได้แม้ session หมดอายุ)
- `python scripts/verify_pipeline.py` → **61/61** (หัวข้อใหม่: cookie ถูก/ปลอม/หมดอายุ/logout แล้ว)
- `alembic upgrade` → `downgrade -1` → `upgrade` บน Postgres ในเครื่องผ่าน
- ทดสอบจอ 390px (Chromium) กับ uvicorn + Postgres ในเครื่อง ใช้ `/test/login` ในสคริปต์ชั่วคราวแทน LINE Login
  - ไม่มี cookie → ไป `/login`; login แล้ว cookie HttpOnly, JS อ่านไม่ได้, ไม่มี `id_token` ใน sessionStorage
  - เปิด context ใหม่ (sessionStorage หาย cookie อยู่ = ปิดแอปแล้วเปิดใหม่) → เข้า `/add`, `/overview` ได้เลย
  - ออฟไลน์ → หน้า "📡 ไม่มีอินเทอร์เน็ต" ไม่เด้งไป login, กด "ลองใหม่" ตอนออนไลน์กลับเข้าแอปได้
  - จดรายการ + เลิกทำผ่าน cookie ได้ (ไม่มีแถวค้าง), logout → cookie หาย แถว session ถูกลบ เปิดใหม่ไป `/login`
- ยังไม่ได้ตรวจ: LINE Login จริง, production — **cookie ใช้ได้เฉพาะเมื่อหน้าเว็บกับ API อยู่ site เดียวกัน**
  ถ้า deploy คนละโดเมน จะ fallback เป็นแบบเดิม (id_token ~1 ชม. ปิดแอปแล้วต้อง login ใหม่)

---

## 2026-12-07 (+07) — `feature/web-first` ขั้น 1–3: สแกนใบเสร็จ, ภาพรวม/สรุปบนเว็บ, PWA

- เพิ่ม `POST /api/web/transaction/scan` (ไม่เขียน `Transactions`), `GET /api/forecast`,
  `/web/transaction/add` รับ `attachment_id` (ตรวจเจ้าของ) + `discounts` และคืน `over_budget`
- `python scripts/verify_pipeline.py` → **60/60**, `npm run lint` / `npm run build` ผ่าน
- ทดสอบจอ 390px กับ backend จริง + Postgres ในเครื่อง (ข้อมูล seed) + Typhoon จริง
  ข้าม LINE Login ด้วย dependency override ใน script ชั่วคราว
  - ใบเสร็จจำลอง 2 ใบ อ่านรายการ/ยอด/ส่วนลดถูก บันทึกแล้วเลิกทำได้ / รูปที่ไม่ใช่ใบเสร็จได้ 422 ข้อความไทย
  - ภาพรวม, สรุปวัน/เดือน, แก้งบ, แจ้งงบเกิน: ไม่มี console error
  - PWA: SW ควบคุมหน้า, manifest ไม่มี error, share target อ่านรูปได้, logout ล้างรูปค้าง, คำแนะนำ iOS ปิดได้
- เวลา OCR ของ Typhoon แกว่ง: 2–10 วินาที มีรอบหนึ่ง 85 วินาที
- พบข้อมูลจาก production: `current_spent` หมวด "อื่นๆ" ธ.ค. = 3,151.72 ทั้งที่ไม่มีรายจ่ายเดือนนั้น (ยังไม่ได้ตรวจสาเหตุ)
- ยังไม่ได้ตรวจ: มือถือจริง, ติดตั้ง/แชร์จากแอปจริง, LINE Login จริงใน PWA, Cloudinary (`TEST_MODE=False`),
  `ocr_bench.py` (ใช้ฟังก์ชัน OCR ตัวเดียวกับ LINE ไม่ได้แก้)

---

## 2026-12-07 (+07) — `feature/dashboard-redesign-b` ช่องพิมพ์เร็วบนเว็บใช้ LLM แยกรายการ + เลือกหมวดแบบ LINE

- ปัญหา: "ค่าข้าว 110 ค่าน้ำชาเย็น 35 ค่าน้ำ 38" ถูกบันทึกเป็นรายการเดียว ยอด 38 หมวด "อื่นๆ"
- เพิ่ม `POST /api/web/transaction/parse` (ต้อง login, ไม่เขียน DB, text ≤ 1000 ตัว) เรียก
  `extract_transactions` + `select_billable_items` แบบเดียวกับเส้นทางข้อความของ LINE
- หน้าเว็บ: ถ้าทุกชื่อเคยจดแล้วแยกในเครื่องเลย ไม่งั้นส่งให้ LLM / บรรทัด "+" (รายรับ) แยกในเครื่องเสมอ
  เพราะ prompt รู้จักแค่ expense/tax/discount / LLM ล่ม → แยกในเครื่อง หมวด "อื่นๆ"
- ตัวแยกในเครื่องอ่านหลายคู่ในบรรทัดเดียวได้ — assert ใน node 11 กรณีผ่าน (สคริปต์ชั่วคราว)
- เรียก endpoint ด้วย TestClient + Typhoon จริง (DB ในเครื่อง, user จาก seed):
  "ค่าข้าว 110 ค่าน้ำชาเย็น 35 ค่าน้ำ 38" → 3 รายการ หมวดอาหารฯ ครบ /
  "ข้าว 2 จาน 100\nค่าแท็กซี่ 85" → ข้าว 100 (อาหารฯ), ค่าแท็กซี่ 85 (การเดินทาง) / text ว่าง → 422
- `python scripts/verify_pipeline.py` → **59/59**, `eslint` ผ่าน
- ยังไม่ได้ตรวจ: กดจากเบราว์เซอร์จริงต่อ backend, ผลเมื่อ Typhoon ล่ม (fallback ฝั่งหน้าเว็บ)

---

## 2026-12-07 (+07) — `feature/dashboard-redesign-b` หน้าจดรายการบนเว็บ: บันทึกทันที + พิมพ์เร็ว + เลิกทำ

- เลิกขั้น "เพิ่มลงลิสต์ → บันทึกทั้งหมด" กดบันทึกแล้วส่ง `POST /api/web/transaction/add` ทันที
  พร้อม `source_type: "web"` (เดิมถูกบันทึกเป็น `"text"`)
- ช่องพิมพ์เร็ว `parseQuickLines` ("ค่าข้าว 60", "60 กาแฟ", "+25000 เงินเดือน", หลายบรรทัด)
  หมวดเดาจากชื่อที่เคยจดเดือนนี้ ไม่เคยจด → "อื่นๆ" — ตรวจด้วย assert ใน node (สคริปต์ชั่วคราว ไม่ได้ commit)
- เพิ่ม `POST /api/web/transaction/undo` (เรียก `undo_transaction` ด้วย `sub` จาก token) และ add คืน `undo_token`
- `python scripts/verify_pipeline.py` → **59/59** (เพิ่ม: จดจากเว็บแล้วเลิกทำ คืนงบทั้งชุด, U_B ใช้ token ของ U_A ไม่ได้)
- `npm run lint` / `npm run build` ของ dashboard ผ่าน
- ยังไม่ได้ตรวจ: ยิง endpoint จริงผ่าน uvicorn, กดเลิกทำในเบราว์เซอร์, คีย์บอร์ด/IME ไทยบนมือถือกับ Enter ในช่องพิมพ์เร็ว

---

## 2026-12-07 (+07) — merge `feature/spending-forecast` เข้า master

- รีวิวโค้ดก่อน merge: ไม่พบบั๊กที่ต้องแก้
- `python scripts/verify_pipeline.py` → **58/58** ทั้งบน branch ก่อน merge และหลัง merge กับ master
- ยังไม่ได้ตรวจ (เหมือนเดิม): ยิง cron จริงบน server, พิมพ์ "คาดการณ์" ใน LINE chat จริง

---

## 2026-11-07 14:10 (+07) — `feature/admin-redesign` หน้าตาใหม่ของ admin console

- แถบเมนูด้านข้างแทน navbar, Overview เป็นหน้าแรก (`/`), Configs ย้ายไป `/configs`,
  `/dashboard` และ path ที่ไม่รู้จัก redirect ไป `/`
- เลิกใช้ `alert()` / `confirm()` ใน admin ทั้งหมด — error จาก backend แสดงเป็นแถบในหน้า/ใน modal
- `npm run lint` / `npm run build` ของ admin console ผ่าน
- `python scripts/verify_pipeline.py` → **54/54** (ไม่ได้แตะ backend)
- ยังไม่ได้ตรวจ: เปิดในเบราว์เซอร์จริงหลัง login Firebase, กดสวิตช์/ลบหมวดหมู่/ซ่อมยอดงบกับ backend จริง,
  เลย์เอาต์จอมือถือ

---

## 2026-11-01 21:38 (+07) — `feature/spending-forecast` คาดยอดสิ้นเดือน + เตือนงบ + คำแนะนำ AI รายเดือน

- `DBManagerForecast.get_month_forecast`: ยอดเดือนนี้ + อัตรารายวัน 28 วันล่าสุด × วันที่เหลือ
  (ไม่นับรายการ ≥ 1,000 ในอัตรา, รวมหมวดลูกขึ้นแม่, คิดจาก Transactions จริงไม่ใช่ `current_spent`)
- `POST /api/cron/budget-forecast` push เฉพาะหมวดที่เกิน/คาดว่าจะเกิน, พิมพ์ "คาดการณ์" ใน LINE ได้ผลทันที (ไม่เรียก LLM)
- `/summary-monthly` ส่ง "💡 จดนิดชวนดูเดือนนี้" จาก `generate_monthly_insight` ต่อท้าย Flex (LLM ล่ม = ข้าม)
- `python scripts/verify_pipeline.py` → **58/58** (เพิ่ม 4: สูตรคาดการณ์, ข้อความเตือน, keyword, สถิติ + LLM ล่ม)
- รันกับข้อมูล prod แบบ `SET TRANSACTION READ ONLY` (ผู้ใช้หลัก) — backtest คาด ณ วันที่ 15 เทียบยอดจริงสิ้นเดือน:
  มิ.ย. +7% / ก.ค. +16% / ส.ค. −20% / ก.ย. +22% / ต.ค. +6% / พ.ค. −49% (ครึ่งหลังมีตั๋วเครื่องบิน+ค่าเช่าก้อนใหญ่ ทำนายไม่ได้)
- คำแนะนำ AI ของ ต.ค. จาก Typhoon จริง: ตัวเลขตรงกับสถิติ, ลงท้าย "ครับ" (รอบแรกได้ "นะคะ" + ทศนิยม → แก้ prompt และปัดเป็นบาทเต็ม)
- ยังไม่ได้ตรวจ: ยิง cron จริงบน server และดูข้อความใน LINE, พิมพ์ "คาดการณ์" ใน LINE chat จริง

---

## 2026-10-11 (+07) — `hotfix/receipt-discount` ดักข้อความที่ไม่มีรายการยอด > 0

- `handle_text_message`: ถ้าหลัง `select_billable_items` ไม่เหลือรายการ (ยอด 0 / ติดลบตัวเดียว / AI สกัดไม่ได้)
  ตอบ "🤔 จดนิดไม่พบรายการที่จะบันทึกครับ" แทน Flex ว่าง และไม่สร้าง temp (เดิมกดยืนยันได้ "บันทึกสำเร็จ 0 รายการ")
- `python scripts/verify_pipeline.py` → **53/53** (เพิ่ม: 3 แบบ × bypass เปิด/ปิด + "ค่าข้าว 60" ยังบันทึกปกติ)
- `handle_image_message`: ต่างจาก text — ยังเก็บ temp ผูกรูปไว้ (ไม่บันทึกแม้เปิดโหมดด่วน) แล้วส่ง
  `create_no_items_flex` ที่มีแค่ "✏️ เพิ่มรายการเอง" (LIFF edit-temp) + "❌ ยกเลิก" ไม่มีปุ่มยืนยัน
  ผู้ใช้จึงยังแก้ด้วยมือได้และรายการผูกกับรูป → `verify_pipeline.py` **54/54**
- ยังไม่ได้ตรวจ: เปิดหน้า edit-temp จริงจาก temp ที่ไม่มีรายการ แล้วเพิ่มรายการเองบนมือถือ

---

## 2026-10-11 19:24 (+07) — `hotfix/receipt-discount` ส่วนลดในใบเสร็จ

ต้นเหตุ: ใบ 7-Eleven จริง (สินค้า 113 − ส่วนลดเอ๊ะ 11 = สุทธิ 102, VAT Included) ถูก LLM ติดป้ายส่วนลดเป็น
"ภาษีมูลค่าเพิ่ม (VAT) ฿11" หัว Flex โชว์ ฿102 (ถูกบีบให้เท่า `grand_total`) แต่ถ้ากดยืนยันจะตัดงบ ฿124

- prompt: เพิ่ม `type: "discount"` (ยอดเป็นเลขบวก), ห้ามติดป้ายส่วนลดเป็น VAT, ข้ามบรรทัด "บิลนี้ประหยัด" และ 0.00
- `resolve_billable()` (กติกาที่เดียว, `select_billable_items` ห่อตัวนี้): ตัดบรรทัด 0, ลองผสม
  {สินค้า, สินค้า+VAT} × {หักทุกส่วนลด, ตัดบรรทัดสรุปซ้ำ, ไม่หัก}, กระจายส่วนลดตามสัดส่วน ปัด 2 ตำแหน่ง
  เศษไปรายการแพงสุด, ส่วนลด ≥ ยอดสินค้า = `False`
- Flex: หัวบิล = ยอดที่จะตัดงบจริง (เลิกบีบ), แถว "🏷️ ส่วนลด -฿", ยอดไม่ลงตัว = เตือน + ปุ่มแก้ไขขึ้นก่อน
- หน้า edit-temp: ส่วนลดแยก key `discounts` (LIFF เก่าไม่ส่งกลับ = บันทึกราคาเต็ม ไม่ถูกตัดงบเพิ่ม)

### ชุดตรวจอัตโนมัติ

- `python scripts/verify_pipeline.py` → **52/52** (เพิ่ม 4 หัวข้อ: หักส่วนลด 10 รูปแบบ + ปัดเศษ + ข้ามหมวด,
  Flex ยอดไม่ลงตัว, หน้าแก้ไข LIFF ใหม่/เก่า, end-to-end บน SQLite: ยืนยัน ฿102 → undo ฿0 → หน้าแก้ไข ฿102)
  - ระหว่างเขียนพบ `current_spent` สะสมเป็น float ได้ 101.99999999999999 — พฤติกรรมเดิม แสดงผลด้วย `:,.2f`
    จึงเทียบหลังปัดในชุดตรวจ ไม่ได้แก้โค้ด
  - Windows console ต้องรันด้วย `PYTHONIOENCODING=utf-8` ไม่งั้นพิมพ์ผลภาษาไทยไม่ได้ (UnicodeEncodeError)
- `npm run build` / `npm run lint` ของ dashboard ผ่าน

### รายการเก่าที่อาจบันทึกผิด (รันบน production แบบอ่านอย่างเดียว)

```sql
SELECT COUNT(*) AS rows, COUNT(DISTINCT user_id) AS users, COALESCE(SUM(amount), 0) AS total
FROM transactions
WHERE attachment_id IS NOT NULL
  AND transaction_type = 'expense'
  AND (item_name ILIKE '%vat%' OR item_name LIKE '%ภาษีมูลค่าเพิ่ม%');
```

DB ในเครื่อง (dev): 1 แถว ยอด 0 — ตัวเลขนี้นับรวมบรรทัด VAT ที่ถูกต้องด้วย ต้องเปิดดูรูปแนบประกอบ

### ยังไม่ได้ตรวจ

- ส่งรูปใบ 7-Eleven ใบเดิมผ่าน LINE จริง (คุณภาพของ prompt ใหม่ต้องวัดด้วย `ocr_bench.py` / ใช้จริง)
- หน้า edit-temp บนมือถือจริง (แถวส่วนลด แก้/ลบ, ยอดรวมหักส่วนลด)

---

## 2026-09-26 20:39 (+07) — ลบ @heroui/framer-motion + แยกหน้า Onboarding ของ LIFF / web

- admin console: `npm uninstall @heroui/react @heroui/styles framer-motion` (ไม่มีไฟล์ไหน import) — build ผ่าน
- Onboarding: logic ย้ายไป `features/dashboard/hooks/useOnboarding.js` ที่เดียว หน้าจอแยกเป็น
  `LiffOnboarding` (stepper เดิมทุกอย่าง) กับ `WebOnboarding` (หน้าเดียว 3 คอลัมน์: หมวด / งบ / สรุป +
  ปุ่มยืนยันติดขอบบน, โทนเขียวเดียวกับหน้า web อื่น, ไม่มีปุ่มสลับโหมด, คนที่ onboard แล้วยังเพิ่มหมวดได้)
- ลบ cache ข้อมูล onboarding ใน `web_auth.store` ที่ไม่มีใครใช้แล้ว

### ชุดตรวจอัตโนมัติ

- `python scripts/verify_pipeline.py` → **48/48** (เพิ่ม: หน้าจอ Onboarding ต้องไม่เรียก API เอง)
  - ลองใส่ `window.api.get(...)` ใน `WebOnboarding.jsx` ชั่วคราว → FAIL ชี้ไฟล์ถูกตัว
  - ระหว่างเขียนพบว่า regex `\b` กลายเป็นอักขระ backspace จาก heredoc ทำให้ตรวจไม่เจอ — แก้แล้ว
    และสแกนทั้งไฟล์ว่าไม่มีอักขระควบคุมหลงเหลือ
- `npm run lint` / `npm run build` ของ dashboard และ admin console ผ่าน

### ยังไม่ได้ตรวจ

- หน้า `/setup` บนเบราว์เซอร์จริงทั้งสองแบบ (LIFF บนมือถือ, web บนจอคอม) และบนจอแคบของ web

---

## 2026-09-26 19:40 (+07) — `feature/web-app` (backlog ก้อนที่ 5)

- **backend:** `GET /api/web/transactions` รับ `month/year/category_id/limit/offset` คืน `items/total/totals`
  (outer join — รายการที่ไม่มีหมวดไม่หาย, กรองหมวดแม่รวมลูก), `PATCH` / `DELETE /api/web/transactions/{id}`
  ย้าย/คืนยอดงบตามหมวด-จำนวน-ชนิด-เดือน (ของคนอื่น 400/404), `GET /api/web/transactions/export` CSV มี BOM
- **หน้าเว็บ:** รายการของฉันกรองเดือน/ปี/หมวด + แบ่งหน้า + ยอดรับ/จ่ายของทั้งเดือน, แก้ไข (modal) / ลบ,
  ดาวน์โหลด CSV, loading/error/empty state; หน้าเพิ่มใช้วันที่ตามเวลาเครื่อง และแสดง error ในหน้า
- **login:** ตรวจ OAuth `state`, แลก code ครั้งเดียว, ตั้ง `isOnboarded` จากสถานะจริง (ผู้ใช้ใหม่เห็นทุกขั้น),
  refresh แล้ว token หมดอายุไม่หมุนค้าง, `/login` พาคนที่ login แล้วไปหน้าแรก, logout ล้างข้อมูลในหน่วยความจำ,
  เลิก `console.log` id_token
- **เลิกซ่อนสาย web:** เปิดนอกแอป LINE (ที่ไม่ใช่ลิงก์ LIFF) หรือ `?webapp=true` = สาย web

### ชุดตรวจอัตโนมัติ

- `python scripts/verify_pipeline.py` → **47/47** (เพิ่ม 5 หัวข้อ SQLite: ประวัติ/กรอง/แบ่งหน้า/ยอดรวม,
  แก้แล้วย้ายงบ, ลบแล้วคืนงบ, export CSV, แก้แล้วเวลาเดิมคงอยู่ + CSV กันสูตร Excel + export ตามหมวด)
  — 4 ข้อแรก FAIL ก่อนแก้ตามคาด
- TestClient + SQLite ชั่วคราว: LIFF **33/33**, web **22/22** (เพิ่ม list เดือนก่อน, PATCH ย้ายงบ,
  PATCH ของคนอื่น/จำนวน 0, export, เดือน 13 → 422, DELETE ของคนอื่น/คืนงบ)
- `npm run lint` / `npm run build` ของ dashboard ผ่าน

### ยังไม่ได้ตรวจ

- LINE Login จริงในเบราว์เซอร์ (`/login` → `/login/callback`) — `LINE_REDIRECT_URI` ของ backend ต้องตรงกับ
  `origin + "/login/callback"` ของแต่ละ environment และต้องลงทะเบียนใน LINE Login channel
- เปิด LIFF จาก LINE PC (ลิงก์ `แก้ไข` ใน Flex) ต้องยังเข้าสาย LIFF

---

## 2026-09-26 19:29 (+07) — `feature/admin-fixes` (backlog ก้อนที่ 4)

- **เข้า console:** Firebase login อย่างเดียวไม่พอแล้ว ต้องผ่าน `/sync` (มีแถว `Administrator` ที่เปิดใช้งาน)
  ไม่ผ่าน = sign out + แสดง `detail` จาก backend; ข้อความ error ตอน login ขึ้นจริง; คนที่ login แล้วเข้า
  `/login` ถูกพาไปหน้าแรก
- **token:** ขอจาก `auth.currentUser.getIdToken()` ทุก request (Firebase refresh ให้เอง) เลิกเก็บใน
  `sessionStorage`; Firebase persistence เป็น session; ลบ `console.log` ที่พิมพ์ credential และ `signUp`
- **backend:** audit log เขียนหลังทำงานเสร็จพร้อม `success`, `/sync` ไม่รับ email จาก body (actor ปลอมไม่ได้),
  401 ไม่แนบข้อความ exception, config ตรวจค่าตาม `value_type` + แก้เป็นค่าว่างได้, Firebase init
  ล้มแล้ว raise `RuntimeError` แทน `HTTPException` ตอน import
- **หน้า config:** store เช็ค `{success:false}`, ช่องแก้ชื่อพิมพ์ได้, modal ปิดเมื่อบันทึกสำเร็จเท่านั้น,
  ฟอร์มสร้างไม่มีช่องซ้อน / boolean ส่ง `"true"` / ล้างฟอร์มเมื่อปิด
- **ผู้ใช้/หมวด/โปรไฟล์:** error จาก backend แสดงทุก store, ปุ่ม "ซ่อมยอดงบ" + กันกดซ้ำ,
  โปรไฟล์บันทึกชื่อ/เบอร์ลง `Administrator`

### ชุดตรวจอัตโนมัติ

- `python scripts/verify_pipeline.py` → **42/42** (เพิ่ม 6 หัวข้อ: audit หลังทำงาน + success,
  ตรวจชนิดค่า config, สร้าง/แก้ config ผิดชนิดถูกปฏิเสธ + ค่าว่างได้, `/sync` ไม่แก้อีเมล,
  401 ไม่แนบ exception, import ตัวพิมพ์ตรงชื่อไฟล์) — 5 หัวข้อแรก FAIL ก่อนแก้ตามคาด
  - หัวข้อ import: ลองเปลี่ยนกลับเป็น `./common/guard/authGuard` → FAIL ชี้ไฟล์ถูกตัว
- `npm run lint` / `npm run build` ของ admin console และ dashboard ผ่าน

### ยังไม่ได้ตรวจ

- login ด้วย Firebase จริง: บัญชีที่ไม่ใช่ admin ต้องเห็นข้อความและเข้าไม่ได้ (manual test A-1, A-6),
  ใช้ console ต่อเนื่องเกิน 1 ชม. ต้องไม่เจอ 401, สร้าง/แก้ config ผ่านหน้าเว็บ (A-4)
- **หลัง deploy admin ที่ login ค้างอยู่จะต้อง login ใหม่หนึ่งครั้ง** (เปลี่ยน persistence เป็น session)

---

## 2026-09-26 19:18 (+07) — `feature/liff-fixes` (backlog ก้อนที่ 3)

- `sync_user_budgets` รวมยอดหมวดลูกขึ้นแม่ + reset หมวดที่ไม่มีรายจ่ายเป็น 0 และเลิกถูกเรียกจากหน้า
  overview (GET ไม่เขียน DB แล้ว) → ซ่อมผ่าน `POST /api/administrator/users/sync-budgets` หรือ
  cron `POST /api/cron/sync-budgets` (เพิ่ม `sync_all_budgets`)
- หน้าแก้ใบเสร็จ: backend คืน `items` (ผลจาก `select_billable_items`) + `grand_total` → ไม่นับ VAT ซ้ำ,
  เตือนเมื่อยอดไม่ตรง, หมวดจาก LLM ถูกจับคู่กับชื่อจริง, ปุ่มลบเห็นบนมือถือ, มีปุ่มยกเลิก
  (`DELETE /api/temp-transaction/{id}`), สถานะกำลังบันทึก, ไม่บันทึกแถว 0 บาท, แสดง error แทนค้าง
- `confirm-bulk` ตอบ 409 เมื่อบันทึกไม่สำเร็จ (เดิม `success: true` เสมอ)
- `/api/categories/parent` ต้องมี token และคืนหมวดส่วนกลาง + หมวดของผู้ใช้
- Flex สรุปรายวันลิงก์ `/summary/daily` + route `/dashboard/:type` พาข้อความเก่าไปหน้าที่ถูก
- Summary: รายรับแสดง `+฿`, จำนวนรายการจริง, วันตามเดือน, ปีย้อนหลัง 5 ปี; Overview มีลิงก์ไป
  สรุป/ตั้งงบ + แสดง error; LIFF บังคับ onboarding ก่อน; ลบ dead code

### ชุดตรวจอัตโนมัติ

- `python scripts/verify_pipeline.py` → **36/36** (เพิ่ม 6 หัวข้อที่ใช้ SQLite ใน memory: sync รวมยอดขึ้นแม่,
  overview อ่านอย่างเดียว, sync_all_budgets, หมวดที่ใช้ได้, มุมมองหน้าแก้ไข, path ใน Flex มี route จริง)
  — รันก่อนแก้ได้ FAIL 6 ข้อตามคาด
- TestClient + SQLite ชั่วคราว: ช่องโหว่/สิทธิ์ LIFF **33/33** (เพิ่ม temp view, ยกเลิก temp,
  categories/parent), web endpoint **14/14**
- `npm run lint` / `npm run build` ของ dashboard ผ่าน

### ยังไม่ได้ตรวจ

- หน้าแก้ใบเสร็จ / summary / overview บนมือถือจริงใน LINE
- **ต้องตั้ง cron** เรียก `POST /api/cron/sync-budgets` (header `X-Cron-Token`) ทุกคืน — หลัง deploy
  ควรเรียกหนึ่งครั้งเพื่อซ่อมยอดที่เพี้ยนจากสูตรเดิม

---

## 2026-09-26 19:05 (+07) — merge `hotfix/liff-auth` เข้า `feature/update-ocr`

- ปิดช่องโหว่ endpoint ของ LIFF ที่เชื่อ `user_id` จาก path/body: ทุก route ต้องมี token และผ่าน
  `ensure_same_user` (ไม่ตรง = 403), temp ต้องเป็นของตัวเองและยังไม่หมดอายุ (404),
  ตั้งงบ/สร้างหมวดได้เฉพาะหมวดส่วนกลางหรือของตัวเอง, LIFF ขอ token ใหม่เองเมื่อได้ 401
- conflict: `model/db_manament.py` ถูกลบบน branch นี้ → ย้าย `get_user_temp_transaction` ไป
  `model/db/transactions.py` และ `can_use_category` ไป `model/db/categories.py`

### ชุดตรวจอัตโนมัติ

- `python scripts/verify_pipeline.py` → **30/30** (เพิ่ม 2 หัวข้อ: ทุก route ของ LIFF ต้องผ่าน
  `get_current_user` ยกเว้น `_LIFF_PUBLIC_ROUTES`, และ `ensure_same_user` ปฏิเสธ user_id ของคนอื่น)
  - ลองลบ `get_current_user` ออกจาก `/api/dashboard/{user_id}` ชั่วคราว → หัวข้อนี้ FAIL ชี้ route ถูกตัว
- สคริปต์ TestClient + SQLite ชั่วคราว (override `get_current_user`, mock push ของ LINE):
  - ช่องโหว่ LIFF **27/27** — ก่อนแก้ (บน master) รันแล้วเห็นช่องโหว่จริง เช่น เขียนทับงบของคนอื่นได้
    และข้อความ LINE ถูกส่งไปหาคนที่ระบุใน body
  - web endpoint เดิม **14/14**
- `npm run lint` / `npm run build` ของ dashboard ผ่าน

### ยังไม่ได้ตรวจ

- **การขอ token ใหม่เมื่อได้ 401 บนมือถือจริง** — เปิด LIFF ใน LINE ค้าง > 1 ชม. แล้วกดใช้งาน ต้องได้หน้าที่
  โหลดใหม่พร้อมข้อมูล ถ้าเห็น "⚠️ เซสชันหมดอายุ" แปลว่า LIFF คืน token เก่าหลัง `liff.logout()`
- ทุก request ของ LIFF เรียก LINE verify API หนึ่งครั้ง — ดู latency หลัง deploy

---

## 2026-09-26 16:39 (+07) — แก้รายรับ/วันที่จากหน้า web ถูกบันทึกเป็นรายจ่ายวันนี้

- `save_transaction()` อ่าน `type` (เฉพาะ `"income"` เท่านั้นที่เป็นรายรับ — LLM ส่ง `expense`/`tax`
  ซึ่งยังเป็นรายจ่าย) และ `date` (ว่าง / อ่านไม่ออก / อนาคต เช่นปี พ.ศ. → ใช้เวลาปัจจุบัน)
- รายรับไม่ตัดงบ และรายจ่ายตัดงบของ **เดือนที่รายการเกิดจริง** แทนเดือนปัจจุบัน
- ตัดรายรับออกจากยอดใช้จ่ายทุกจุด: `undo_transaction`, `sync_user_budgets`,
  `get_daily_usage` / `get_monthly_usage`, สรุปใน dashboard (เพิ่ม field `type` ในรายการ),
  และยอดเงินรายเดือนในหน้า Stats ของ admin

### ชุดตรวจอัตโนมัติ

- `python scripts/verify_pipeline.py` → **28/28** สองรอบติด
- ทดสอบ endpoint ด้วย `TestClient` + SQLite ชั่วคราว ผ่าน **14/14** (5 เคสเดิม + 9 เคสใหม่):
  รายรับเป็น `income` และไม่ตัดงบ, วันที่เดือนก่อนถูกเก็บและตัดงบเดือนก่อน, `type=tax` ยังเป็นรายจ่าย,
  วันที่ `2569-01-01` ถูกแทนด้วยวันนี้, `get_monthly_usage` ไม่รวมรายรับ,
  undo ทั้งชุดคืนงบเฉพาะรายจ่ายและคืนถูกเดือน

### ยังไม่ได้ตรวจ

- หน้า `/add` และหน้ารายการในเบราว์เซอร์จริง, และหน้า overview ของ LIFF หลังมีรายรับในเดือน
- `sync_user_budgets` กับข้อมูลที่มีรายรับ (ทดสอบแค่ผ่านโค้ด ไม่ได้รันเคสนี้)

---

## 2026-09-26 16:32 (+07) — เปิดใช้งานสาย web app ของ dashboard

- `initApp` เลือกสาย web เมื่อ `?webapp=true` หรือเปิดนอกแอป LINE ยกเว้น URL ที่เป็นลิงก์ LIFF
  (`path` / `liff.state` / `liffClientId`) เพื่อไม่ให้ deep link จาก Flex บน LINE PC หลุดไปหน้า web
- 🔒 **แก้ข้อมูลรั่ว:** `GET /api/web/transactions` เดิมคืนรายการของ **ผู้ใช้ทุกคน** —
  ตอนนี้กรองด้วย `sub` จาก token และเรียงวันที่ล่าสุดก่อน

### ชุดตรวจอัตโนมัติ

- `python scripts/verify_pipeline.py` → รอบแรก **27/28** แล้วรันซ้ำอีก 9 รอบได้ **28/28 ทุกรอบ**
  ไม่สามารถจับได้ว่าหัวข้อไหนตกในรอบแรก (ดูแค่บรรทัดสรุป) → มีหัวข้อที่ผลไม่คงที่อยู่ ควรหาต่อ
- `npm run lint` และ `npm run build` ของ dashboard ผ่าน (มีแค่ warning chunk > 500 kB เดิม)
- ทดสอบ endpoint ด้วย FastAPI `TestClient` + SQLite ชั่วคราว (override `get_current_user` /
  `get_session` ไม่แตะ DB จริง) ผ่าน **5/5**:

| เคส | ผล |
|---|---|
| `POST /web/transaction/add` สำเร็จ | `201 {"success": true}` |
| หลังบันทึก `UserBudget.current_spent` | 0 → 60 |
| บันทึกไม่สำเร็จ | `500 {"detail": "ไม่สามารถบันทึกรายการได้"}` |
| `GET /web/transactions` มีรายการของผู้ใช้อื่นใน DB | เห็นเฉพาะของตัวเอง 1 แถว |
| ไม่มี token | `401` |

### ยังไม่ได้ตรวจ

- LINE Login ผ่านเบราว์เซอร์จริง (`/login` → `/login/callback`) — ต้องมีคนกด login ด้วยบัญชี LINE
  และ callback URL `http://localhost:5173/login/callback` ต้องลงทะเบียนไว้ใน LINE Login channel
- เปิด LIFF ในแอป LINE และลิงก์ `แก้ไข` จาก Flex บน LINE PC ว่ายังไปหน้า LIFF ถูก
- พบบั๊กใหม่ (ยังไม่แก้): รายรับ/วันที่ที่กรอกหน้า `/add` ถูกบันทึกเป็นรายจ่ายวันนี้ (ดู CLAUDE.md)

---

## 2026-09-26 15:38 (+07) — แก้บั๊กที่รู้แล้ว 2 ตัว

- `POST /api/web/transaction/add` เปลี่ยนจาก `return HTTPException` เป็นตอบ `201` พร้อม
  `{"success": true}` และ `raise` 500 เมื่อบันทึกไม่สำเร็จ (ปรับ `web.transaction.store.js`
  ให้อ่าน `res.data.success` ตาม)
- `AuthGuard.jsx` ใช้ `loading` / `isAuth` ที่มีอยู่จริงใน store แทน `isLoading` / `user`

### ชุดตรวจอัตโนมัติ

- `python scripts/verify_pipeline.py` → **ผ่าน 28/28 หัวข้อ** (exit 0)
  — บน Windows ต้องตั้ง `PYTHONIOENCODING=utf-8` ไม่งั้นตอน print ภาษาไทยจะพังด้วย `UnicodeEncodeError`
- `npx eslint` ไฟล์ dashboard ที่แก้ทั้ง 2 ไฟล์ผ่าน ไม่มี warning

### ยังไม่ได้ตรวจ

- ยังไม่ได้ยิง endpoint จริง และยังไม่ได้เปิด dashboard ในเบราว์เซอร์ — สาย web app เป็น dead code
  (`isWebApp` ถูก hardcode เป็น `false`) จึงทดสอบผ่าน UI ไม่ได้จนกว่าจะเปิดคืน

---

## 2026-09-06 01:34 (+07) — Admin system (Phase A–D)

**ครอบคลุมคอมมิต** `d5060cb`, `a16b202`, `98194bc` และคอมมิต Phase D

### ชุดตรวจอัตโนมัติ

```
python scripts/verify_pipeline.py
```

ผล: **ผ่าน 28/28 หัวข้อ** (เพิ่มจาก 14 หัวข้อเดิม เป็นของ admin 14 หัวข้อ)

หัวข้อที่เพิ่มในรอบนี้:

| หัวข้อ | ผลที่ได้ |
|---|---|
| สร้าง router ของ admin ได้โดยไม่แตะ DB ตอน startup | ลงทะเบียน 15 route โดยไม่ query DB |
| ทุก route ของ admin ต้องผ่าน `get_current_user` | ป้องกันครบ 15 route |
| route ที่เขียนข้อมูลต้องบังคับบทบาท admin | ตรวจ 9 route ที่เขียนข้อมูล |
| `require_role` ปฏิเสธบทบาทที่ไม่ได้รับอนุญาต | admin ผ่าน / viewer ได้ 403 |
| การกระทำใน admin ถูกบันทึกเป็น audit log | `module=admin_audit` พร้อม actor/action/รายละเอียด |
| `get_system_config_data` เรียกด้วย session อย่างเดียวได้ | signature ถูก และเรียกได้จริง |
| `sync_administrator_profile` ไม่สร้าง admin ใหม่ | ปฏิเสธและไม่เขียน DB |
| `get_current_user` ปฏิเสธ admin ที่ถูกปิดใช้งาน | ตอบ 403 Forbidden |
| `clear_config_cache` ถูกเรียกหลังเขียน DB | `write -> clear_cache` |
| update/create config คืน error แทนที่จะพังเมื่อชื่อซ้ำ | คืน `success=False` พร้อมข้อความไทย |
| `get_system_status` ไม่ล้มแม้ DB และ LINE API ใช้ไม่ได้ | รายงานสถานะครบโดยไม่ล้ม |
| `feature_enabled` ค่าเริ่มต้นเป็นเปิดเสมอ | ไม่มี config = เปิด / false = ปิด |
| ปิดสวิตช์ OCR แล้ว webhook ต้องไม่ประมวลผลรูป | ปิด = ไม่เรียก handler + แจ้งผู้ใช้ |
| ปิดสวิตช์ข้อความแล้ว webhook ต้องไม่ประมวลผลข้อความ | ปิด = ไม่เรียก handler + แจ้งผู้ใช้ |

> หัวข้อ **"ทุก route ของ admin ต้องผ่าน get_current_user"** คือตัวที่กันไม่ให้ช่องโหว่แบบ
> `POST /sync` ที่ไม่มี auth กลับมาอีกโดยไม่มีใครสังเกต — ไล่ dependency ทั้งต้นไม้จึงรองรับ
> ทั้ง `get_current_user` ตรงๆ และที่ถูกห่อด้วย `require_role()`

### ฝั่ง frontend

- `npm run lint` ของ admin console ผ่าน (ไม่มี warning)
- `npm run build` ผ่าน — 1,815 modules, bundle 446 kB (gzip 136 kB)

### ยังไม่ได้ตรวจ

เคสที่ต้องใช้ Firebase จริง / LINE จริง / เบราว์เซอร์จริง ทั้งหมดอยู่ใน
[manual_test.md](manual_test.md) หมวด Phase A–D **ยังไม่ได้ลงมือทดสอบ** โดยเฉพาะ:

- ช่องโหว่ยกระดับสิทธิ์ (A-1) — ควรยิง curl ยืนยันว่าได้ 403 จริง
- โหลดหน้าแรกของ console (A-3) — จุดที่เคยพังสนิท
- viewer ถูกปฏิเสธเมื่อกดแก้ข้อมูล (D-1)

---

## 2026-09-06 00:09 (+07) — OCR pipeline + กติกาการบันทึกยอด

**ครอบคลุมคอมมิต** `cd7aaf7`, `6c7ac1c`, `aea7d2b` (ทำงานช่วง 2026-09-05 22:49 – 23:02)

### 1. ชุดตรวจอัตโนมัติแบบออฟไลน์

```
python scripts/verify_pipeline.py
```

ผล: **ผ่าน 14/14 หัวข้อ** (exit code 0)

| หัวข้อ | ผลที่ได้ |
|---|---|
| `pre_process_image_file` หมุนรูปตาม EXIF | `(900, 400)` → `(400, 900)` |
| `pre_process_image_file` โหมด vlm/legacy | `vlm=RGB`, `legacy=L` |
| `should_split_image` แบ่งเฉพาะรูปยาวผิดปกติ | ยาว (aspect 4.0) = แบ่ง, ปกติ (1.5) = ไม่แบ่ง |
| `split_image_into_text_blocks` ไม่ทำข้อความหาย | 5 ชิ้น, เก็บข้อความ 100%, 26 ms |
| `_join_chunk_texts` ตัดบรรทัดซ้ำตรงรอยต่อ | ซ้ำถูกตัด / ไม่ซ้ำต่อครบ |
| `looks_like_money_document` | สลิป-ใบเสร็จผ่าน, ข้อความทั่วไปไม่ผ่าน |
| `select_billable_items` | ผ่าน 6 รูปแบบใบเสร็จ |
| บิลที่ผู้ใช้เห็น = ยอดที่บันทึก | ใบแยก VAT ฿269.00 / ใบรวม VAT ฿110.00 |
| `resolve_confirmation` | ผ่าน 6 สถานการณ์ |
| ข้อความทั่วไปตอบคำแนะนำ ไม่ใช่ error | ตอบคำแนะนำวิธีจด |
| bypass ON + ยอดไม่ลงตัว (ข้อความ) | ไม่บันทึก + เตือน + รอยืนยัน |
| bypass ON + ยอดลงตัว (ข้อความ) | บันทึกทันที พร้อม `grand_total` |
| bypass ON + ยอดไม่ลงตัว (รูป) | ไม่บันทึก + เตือน + รอยืนยัน |
| bypass ON + ยอดลงตัว (รูป) | บันทึกทันที + ผูก `attachment_id` |

### 2. วัดคุณภาพการอ่านใบเสร็จจริง (ยิง Typhoon API)

```
python scripts/ocr_bench.py --images uploads --labels bench_labels.json \
    --variants vlm --stage full --user-id Uca724fb6c9bffd7d8606e754e160eac3
```

ชุดข้อมูล: ใบเสร็จ/สลิปจริงจาก `uploads/` **6 ใบ** ที่ label ยอดจริงไว้ใน `bench_labels.json`
(เป็นรูปถ่ายจริง มีทั้งสลิปโอนเงินและใบเสร็จ POS ที่ถือถ่ายเอียงบนโต๊ะ)

| metric | ก่อนแก้ | หลังแก้ |
|---|---|---|
| `ocr_ok` | 100% (6/6) | 100% (6/6) |
| `total_hit` — OCR อ่านยอดจริงเจอ | 100% (6/6) | 100% (6/6) |
| `total_exact` — LLM สกัด `grand_total` ถูก | 100% (6/6) | 100% (6/6) |
| **`saved_match` — ยอดที่ตัดจากงบถูก** | **67% (4/6)** | **100% (6/6)** |
| p50 latency | 6,380 ms | 5,424 ms |

รายใบหลังแก้ (ทุกใบ `total_matched=True`, ผ่านด่าน `looks_like_money_document` หมด):

```
เฉลย 1,500.00 → ตัดจากงบ 1,500.00   เลือก 1/2 รายการ
เฉลย 2,800.00 → ตัดจากงบ 2,800.00   เลือก 1/2 รายการ
เฉลย   269.00 → ตัดจากงบ   269.00   เลือก 4/4 รายการ   (ใบแยก VAT: บวกเพิ่ม)
เฉลย   110.00 → ตัดจากงบ   110.00   เลือก 1/2 รายการ   (ใบรวม VAT: ไม่บวกซ้ำ)
เฉลย   199.00 → ตัดจากงบ   199.45   เลือก 4/4 รายการ   (ต่าง 0.45 อยู่ในเกณฑ์ ±1 บาท)
เฉลย    45.00 → ตัดจากงบ    45.00   เลือก 1/2 รายการ
```

### 3. ตรวจโครงสร้างหลังแยกไฟล์ `model/db/`

- เทียบ `inspect.getsource()` ของ manager ทั้ง 6 คลาส + `select_billable_items` + `_amount_of`
  ระหว่างโมดูลเดิมกับโมดูลใหม่ → **ตรงกันทุกตัวอักษร** ไม่มีโค้ดตกหล่นหรือถูกแก้ระหว่างย้าย
- `python -m py_compile` ผ่านทุกไฟล์ที่แก้
- `import index` ผ่าน (ยืนยันว่าไม่มี circular import จากการย้าย `select_billable_items`)
- ไล่ import ทุก route: `api_liff_v1`, `api_cron_v1`, `api_administrator_v1` ผ่านหมด
- `grep` ยืนยันไม่เหลือ reference ถึง `model.db_manament` ทั้งในโค้ดและเอกสาร

### 4. สแกนหาตัวแปรที่ใช้ก่อนถูก assign

สแกน AST ทุกฟังก์ชันใน `helper/webhook_helper.py` → ไม่เหลือจุดที่ใช้ตัวแปรก่อน assign
(ก่อนหน้านี้มี 3 จุด: `quick_reply` 2 จุด และ `result` 1 จุด)

### ยังไม่ได้ตรวจ

- **ยังไม่ได้ยิงผ่าน LINE chat จริง** — เคสที่ควรลองก่อน merge:
  1. ส่งรูปใบเสร็จที่มีบรรทัด VAT แยก ตอนเปิดโหมดบันทึกด่วน → ต้องบันทึกทันที และยอดต้องรวม VAT
  2. ส่งรูปที่ AI อ่านยอดเพี้ยน → ต้องได้ข้อความเตือน + บิลให้กดยืนยัน ไม่ใช่บันทึกทันที
  3. พิมพ์ข้อความทั่วไปที่ไม่ใช่รายการ → ต้องได้คำแนะนำวิธีจด ไม่ใช่ "เกิดข้อผิดพลาด"
- ชุดข้อมูลวัดผลมีแค่ 6 ใบ ใน `uploads/` ยังมีอีก ~30 ใบที่ยัง label ไม่ครบ
- ยังไม่ได้ทดสอบเส้นทาง postback (ยืนยัน/ยกเลิก/undo) และเส้นทางแก้ผ่าน LIFF
