const SHARE_CACHE = "jodnid-share"; // ชื่อเดียวกับใน public/sw.js

export const registerServiceWorker = () => {
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch((e) => console.error("SW register:", e));
  }
};

// รูปที่แชร์เข้ามาจากแอปอื่น — คืนครั้งเดียวแล้วลบทิ้ง
export const takeSharedImage = async () => {
  if (!("caches" in window)) return null;
  const cache = await caches.open(SHARE_CACHE);
  const response = await cache.match("/shared-image");
  if (!response || !(await cache.delete("/shared-image"))) return null;
  const blob = await response.blob();
  return new File([blob], "shared.jpg", { type: blob.type });
};

// เรียกตอน logout ไม่ให้รูปค้างไปถึงคนที่ใช้เครื่องต่อ
export const clearSharedImage = async () => {
  if ("caches" in window) await caches.delete(SHARE_CACHE);
};

// --- Web Push ---
export const pushSupported = () =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const toKey = (base64) => {
  const raw = atob((base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export const getPushSubscription = async () => {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
};

// ขอสิทธิ์ + subscribe ในเบราว์เซอร์ คืน subscription (toJSON) ให้ส่งไป backend
export const subscribePush = async (publicKey) => {
  if ((await Notification.requestPermission()) !== "granted") return null;
  const reg = await navigator.serviceWorker.ready;
  // บาง build ของ Chromium ไม่มี push service แล้ว subscribe ค้างไม่ตอบ → ตัดที่ 20 วิ ไม่ให้ปุ่มค้าง
  const sub = await Promise.race([
    reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) }),
    new Promise((_, reject) => setTimeout(() => reject(new Error("push subscribe timeout")), 20000)),
  ]);
  return sub.toJSON();
};
