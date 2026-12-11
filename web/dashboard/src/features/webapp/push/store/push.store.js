import { create } from "zustand";
import api from "../../../../common/lib/api";
import { getPushSubscription, pushSupported, subscribePush } from "../../../../common/lib/pwa";

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches;

export const usePushStore = create((set) => ({
  // unsupported | ios-install | denied | off | on
  status: "off",
  busy: false,
  message: null,

  init: async () => {
    if (!pushSupported()) {
      // iOS ได้ push เฉพาะตอนติดตั้งลงหน้าจอโฮมแล้ว (16.4+)
      set({ status: isIos() && !isStandalone() ? "ios-install" : "unsupported" });
      return;
    }
    if (Notification.permission === "denied") return set({ status: "denied" });
    set({ status: (await getPushSubscription()) ? "on" : "off" });
  },

  enable: async () => {
    set({ busy: true, message: null });
    try {
      const { data } = await api.get("/api/web/push/key");
      if (!data.public_key) {
        set({ message: "ยังไม่ได้ตั้งค่าการแจ้งเตือนบนเซิร์ฟเวอร์" });
        return;
      }
      const sub = await subscribePush(data.public_key);
      if (!sub) {
        set({ status: Notification.permission === "denied" ? "denied" : "off" });
        return;
      }
      await api.post("/api/web/push/subscribe", { endpoint: sub.endpoint, keys: sub.keys });
      set({ status: "on", message: "🔔 เปิดแจ้งเตือนแล้ว" });
    } catch (error) {
      set({ message: error.response?.data?.detail || "เปิดแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง" });
    } finally {
      set({ busy: false });
    }
  },

  // ใช้ทั้งปุ่มปิด และตอน logout (ไม่ให้แจ้งเตือนเรื่องเงินเด้งหาคนที่ใช้เครื่องต่อ)
  disable: async () => {
    set({ busy: true, message: null });
    try {
      const sub = await getPushSubscription();
      if (sub) {
        await api.post("/api/web/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
        await sub.unsubscribe();
      }
      set({ status: "off" });
    } finally {
      set({ busy: false });
    }
  },

  sendTest: async () => {
    set({ busy: true, message: null });
    try {
      await api.post("/api/web/push/test");
      set({ message: "ส่งแล้ว รอแจ้งเตือนสักครู่" });
    } catch (error) {
      set({ message: error.response?.data?.detail || "ส่งไม่สำเร็จ" });
    } finally {
      set({ busy: false });
    }
  },
}));
