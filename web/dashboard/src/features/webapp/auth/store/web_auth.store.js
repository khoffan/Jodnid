import { create } from "zustand";
import api, { setUnauthorizedHandler } from "../../../../common/lib/api";

const testMode = import.meta.env.VITE_TEST_MODE;

const OAUTH_STATE_KEY = "line_oauth_state";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
// คำขอส่งต่อ login เข้า PWA (iOS): { state, claimToken, code, expiresAt } — claimToken ใช้ได้ครั้งเดียว
// และหมดอายุใน 10 นาที ไม่ใช่ session (session อยู่ใน cookie HttpOnly เหมือนเดิม)
const HANDOFF_KEY = "jodnid_login_handoff";
const HANDOFF_PREFIX = "h.";

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

const readHandoff = () => {
  try {
    const h = JSON.parse(localStorage.getItem(HANDOFF_KEY) || "null");
    if (h && Date.now() < h.expiresAt) return h;
  } catch {
    // ค่าเสีย → ถือว่าไม่มี
  }
  localStorage.removeItem(HANDOFF_KEY);
  return null;
};

const lineAuthorizeUrl = (state) => {
  let clientId;
  if (import.meta.env.VITE_ENV === "production") {
    clientId = import.meta.env.VITE_LINE_CHANNEL_ID;
  } else {
    clientId = testMode
      ? import.meta.env.VITE_LINE_CHANNEL_ID_TEST
      : import.meta.env.VITE_LINE_CHANNEL_ID;
  }
  const redirectUri = window.location.origin + "/login/callback";
  return `https://access.line.me/oauth2/v2.1/authorize?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(
    redirectUri,
  )}&state=${encodeURIComponent(state)}&scope=profile%20openid%20email`;
};
// โปรไฟล์ล่าสุด (user_id/ชื่อ/รูป ไม่มี token) ให้เปิดแอปตอนออฟไลน์แล้วจดเข้าคิวได้ — ล้างตอน logout
const LAST_USER_KEY = "jodnid_last_user";

const extractUserId = (user) => {
  if (!user) return null;
  return user.user_id ?? user.id ?? user.userId ?? null;
};

const signedOut = { isAuth: false, isOnboarded: true, user: null, userId: null };

// ตัวตนอยู่ใน cookie session (HttpOnly) ที่ backend ออกให้หลัง LINE Login — หน้าเว็บไม่ถือ token เอง
export const useWebAuthStore = create((set, get) => ({
  ...signedOut,
  error: null,
  // ข้อความแจ้งบนหน้า login หลังทำบางอย่างสำเร็จ (เช่น ลบบัญชีแล้ว)
  notice: null,
  // รหัสยืนยันที่ PWA แสดงระหว่างรอผู้ใช้ login ใน Safari
  handoffCode: readHandoff()?.code ?? null,
  // เริ่มที่ true: ยังไม่รู้ผล /api/user/me — ไม่งั้น AuthGuard พาไป /login ก่อน initApp ทำงาน (deep link หาย)
  loading: true,
  offline: false,

  // บันทึกว่า onboard แล้ว และอัปเดต store ด้วย — ไม่งั้น guard จะพากลับ /setup และหน้า /setup
  // ครั้งถัดไปจะแสดงขั้นเลือกหมวดซ้ำ
  setOnboardStatus: async () => {
    try {
      const response = await api.post("/api/user/onboarded");
      if (!response?.data?.success) return false;
      set({ isOnboarded: true });
      return true;
    } catch (error) {
      console.error("Failed to complete onboarding:", error);
      return false;
    }
  },

  // ถามตัวตนจาก server ทุกครั้งที่เปิดแอป (cookie session 30 วัน → ปิดแอป PWA แล้วเปิดใหม่ไม่ต้อง login ซ้ำ)
  initApp: async () => {
    // หน้า callback ให้ completeLineLogin ตั้งสถานะเอง — /me ที่ยิงก่อนได้ cookie จะได้ 401 แล้วเขียนทับ
    if (window.location.pathname === "/login/callback") {
      set({ loading: false });
      return;
    }
    set({ loading: true, error: null, offline: false });
    try {
      const res = await api.get("/api/user/me", { skipAuthRedirect: true });
      const user = res.data.user_info;
      localStorage.setItem(LAST_USER_KEY, JSON.stringify(user));
      set({
        user,
        userId: extractUserId(user),
        isAuth: true,
        isOnboarded: !!res.data.is_onboarded,
        loading: false,
      });
    } catch (error) {
      // PWA เพิ่งกลับมาจาก login ใน Safari → รับ session ที่ส่งต่อมา
      if (error.response?.status === 401 && (await get().claimHandoff())) return;
      // ไม่มี response = เน็ตหลุด → อย่าพาไปหน้า login (session อาจยังดีอยู่)
      // เคย login บนเครื่องนี้ → เข้าแอปแบบออฟไลน์ (จดเข้าคิวได้) ไม่งั้น AuthGuard แสดงหน้าออฟไลน์
      const lastUser = !error.response && JSON.parse(localStorage.getItem(LAST_USER_KEY) || "null");
      if (lastUser) {
        set({
          user: lastUser,
          userId: extractUserId(lastUser),
          isAuth: true,
          offline: true,
          loading: false,
        });
        return;
      }
      set({
        ...signedOut,
        loading: false,
        offline: !error.response,
        error:
          error.response && error.response.status !== 401
            ? "เชื่อมต่อระบบไม่ได้ กรุณาเข้าสู่ระบบอีกครั้ง"
            : null,
      });
    }
  },

  // ไปหน้า LINE Login (web) แล้ว LINE redirect กลับมาที่ /login/callback
  login: async () => {
    set({ loading: true, error: null });

    // PWA บน iOS: LINE เด้งกลับไปที่ Safari (ไม่แชร์ cookie กับแอป) → ขอคำขอส่งต่อจาก server ก่อน
    if (isStandalone()) {
      try {
        const { data } = await api.post("/api/user/handoff/start", null, { skipAuthRedirect: true });
        localStorage.setItem(
          HANDOFF_KEY,
          JSON.stringify({
            state: data.state,
            claimToken: data.claim_token,
            code: data.code,
            expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
          }),
        );
        set({ handoffCode: data.code });
        window.location.href = lineAuthorizeUrl(data.state);
      } catch {
        set({ loading: false, error: "เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่" });
      }
      return;
    }

    // state แบบสุ่มที่เดาไม่ได้ เก็บไว้เทียบตอน LINE redirect กลับ (กัน CSRF ของ OAuth)
    // ต้องเป็น localStorage: บน iOS login ผ่านแอป LINE แล้ว callback เปิดในแท็บใหม่ (sessionStorage แยกต่อแท็บ)
    // state ไม่ใช่ token — ใช้ได้ครั้งเดียวและหมดอายุใน 10 นาที
    const state = crypto.randomUUID();
    localStorage.setItem(
      OAUTH_STATE_KEY,
      JSON.stringify({ state, expiresAt: Date.now() + OAUTH_STATE_TTL_MS }),
    );

    window.location.href = lineAuthorizeUrl(state);
  },

  // PWA: ถามว่าผู้ใช้ยืนยันใน Safari แล้วหรือยัง ถ้าแล้วได้ session cookie ของแอปเอง → true
  claimHandoff: async () => {
    const pending = readHandoff();
    if (!pending) {
      set({ handoffCode: null });
      return false;
    }
    try {
      const { data } = await api.post(
        "/api/user/handoff/claim",
        { state: pending.state, claim_token: pending.claimToken },
        { skipAuthRedirect: true },
      );
      if (data.pending) {
        set({ handoffCode: pending.code, loading: false });
        return false;
      }
      localStorage.removeItem(HANDOFF_KEY);
      localStorage.setItem(LAST_USER_KEY, JSON.stringify(data.user_info));
      set({
        user: data.user_info,
        userId: extractUserId(data.user_info),
        isAuth: true,
        isOnboarded: !!data.is_onboarded,
        handoffCode: null,
        loading: false,
        error: null,
        offline: false,
      });
      return true;
    } catch (error) {
      if (error.response?.status === 410) {
        localStorage.removeItem(HANDOFF_KEY);
        set({ handoffCode: null, error: "คำขอเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่" });
      }
      return false;
    }
  },

  cancelHandoff: () => {
    localStorage.removeItem(HANDOFF_KEY);
    set({ handoffCode: null, loading: false });
  },

  // Safari: ผู้ใช้กดยืนยันรหัสแล้ว → login ตามปกติ + ผูกผู้ใช้เข้ากับคำขอของแอป
  confirmHandoff: async (code, state) => {
    try {
      await api.post("/api/user", { code, state });
      return { success: true };
    } catch (error) {
      // 409 = คำขอของแอปหมดอายุ/ใช้ไปแล้ว (ข้อความไทยจาก server); อย่างอื่นไม่โชว์ error ดิบของ LINE
      return {
        success: false,
        error:
          error.response?.status === 409
            ? error.response.data.detail
            : "เกิดข้อผิดพลาดในการเข้าสู่ระบบด้วย LINE",
      };
    }
  },

  // session หมดอายุ/ถูกเพิกถอนระหว่างใช้งาน → กลับหน้า login (reload แล้ว initApp ไม่วนเพราะใช้ skipAuthRedirect)
  recoverSession: () => {
    window.location.href = "/login";
  },

  // หน้า /login/callback: ตรวจ state แล้วแลก code เป็น session (ทำครั้งเดียวต่อ code)
  completeLineLogin: async (code, state) => {
    // เริ่มจาก PWA → ให้หน้า callback ถามยืนยันรหัสก่อน (state ตรวจที่ server แทน)
    if (code && state?.startsWith(HANDOFF_PREFIX)) {
      return { success: false, handoff: true, displayCode: state.split(".")[2] };
    }
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(OAUTH_STATE_KEY) || "null");
    } catch {
      saved = null;
    }
    localStorage.removeItem(OAUTH_STATE_KEY);
    const stateValid = saved && saved.state === state && Date.now() < saved.expiresAt;
    if (!code || !state || !stateValid) {
      return {
        success: false,
        error: "ลิงก์เข้าสู่ระบบไม่ถูกต้องหรือหมดอายุ กรุณาเข้าสู่ระบบใหม่",
      };
    }

    try {
      const res = await api.post("/api/user", { code });
      const user = res.data.user_info;
      localStorage.setItem(LAST_USER_KEY, JSON.stringify(user));

      const statusRes = await api.get("/api/user/onboarding-status");
      const isOnboarded = !!statusRes?.data?.is_onboarded;
      set({
        isAuth: true,
        user,
        userId: extractUserId(user),
        isOnboarded,
        error: null,
        offline: false,
      });
      return { success: true, isOnboarded };
    } catch (error) {
      console.error("LINE Login Error:", error);
      return { success: false, error: "เกิดข้อผิดพลาดในการเข้าสู่ระบบด้วย LINE" };
    }
  },

  logout: async () => {
    // ลบ session ฝั่ง server + cookie — เน็ตหลุดก็ยัง logout ฝั่งหน้าเว็บต่อได้
    await api.post("/api/user/logout", null, { skipAuthRedirect: true }).catch(() => {});
    localStorage.removeItem(LAST_USER_KEY);
    localStorage.removeItem(HANDOFF_KEY);
    set({ ...signedOut, loading: false, error: null, handoffCode: null });
  },

  // ลบบัญชีและข้อมูลทั้งหมดฝั่ง server (cookie session ถูกลบมากับ response)
  // ผู้เรียกต้องปิดแจ้งเตือนก่อน (ตอน session ยังใช้ได้) และล้างข้อมูลรายการในเครื่องเอง
  deleteAccount: async () => {
    try {
      await api.delete("/api/user/me");
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.detail || "⚠️ ลบบัญชีไม่สำเร็จ กรุณาลองใหม่อีกครั้ง",
      };
    }
    localStorage.removeItem(LAST_USER_KEY);
    localStorage.removeItem(HANDOFF_KEY);
    set({
      ...signedOut,
      loading: false,
      error: null,
      handoffCode: null,
      notice: "✅ ลบบัญชีและข้อมูลทั้งหมดเรียบร้อยแล้ว",
    });
    return { success: true };
  },
}));

setUnauthorizedHandler(() => useWebAuthStore.getState().recoverSession());
