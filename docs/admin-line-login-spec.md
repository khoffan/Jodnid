# Spec: ย้าย admin console ไป LINE Login + session ของเราเอง

อ้างอิงแผน: [admin-line-login-plan.md](admin-line-login-plan.md) (ตัดสินใจครบแล้ว 2026-12-16)
เขียนเมื่อ 2026-12-16 — spec นี้บอก "แก้ไฟล์ไหน เป็นอะไร ตรวจยังไง" ของแต่ละขั้น
ขั้นละ 1 branch / 1 PR และ deploy ทีละขั้น

## ส่วนที่ spec ปรับจากแผน (เจอตอนอ่านโค้ด)

| เรื่อง | แผน | spec | เหตุผล |
|---|---|---|---|
| redirect URI ของ admin | env ใหม่ `ADMIN_LINE_REDIRECT_URI` | ใช้ `f"{settings.ADMIN_URL}/login/callback"` | `ADMIN_URL` มีอยู่แล้ว (CORS ใช้อยู่) และหน้าเว็บสร้าง redirect จาก `window.location.origin` แบบเดียวกัน ทำให้ลด env ได้หนึ่งตัวและไม่มีโอกาสตั้งค่าไม่ตรงกัน |
| Origin ที่ยอมรับ (กัน CSRF) | "โดเมนของ admin" | `settings.ADMIN_URL` | ใช้ค่าเดียวกับข้อบน |
| คอลัมน์ `uid` | ลบในขั้น 3 | ทำเป็น **nullable ตั้งแต่ขั้น 1** แล้วลบในขั้น 3 | ตอนนี้เป็น NOT NULL ถ้าไม่ปรับ `seed_admin.py --line-user-id` จะสร้าง admin คนใหม่ที่ไม่มี Firebase ไม่ได้ |
| `user_id` ใน log ของ admin | ไม่ได้พูดถึง | เปลี่ยนจาก `user.uid` เป็น `user.id` ตั้งแต่ขั้น 1 | มี 6 จุดที่ใช้ `user.uid` ([api_administrator_v1.py](../routes/api_administrator_v1.py), [auth.py](../middleware/auth.py)) ถ้าไม่เปลี่ยน ขั้น 3 จะพัง |
| `role` ใน response | ไม่ได้พูดถึง | `/me` ใส่ `role` (ชื่อ) ลงไปด้วย | `/sync` ตอนนี้คืน `admin.dict()` ซึ่งไม่มี property `role` ทำให้ป้าย ROLE ในหน้าโปรไฟล์ไม่เคยขึ้น |

## ขั้น 1 — Backend รองรับทั้ง Firebase และ LINE

branch `feat/admin-line-auth-backend` · ไม่มีอะไรเปลี่ยนสำหรับ admin console ตัวที่ใช้อยู่

### Config

- [core/config_settings.py](../core/config_settings.py): เพิ่ม `LINE_CHANNEL_ID_ADMIN: Optional[str] = None`,
  `LINE_CHANNEL_SECRET_ADMIN: Optional[str] = None` (เป็น Optional เพื่อให้ deploy ได้ก่อนตั้งค่า ระหว่างนั้น
  `POST /auth/line` ตอบ 503 "ยังไม่ได้ตั้งค่า LINE Login ของ admin")
- [.env.example](../.env.example): เพิ่มสองบรรทัดนั้นพร้อม comment ภาษาไทย

### Model + Alembic (revision เดียว, `git add -f`)

[model/models.py](../model/models.py):

```python
class Administrator(...):
    uid: Optional[str] = Field(default=None, index=True, unique=True)       # เดิม NOT NULL
    line_user_id: Optional[str] = Field(default=None, index=True, unique=True)  # ใหม่
    email: Optional[str] = Field(default=None, index=True, unique=True)     # เดิม NOT NULL

class AdminSession(SQLModel, table=True):
    token_hash: str = Field(primary_key=True)
    admin_id: str = Field(foreign_key="administrator.id", index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    expires_at: datetime
```

- `AdminSession` ไม่มี `user_id` จึงไม่ต้องเพิ่มใน `delete_user_account()`
- downgrade: drop `adminsession`, drop `line_user_id`, และคืน `NOT NULL` ให้ `uid`/`email` (ล้มถ้ามีแถวที่เป็น null อยู่แล้ว ซึ่งยอมรับได้)

### DB layer — `DBManagerAdmin` ([model/db/admin.py](../model/db/admin.py))

ใช้ `_hash_token` จาก [model/db/users.py](../model/db/users.py) (import ตรง ไม่ต้องเขียนใหม่) และ `secrets.token_urlsafe(32)`

| ฟังก์ชัน | ทำอะไร |
|---|---|
| `get_admin_by_line_user_id(session, line_user_id) -> Administrator \| None` | โหลด `role_data` มาด้วย (`selectinload`) |
| `create_admin_session(session, admin_id) -> str` | สร้างแถวอายุ `ADMIN_SESSION_DAYS = 7` แล้วคืน token จริง (DB เก็บเฉพาะ hash) |
| `get_admin_by_session(session, token) -> Administrator \| None` | หาแถว ถ้าหมดอายุให้ลบแล้วคืน None (แบบเดียวกับ `get_web_session_user`) พร้อม `role_data` |
| `delete_admin_session(session, token) -> None` | ลบถ้ามี |
| `update_admin_line_profile(session, admin, name, picture) -> None` | เขียน `name`/`profile` จาก LINE ถ้ามีค่า + `updated_at` **ไม่สร้างแถวใหม่** |

### `middleware/line_auth.py`

- `exchange_code_for_tokens(code, channel_id, channel_secret, redirect_uri)`: ผู้เรียกส่งค่ามาเอง
  - `POST /api/user` ใน [api_liff_v1.py](../routes/api_liff_v1.py) ย้ายการเลือก channel ตาม `TEST_MODE` มาไว้ฝั่งผู้เรียก
- `exchange_code_for_tokens` และ `verify_id_token_with_line`:
  - ใช้ `httpx.Client(timeout=10)`
  - ดัก `httpx.HTTPError` แล้วตอบ 502 `"เชื่อมต่อ LINE ไม่ได้ กรุณาลองใหม่อีกครั้ง"`

### `middleware/auth.py`

- `ADMIN_SESSION_COOKIE = "jodnid_admin_session"`
- `get_current_user(request, credentials=Security(HTTPBearer(auto_error=False)), session=Depends(get_session))`:
  1. มี cookie: ใช้ `get_admin_by_session` ไม่พบหรือหมดอายุให้ตอบ 401 `"เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่"`
  2. ไม่มี cookie แต่มี bearer: ใช้ทาง Firebase เดิม (**ขั้น 3 ลบ**)
  3. ไม่มีทั้งคู่: 401
  - ตรวจ `is_active` (403 `"บัญชีผู้ดูแลนี้ถูกปิดใช้งาน"` ข้อความต้องตรงกับ `DISABLED_DETAIL` ฝั่งหน้าเว็บ) จุดเดียว ใช้ร่วมทั้งสองทาง
- `require_admin_origin(request)`:
  - ใช้เป็น dependency ระดับ router ใน `AdministratorAPIs` (`APIRouter(..., dependencies=[Depends(require_admin_origin)])`)
  - method ที่ไม่ใช่ GET/HEAD/OPTIONS ต้องมี header `Origin` ตรงกับ `settings.ADMIN_URL` (ตัด `/` ท้าย) ไม่ตรงหรือไม่มี Origin ให้ตอบ 403 `"คำขอไม่ได้มาจาก admin console"`
  - ครอบทุก route รวม `/auth/line` และ `/logout` จึงไม่ต้องจำใส่ทีละ route

### Routes — `AdministratorAPIs` ([api_administrator_v1.py](../routes/api_administrator_v1.py))

| route | dependency | พฤติกรรม |
|---|---|---|
| `POST /auth/line` body `{code}` (`LineLoginRequest` เดิม) | ไม่มี (เป็นทางเข้า) + origin check ของ router | ดูลำดับขั้นด้านล่าง |
| `GET /me` | `get_current_user` | คืน `{"success": True, "data": {id, name, email, profile, line_user_id, is_active, role}}` |
| `POST /logout` | ไม่มี | ลบ session ถ้ามี cookie แล้ว `delete_cookie(..., path="/api/administrator")` คืน `{"success": True}` |
| `POST /sync` | เดิม | คงไว้ให้หน้าเว็บ Firebase ใช้ต่อ (**ขั้น 3 ลบ**) |

ลำดับขั้นของ `POST /auth/line`:

1. แลก token กับ channel ของ admin โดยใช้ redirect `f"{settings.ADMIN_URL}/login/callback"`
2. ตรวจ id_token กับ `LINE_CHANNEL_ID_ADMIN`
3. หาแถวจาก `sub` ถ้าไม่พบให้ log `admin_auth` แล้วตอบ 401 `"บัญชี LINE นี้ไม่มีสิทธิ์เข้าใช้งาน console"`
4. ถ้า `is_active` เป็น false ให้ log แล้วตอบ 403 (ข้อความ disabled เดิม)
5. ผ่านแล้ว: `update_admin_line_profile`, `create_admin_session` และ set cookie:
   - `httponly=True`
   - `secure=not settings.TEST_MODE`
   - `samesite="lax"`
   - `path="/api/administrator"`
   - `max_age=7 วัน`
6. คืนข้อมูลแบบเดียวกับ `/me`

**เมื่อไม่ผ่าน ห้าม set cookie** และห้าม log `code`/`id_token` (log ได้แค่ status + `sub`)

### แก้ของเดิมให้รองรับ `uid`/`email` ว่าง

- `user_id=user.uid` ให้เปลี่ยนเป็น `user_id=user.id` ทุกจุดใน route ของ admin และใน `middleware/auth.py`
- `audit_log`: actor เป็น `user.email or user.name or user.line_user_id` (ทั้งใน `message` และ `payload.actor`)

### `scripts/seed_admin.py`

- เพิ่ม `--line-user-id`:
  - ถ้าส่งมาพร้อม `--email` หรือ `--uid` ของแถวเดิม จะผูกเข้ากับแถวนั้น
  - ถ้าส่งมาตัวเดียว จะหาแถวจาก `line_user_id` ไม่พบก็สร้างใหม่ (`uid=None`, ต้องมี `--role`)
- `--list` เพิ่มคอลัมน์ `line_user_id` และรองรับ `email` ที่เป็น None
- ทางของ Firebase (`--uid`, `--reset-password`) ยังอยู่

### `scripts/verify_pipeline.py` (หัวข้อใหม่ ใช้ fake session/monkeypatch แบบหัวข้อเดิม ไม่ต่อ DB/LINE)

1. `POST /auth/line` กับ `sub` ที่ไม่อยู่ใน `Administrator` ได้ 401 และ response ไม่มี `Set-Cookie`
2. admin ที่ `is_active=False` ได้ 403 และไม่มี `Set-Cookie` และ `create_admin_session` ไม่ถูกเรียก
3. `get_current_user` ของ admin ไม่อ่าน cookie `jodnid_session` และ `get_current_user` ของผู้ใช้ไม่อ่าน `jodnid_admin_session` (ส่ง cookie ผิดชื่อแล้วต้องได้ 401 ทั้งสองทาง)
4. session ที่หมดอายุ, ไม่มีใน DB หรือปลอม ได้ 401 และ `create_admin_session` เก็บ hash ไม่ใช่ token ที่คืน
5. PATCH ที่ `Origin` ไม่ตรงหรือไม่มี Origin ได้ 403 ส่วน GET ที่ไม่มี Origin ผ่านด่านนี้
6. cookie ของ `/auth/line` มี `HttpOnly`, `SameSite=lax`, `Path=/api/administrator`
7. ปรับหัวข้อ "get_current_user ปฏิเสธ admin ที่ถูกปิดใช้งาน" ให้ครอบทั้งทาง cookie และ bearer
8. หัวข้อเดิม (ทุก route ของ admin มี `get_current_user`, write ใช้ `require_role` + `audit_log`) ต้องผ่าน
   - `/auth/line` กับ `/logout` ต้องเข้ารายการยกเว้นของหัวข้อแรก และใส่เหตุผลกำกับ

### Deploy ขั้น 1 (เจ้าของโปรเจกต์)

1. สร้าง LINE Login channel ของ admin (Developing + เพิ่มตัวเองเป็น Tester)
   - Callback: `https://<admin domain>/login/callback` และ `http://localhost:5000/login/callback`
2. `alembic upgrade head` บน prod **ก่อน push** (ตาม deploy-setup)
3. ตั้ง `LINE_CHANNEL_ID_ADMIN` / `LINE_CHANNEL_SECRET_ADMIN` บน Render แล้ว push
4. เช็ค `/api/health` ว่า commit ตรง
5. `python scripts/seed_admin.py --email <อีเมลเดิม> --line-user-id <Uxxxx>` (หา id ได้ที่ Basic settings → Your user ID)

**ผ่านเมื่อ:**
- `verify_pipeline.py` ผ่านครบและบันทึกลง [verification-log.md](verification-log.md)
- admin console เดิม (Firebase) ยังใช้งานได้ทุกหน้า
- `curl -X POST .../api/administrator/auth/line` โดยไม่มี Origin ได้ 403

**ย้อนกลับ:** revert commit ได้ทันที คอลัมน์และตารางใหม่ไม่มีใครอ่าน จึงไม่ต้อง downgrade

## ขั้น 2 — สลับ admin console ไปใช้ LINE

branch `feat/admin-line-auth-web` · แก้เฉพาะ [web/admin-jodnid/](../web/admin-jodnid/)

| ไฟล์ | เปลี่ยนเป็น |
|---|---|
| `vercel.json` | เพิ่ม rewrite `/api/(.*)` ไป `https://jodnid.onrender.com/api/$1` **ก่อน** SPA rewrite (ลอกจาก `web/dashboard/vercel.json`) |
| `.env.example` / Vercel env | เพิ่ม `VITE_LINE_CHANNEL_ID_ADMIN` (channel id ไม่ใช่ความลับ) และตั้ง `VITE_API_BASE_URL` เป็นค่าว่างบน production; ลบ `VITE_FIREBASE_*` |
| `common/lib/api.js` | `withCredentials: true` + ลบ request interceptor ของ Firebase; ใน response interceptor เปลี่ยน `auth.currentUser` เป็น "มี user ใน store" (`useAuthStore.getState().user` ผ่าน handler ที่ลงทะเบียนไว้ เหมือน `setOnAuthLost`) และไม่พาออกเมื่อ URL เป็น `/me` หรือ `/auth/line` (แทน `/sync`) |
| `features/authentication/store/auth.store.js` | `loadMe()` เรียก `GET /me` ตอนเปิดแอป: 200 ตั้ง `user`, 401/403 ตั้ง `user=null` แบบเงียบ, error อื่นแสดงว่า "เชื่อมต่อระบบไม่ได้"; `startLogin()` สุ่ม `crypto.randomUUID()` เก็บใน `sessionStorage` แล้วพาไปหน้า authorize (`scope=profile%20openid`, redirect = `window.location.origin + "/login/callback"`); `completeLogin(code, state)` เทียบ state แล้วลบทิ้ง จากนั้น `POST /auth/line` แล้วตั้ง `user` (ไม่ผ่านให้ตั้ง `authError` จาก `errorMessage`); `signOut()` เรียก `POST /logout` แล้วล้าง `user` |
| `App.jsx` | ลบ `onAuthStateChanged` แล้วเรียก `loadMe()` ครั้งเดียวใน effect; เพิ่ม `<Route path="/login/callback" element={<LoginCallbackPage />} />` นอก `AuthGuard` |
| `features/authentication/pages/LoginPage.jsx` | เหลือปุ่ม "Sign in with LINE" ปุ่มเดียว + แสดง `authError` |
| `features/authentication/pages/LoginCallbackPage.jsx` (ใหม่) | อ่าน `code`/`state` จาก URL แล้วเรียก `completeLogin` ครั้งเดียว (กัน StrictMode ยิงซ้ำด้วย ref) ผ่านแล้วไป `/` ไม่ผ่านไป `/login` |
| `features/profile/pages/ProfilePage.jsx` | แสดงอย่างเดียว: รูป, ชื่อ, `role`, ปุ่ม sign out — ลบฟอร์มชื่อ/เบอร์/รหัสผ่าน |
| `common/config/config.js` | ลบ `firebase` |
| ลบ | `common/firebase/firebase_config.js`, `npm uninstall firebase` |

**ผ่านเมื่อ:**
- `npm run build` และ `npm run lint` ผ่าน
- บน production:
  1. login ด้วย LINE ของตัวเองแล้วเข้าได้
  2. reload แล้วยังอยู่ในระบบ
  3. toggle config หนึ่งตัวได้ เพื่อพิสูจน์ว่า Vercel ส่ง `Origin` ต่อให้ Render จริง และ audit log ขึ้น actor
  4. ใช้บัญชี LINE อื่นแล้วโดนปฏิเสธ คาดว่าจะโดนตั้งแต่หน้า LINE เพราะ channel เป็น Developing
  5. `seed_admin.py --deactivate` แล้ว request ถัดไปพาออกพร้อมข้อความไทย
  6. ใช้ role viewer แล้วกดแก้ได้ 403 แต่ไม่โดนพาออก
  7. logout แล้ว cookie หายและ `/me` ได้ 401

**ย้อนกลับ:** revert เฉพาะ PR นี้ เพราะ backend ยังรับ Firebase อยู่

## ขั้น 3 — เก็บกวาด Firebase

> แบ่งเป็น 2 รอบ (2026-12-16): **3a ลบโค้ด** (ทำแล้ว — ย้อนได้ด้วย git revert, ไม่มี migration) และ
> **3b** = migration ลบ `uid`/`phone` + ลบ `FIREBASE_ACCOUNT_KEY` บน Render + ลบ Firebase project
> (ย้อนไม่ได้ — รอให้ 3a นิ่งก่อน)
> 3b โค้ด: migration `f3a9c1e5b7d2` (2026-12-27) — `FIREBASE_ACCOUNT_KEY` บน Render และ Firebase project ลบเองที่ dashboard

branch `chore/remove-firebase` · ทำหลังขั้น 2 ใช้งานจริงแล้วอย่างน้อย 1–2 วัน

- `middleware/auth.py`:
  - ลบ import `firebase_admin`, การ initialize, `HTTPBearer` และทาง bearer
  - `get_current_user` เหลือรับแค่ `request` + `session`
- `routes/api_administrator_v1.py`: ลบ `POST /sync`
- `model/db/admin.py`: ลบ `sync_administrator_profile`
- `verify_pipeline.py`: ลบหัวข้อ `sync_administrator_profile ไม่สร้าง admin ใหม่...` และส่วน bearer ของหัวข้อ disabled
- `model/models.py` + Alembic: drop `uid`, drop `phone`
- `scripts/seed_admin.py`: ลบ `--uid`, `--reset-password`, `prompt_password`, `resolve_firebase_uid` และ import Firebase
  - `--line-user-id` กลายเป็นตัวระบุหลัก ส่วน `--email`/`--name` เป็นป้ายชื่อ
- `requirements.txt`: ลบ `firebase-admin`
- `core/config_settings.py` + `.env.example`: ลบ `FIREBASE_ACCOUNT_KEY`
- [CLAUDE.md](../CLAUDE.md):
  - ตาราง path (admin "Firebase Auth" เปลี่ยนเป็น "LINE Login")
  - ส่วน Auth ของ JS ("admin ใช้ Firebase ID token...")
  - Environment ("Admin — Firebase token + uid") ให้เป็นภาษาของ cookie `jodnid_admin_session`
  - ลบ `FIREBASE_ACCOUNT_KEY` ออกจากรายการห้าม log
- ปิดแผน: ย้าย [admin-line-login-plan.md](admin-line-login-plan.md) กับไฟล์นี้ไปหมายเหตุว่า "ทำแล้ว" หรือลบทิ้ง

**Deploy ขั้น 3 (เจ้าของโปรเจกต์):**
1. `alembic upgrade head` บน prod ก่อน push
2. push แล้วตรวจ `/api/health`
3. ลบ `FIREBASE_ACCOUNT_KEY` บน Render
4. ลบ Firebase project

**ผ่านเมื่อ:**
- `verify_pipeline.py` ผ่าน
- `grep -ri firebase` ทั้งรีโปเหลือแค่ใน docs และ migration เก่า
- ไล่เช็คขั้น 2 บน production ซ้ำได้ครบ

**ย้อนกลับ:** ขั้นนี้ย้อนยาก เพราะคอลัมน์ `uid` ถูกลบและ project ถูกลบ จึงต้องรอให้ขั้น 2 นิ่งก่อน

## นอกขอบเขต

- rate limit ของ `/auth/line`: channel ที่เป็น Developing กันคนนอกไว้ตั้งแต่หน้า LINE แล้ว
- หน้าจัดการ admin ใน console: การเพิ่ม admin ยังทำผ่าน `seed_admin.py` เท่านั้น
- ลบ session ที่หมดอายุแบบเป็นรอบ: ตอนนี้ลบเมื่อมีคนใช้ ไม่มี cron
