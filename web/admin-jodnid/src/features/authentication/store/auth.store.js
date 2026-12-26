import { create } from "zustand";
import api, { errorMessage, setOnAuthLost } from "../../../common/lib/api";

// state แบบสุ่มกัน CSRF ของ OAuth — เทียบตอน LINE เด้งกลับมาที่ /login/callback (ใช้ครั้งเดียว)
const OAUTH_STATE_KEY = "admin_line_oauth_state";

const lineAuthorizeUrl = (state) => {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: import.meta.env.VITE_LINE_CHANNEL_ID_ADMIN,
    // ต้องตรงกับที่ backend ใช้แลก code (ADMIN_URL + /login/callback) และ Callback URL ใน LINE Developers
    redirect_uri: `${window.location.origin}/login/callback`,
    state,
    scope: "profile openid email", // email ได้เมื่อผู้ใช้กดยินยอมในหน้า LINE
  });
  return `https://access.line.me/oauth2/v2.1/authorize?${params}`;
};

const useAuthStore = create((set) => ({
  // แถว Administrator จาก backend — มีค่าเมื่อ cookie session ใช้ได้ (GET /me หรือ login ผ่าน)
  user: null,
  isLoading: true, // กำลังตรวจ session ตอนเปิดแอป
  isVerifying: false, // กำลังแลก code กับ backend หลัง LINE เด้งกลับมา
  authError: "",

  // เปิดแอป: cookie ยังใช้ได้ไหม (cookie เป็น HttpOnly หน้าเว็บอ่านเองไม่ได้ ต้องถาม backend)
  loadMe: async () => {
    try {
      const { data } = await api.get("/api/administrator/me");
      set({ user: data.data, isLoading: false });
    } catch (error) {
      const status = error?.response?.status;
      // 401/403 = ยังไม่ได้ login / ถูกปิดใช้งาน → ไปหน้า login เงียบๆ; อย่างอื่นคือ backend มีปัญหา
      set({
        user: null,
        isLoading: false,
        authError:
          status === 401
            ? ""
            : errorMessage(error, "เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่อีกครั้ง"),
      });
    }
  },

  startLogin: () => {
    const state = crypto.randomUUID();
    sessionStorage.setItem(OAUTH_STATE_KEY, state);
    window.location.href = lineAuthorizeUrl(state);
  },

  // หน้า /login/callback — สิทธิ์ตัดสินที่ backend (รายชื่อในตาราง Administrator)
  completeLogin: async (code, state) => {
    const expected = sessionStorage.getItem(OAUTH_STATE_KEY);
    sessionStorage.removeItem(OAUTH_STATE_KEY);
    if (!code || !state || state !== expected) {
      set({ authError: "คำขอเข้าสู่ระบบไม่ถูกต้องหรือหมดอายุ กรุณาลองใหม่" });
      return false;
    }
    set({ isVerifying: true, authError: "" });
    try {
      const { data } = await api.post("/api/administrator/auth/line", { code });
      set({ user: data.data, isVerifying: false, isLoading: false });
      return true;
    } catch (error) {
      set({
        user: null,
        isVerifying: false,
        authError: errorMessage(error, "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"),
      });
      return false;
    }
  },

  signOut: async () => {
    try {
      await api.post("/api/administrator/logout");
    } catch {
      // ออกจากหน้าเว็บต่อแม้ backend ไม่ตอบ — cookie จะหมดอายุเองใน 7 วัน
    }
    set({ user: null, isLoading: false, authError: "" });
  },
}));

// หลุดสิทธิ์ระหว่างใช้งาน (ถูกปิดใช้งาน / session หมดอายุ) → ออกจากระบบ แล้วหน้า login แสดงเหตุผล
setOnAuthLost((message) => {
  if (!useAuthStore.getState().user) return;
  useAuthStore.setState({ user: null, isLoading: false, authError: message });
});

export default useAuthStore;
