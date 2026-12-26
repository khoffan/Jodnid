// ตรวจว่าเปิดบนอุปกรณ์อะไร — ใช้เลือก "วิธีติดตั้งลงหน้าจอโฮม" เท่านั้น
// เลือกหน้าตา (มือถือ/จอคอม) ให้ใช้ breakpoint md ตามขนาดจอเหมือนเดิม ไม่ใช่ไฟล์นี้

const ua = () => navigator.userAgent || "";

// เปิดจากไอคอนบนหน้าจอโฮมอยู่แล้ว
export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

// iPad รุ่นใหม่ส่ง user agent เป็น Mac → ดูจากจอสัมผัสเพิ่ม
const isIOS = () =>
  /iphone|ipad|ipod/i.test(ua()) || (/Macintosh/.test(ua()) && navigator.maxTouchPoints > 1);

// "ios" | "android" | null (จอคอม — ไม่แสดงวิธีติดตั้ง)
export const installPlatform = () => {
  if (isIOS()) return "ios";
  if (/android/i.test(ua())) return "android";
  return null;
};

// เบราว์เซอร์ในแอปแชต/โซเชียล ติดตั้งลงหน้าจอโฮมไม่ได้ ต้องเปิดใน Safari/Chrome ก่อน
export const inAppBrowser = () => {
  if (/\bLine\//i.test(ua())) return "LINE";
  if (/FBAN|FBAV|FB_IAB/.test(ua())) return "Facebook";
  if (/Instagram/.test(ua())) return "Instagram";
  return null;
};

// iOS: ปุ่มแชร์อยู่คนละที่ — Safari อยู่แถบล่าง, Chrome/Edge/Firefox อยู่ช่องที่อยู่เว็บ
export const iosBrowser = () => (/CriOS|FxiOS|EdgiOS/.test(ua()) ? "other" : "safari");
