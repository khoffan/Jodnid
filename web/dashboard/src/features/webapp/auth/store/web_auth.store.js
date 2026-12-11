import { create } from "zustand";
import api, { setUnauthorizedHandler } from "../../../../common/lib/api";

const testMode = import.meta.env.VITE_TEST_MODE;

const OAUTH_STATE_KEY = "line_oauth_state";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
// โปรไฟล์ล่าสุด (user_id/ชื่อ/รูป ไม่มี token) ให้เปิดแอปตอนออฟไลน์แล้วจดเข้าคิวได้ — ล้างตอน logout
const LAST_USER_KEY = "jodnid_last_user";

const extractUserId = (user) => {
  if (!user) return null;
  return user.user_id ?? user.id ?? user.userId ?? null;
};

const signedOut = { isAuth: false, isOnboarded: true, user: null, userId: null };

// ตัวตนอยู่ใน cookie session (HttpOnly) ที่ backend ออกให้หลัง LINE Login — หน้าเว็บไม่ถือ token เอง
export const useWebAuthStore = create((set) => ({
  ...signedOut,
  error: null,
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
    let clientId;
    if (import.meta.env.VITE_ENV === "production") {
      clientId = import.meta.env.VITE_LINE_CHANNEL_ID;
    } else {
      clientId = testMode
        ? import.meta.env.VITE_LINE_CHANNEL_ID_TEST
        : import.meta.env.VITE_LINE_CHANNEL_ID;
    }

    const redirectUri = window.location.origin + "/login/callback";
    // state แบบสุ่มที่เดาไม่ได้ เก็บไว้เทียบตอน LINE redirect กลับ (กัน CSRF ของ OAuth)
    // ต้องเป็น localStorage: บน iOS login ผ่านแอป LINE แล้ว callback เปิดในแท็บใหม่ (sessionStorage แยกต่อแท็บ)
    // state ไม่ใช่ token — ใช้ได้ครั้งเดียวและหมดอายุใน 10 นาที
    const state = crypto.randomUUID();
    localStorage.setItem(
      OAUTH_STATE_KEY,
      JSON.stringify({ state, expiresAt: Date.now() + OAUTH_STATE_TTL_MS }),
    );

    window.location.href = `https://access.line.me/oauth2/v2.1/authorize?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(
      redirectUri,
    )}&state=${state}&scope=profile%20openid`;
  },

  // session หมดอายุ/ถูกเพิกถอนระหว่างใช้งาน → กลับหน้า login (reload แล้ว initApp ไม่วนเพราะใช้ skipAuthRedirect)
  recoverSession: () => {
    window.location.href = "/login";
  },

  // หน้า /login/callback: ตรวจ state แล้วแลก code เป็น session (ทำครั้งเดียวต่อ code)
  completeLineLogin: async (code, state) => {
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
    set({ ...signedOut, loading: false, error: null });
  },
}));

setUnauthorizedHandler(() => useWebAuthStore.getState().recoverSession());
