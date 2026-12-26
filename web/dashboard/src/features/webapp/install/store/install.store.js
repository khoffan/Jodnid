import { create } from "zustand";
import { inAppBrowser, installPlatform, isStandalone } from "../../../../common/lib/device";

const DISMISS_KEY = "install_hint_dismissed"; // ค่าตั้งหน้าจอ ไม่ใช่ token
const OLD_DISMISS_KEY = "ios_install_hint_dismissed"; // คนที่เคยปิดคำแนะนำแบบเดิมไปแล้ว

// ติดตั้งลงหน้าจอโฮม
// Android (Chrome/Edge/Samsung): เบราว์เซอร์ส่ง beforeinstallprompt มา → กดปุ่มเดียวขึ้นหน้าติดตั้งของระบบ
// iOS และเบราว์เซอร์ที่ไม่ส่ง event นี้: ต้องบอกวิธีกดเอง (InstallGuideDialog)
export const useInstallStore = create((set, get) => ({
  platform: installPlatform(),
  inApp: inAppBrowser(),
  installed: isStandalone(),
  deferredPrompt: null,
  dismissed: !!(localStorage.getItem(DISMISS_KEY) || localStorage.getItem(OLD_DISMISS_KEY)),

  dismiss: () => {
    localStorage.setItem(DISMISS_KEY, "1");
    set({ dismissed: true });
  },

  // คืน true ถ้าขึ้นหน้าติดตั้งของระบบได้ (Android) — false = ให้เปิดคู่มือแทน
  promptInstall: async () => {
    const prompt = get().deferredPrompt;
    if (!prompt) return false;
    prompt.prompt();
    const { outcome } = await prompt.userChoice.catch(() => ({ outcome: "dismissed" }));
    // ใช้ prompt ได้ครั้งเดียว — เบราว์เซอร์จะส่งอันใหม่มาเองถ้ายังติดตั้งได้
    set({ deferredPrompt: null, installed: outcome === "accepted" || get().installed });
    return true;
  },
}));

// ต้องฟังตั้งแต่เปิดแอป — event มาก่อนหน้า "จด" render ได้ (เรียกใน main.jsx)
export const listenForInstallPrompt = () => {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // ไม่ให้ Chrome ขึ้นแถบติดตั้งเอง — เราแสดงแบนเนอร์ของเราแทน
    useInstallStore.setState({ deferredPrompt: e });
  });
  window.addEventListener("appinstalled", () => {
    useInstallStore.setState({ installed: true, deferredPrompt: null });
  });
};
