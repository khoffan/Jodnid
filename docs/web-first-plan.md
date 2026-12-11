# แผนย้ายจาก LINE bot ไปเว็บ (web-first)

**เป้าหมาย:** ปิด LINE bot (Messaging API) โดยให้เว็บทำได้ทุกอย่างที่ bot ทำ แล้วทำได้ดีกว่า
**ตัดสินใจแล้ว (2026-12-07):** เก็บ **LINE Login** ไว้ → `line_user_id` ยังเป็นตัวตนของผู้ใช้ ไม่ต้องย้ายข้อมูล
**Branch:** `feature/web-first` (แตกจาก master หลัง merge `feature/dashboard-redesign-b`)

สถานะ: ✅ เสร็จ · 🟡 บางส่วน · ⬜ ยังไม่เริ่ม

| ขั้น | เรื่อง | สถานะ |
|---|---|---|
| 0 | พื้นฐานเว็บ: login, รายการ, จดรายการ | ✅ |
| 1 | จดจากรูปสลิป/ใบเสร็จบนเว็บ | ✅ |
| 2 | หน้าภาพรวม / งบ / สรุป บนเว็บ | ✅ |
| 3 | PWA: ติดตั้งเป็นแอป + แชร์รูปเข้าแอป | ✅ (เหลือทดสอบเครื่องจริง + ตั้งโดเมน) |
| 4 | แจ้งเตือนผ่าน Web Push แทน LINE push | ✅ (เหลือตั้ง VAPID บน server + ทดสอบเครื่องจริง) |
| 5 | ย้ายผู้ใช้แล้วปิด bot | 🟡 โค้ดพร้อม เหลืองานใน LINE console |
| 6 | ฟีเจอร์ที่เหนือกว่า LINE | ⬜ |

---

## ขั้น 0 — พื้นฐานเว็บ ✅

- ✅ Login ด้วย LINE Login (`web_auth.store.js`, `/login/callback`)
- ✅ รายการของฉัน: ดู/แก้/ลบ/export CSV ปรับ `current_spent` ให้ตรง
- ✅ ตั้งงบครั้งแรก (`WebOnboarding`)
- ✅ หน้าจดรายการ: บันทึกทันที + เลิกทำ (`/web/transaction/add`, `/web/transaction/undo`)
- ✅ ช่องพิมพ์เร็วใช้ LLM ตัวเดียวกับ LINE แยกรายการ + เลือกหมวด (`/web/transaction/parse`)
- ✅ หน้าตาแบบ B, หน้าโหลดแยกตามขนาดจอ, ใช้บนมือถือได้
- ✅ สคริปต์ seed ข้อมูลจริงมาทดสอบในเครื่อง (`scripts/seed_from_prod.py`)
- 🟡 ยังไม่ได้ทดสอบบนมือถือจริง (IME ไทย, iOS Safari) และยังไม่ได้ยิงผ่าน uvicorn + LINE Login จริง

## ขั้น 1 — จดจากรูปสลิป/ใบเสร็จ ✅

- ✅ `POST /api/web/transaction/scan` ใช้ pipeline OCR เดิม ยังไม่บันทึกรายการ จำกัด 10 MB
- ✅ หน้าตรวจก่อนบันทึก (แก้ชื่อ/ยอด/หมวด/วันที่, ลบรายการ, ส่วนลดแยก, เตือนยอดไม่ลงตัว)
- ✅ บันทึกผ่าน `/web/transaction/add` + ผูกรูป (ตรวจเจ้าของ) + เลิกทำได้
- ✅ หัวข้อใน `verify_pipeline.py`
- ⬜ รูปที่สแกนแล้วกดยกเลิกยังค้างใน storage (เหมือนฝั่ง LINE)
- ⬜ OCR บางรอบช้า ~85 วินาที — ตรวจ timeout ของ host ก่อน deploy ถ้าไม่พอให้เปลี่ยนเป็น job + poll

## ขั้น 2 — ภาพรวม / งบ / สรุป บนเว็บ ✅

- ✅ route `/overview`, `/summary/:type` และเมนูใน `WebNavbar`
- ✅ การ์ดคาดการณ์สิ้นเดือน (`GET /api/forecast`)
- ✅ แก้งบรายเดือนและเพิ่มหมวด — หน้า `/setup` เดิมทำได้อยู่แล้ว
- ✅ แจ้ง "งบเกินแล้ว" หลังบันทึก
- ✅ แก้ CLAUDE.md
- ⬜ จอคอมยังเป็นคอลัมน์เดียวกลางจอ ไม่ได้ออกแบบ layout ใหม่
- ⬜ ลบ/เปลี่ยนชื่อหมวดของตัวเองยังไม่มี

## ขั้น 3 — PWA ✅

- ✅ `manifest.webmanifest` + ไอคอน 192/512
- ✅ `sw.js` เขียนเอง ไม่เพิ่ม dependency ไม่ cache API
- ✅ `share_target` (Android/Chrome) และล้างรูปค้างตอน logout
- ✅ คำแนะนำติดตั้งบน iOS
- ✅ session ของเราเอง: cookie `jodnid_session` HttpOnly, SameSite=Lax, อายุ 30 วัน, ตาราง `websession`
  (เก็บแค่ hash), `GET /api/user/me`, `POST /api/user/logout` — LIFF ยังใช้ Bearer เดิม
- ⬜ **deploy: หน้าเว็บกับ API ต้องอยู่ site เดียวกัน** (เช่น `app.x.com` + `api.x.com` หรือ rewrite `/api`
  ใน `vercel.json`) ไม่งั้นเบราว์เซอร์ไม่ส่ง cookie → กลับไปใช้ id_token ~1 ชม. แบบเดิม
- ✅ เปิดตอนเน็ตหลุด: หน้า "📡 ไม่มีอินเทอร์เน็ต" + ปุ่มลองใหม่ ไม่เด้งไป login
- ⬜ ทดสอบบนเครื่องจริง โดยเฉพาะ LINE Login ใน PWA ของ iOS

## ขั้น 4 — Web Push แทน LINE push ✅

- ✅ ตาราง `pushsubscription` (Alembic `44a7360dd3c7`) + `DBManagerPush`
- ✅ VAPID ใน `Settings` + `.env.example`, สร้างด้วย `python scripts/gen_vapid_keys.py`
  public key ส่งจาก `GET /api/web/push/key` ไม่ต้องมี `VITE_*`
- ✅ `POST /api/web/push/subscribe|unsubscribe|test` + ปุ่ม "เปิดแจ้งเตือน / ทดลองส่ง" ในเมนู, logout = ยกเลิก push ของเครื่องนั้น
- ✅ `pywebpush==2.5.0` (อนุมัติแล้ว 2026-12-11) ลบ subscription ที่ตอบ 404/410
- ✅ cron ทั้ง 3 ตัวส่งผ่าน `helper/notify.py::notify_user`: มี subscription → Web Push, ไม่มี/ส่งไม่ถึง → LINE
- ✅ SW แสดงแจ้งเตือน + แตะแล้วเปิดหน้าที่เกี่ยวข้อง (`/overview`, `/summary/monthly`)
- ⬜ **ตั้ง `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` บน server production** (ไม่ตั้ง = ส่ง LINE อย่างเดียว)
- ⬜ ทดสอบเครื่องจริง — iOS ได้ push เฉพาะเมื่อติดตั้ง PWA แล้ว (iOS 16.4+)

## ขั้น 5 — ย้ายผู้ใช้แล้วปิด bot 🟡

ตอนนี้ผู้ใช้มีคนเดียว (เจ้าของ) — ยืนยันแล้ว 2026-12-11

- ✅ สวิตช์ `is_web_only_mode` (admin console → Configs → Kill switches): bot ตอบทุก event ด้วย reply
  ลิงก์ `{FRONTEND_URL}/add?webapp=true` ไม่จด ไม่ใช้โควตา push — ค่าเริ่มต้นปิด
  production ต้องรัน `python scripts/seed_config.py` หนึ่งครั้งให้สวิตช์ขึ้นในหน้า admin
- ✅ หน้าสถิติ admin: "จดจากเว็บ X% · LINE Y%" ของเดือนนี้ (`sources_this_month`)
  สแกนบนเว็บบันทึกเป็น `source_type="web_image"` แยกจากรูปที่ส่งใน LINE (`image`)
- ✅ ลิงก์ LIFF เก่า (`?path=/edit-temp/...`) ยังเปิดได้ตราบที่ LIFF app อยู่ใน LINE Login channel — ไม่ต้องแก้
- ⬜ (LINE console) เปลี่ยน rich menu ให้ชี้ไปเว็บ
- ⬜ (LINE console) ปิด webhook / Messaging API — เก็บ LINE Login channel + LIFF ไว้
  เปิด `is_web_only_mode` ก่อนสักพัก แล้วค่อยปิด webhook
- ⬜ `TempTransactions` ที่ค้างยืนยัน — ยืนยัน/ยกเลิกผ่านลิงก์ LIFF เดิมก่อนปิด หรือปล่อยไว้ (ไม่กระทบงบ)

## ขั้น 6 — เหนือกว่า LINE ⬜

ทำหลังขั้น 1–5 เลือกตามที่ผู้ใช้ขอจริง

- ⬜ ค้นหารายการ (ชื่อ/หมวด/ช่วงยอด/ช่วงวัน)
- ⬜ รายการประจำ (ค่าเช่า, ค่ามือถือ) จดให้อัตโนมัติทุกเดือน
- ⬜ จดตอนออฟไลน์แล้วส่งทีหลัง
- ⬜ กราฟเทียบเดือน / แนวโน้มรายหมวด
- ⬜ งบฝั่งรายรับ / เงินออม

---

## กติกาที่ใช้ทุกขั้น

- แตะเส้นทางรับ-จ่ายเมื่อไหร่ → รัน `python scripts/verify_pipeline.py` แล้วบันทึกลง `docs/verification-log.md`
- endpoint ใหม่ทุกตัวใช้ `Depends(get_current_user)` + `ensure_same_user` ไม่เชื่อ user_id จาก body
- เปลี่ยน model → Alembic revision ในคอมมิตเดียวกัน (`git add -f migrations/...`)
- dependency ใหม่ (`vite-plugin-pwa`, `pywebpush`) ต้องขออนุมัติก่อนติดตั้ง
- ลำดับที่แนะนำ: 1 → 2 → 3 → 4 → 5 (ขั้น 1 คือช่องว่างใหญ่สุด ขั้น 5 ทำได้เมื่อ 1–4 ใช้ได้จริงแล้วเท่านั้น)
