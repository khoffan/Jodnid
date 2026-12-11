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
