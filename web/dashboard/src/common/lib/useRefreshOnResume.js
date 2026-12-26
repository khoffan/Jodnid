import { useEffect, useRef } from "react";

// ออกจากแอปไปนานเท่านี้ขึ้นไปค่อยดึงข้อมูลใหม่ — สลับแอปแป๊บเดียวไม่ต้องยิง API ซ้ำ
const RESUME_AFTER_MS = 30_000;

// PWA โหมด standalone ไม่มี "ดึงลงเพื่อ refresh" ของเบราว์เซอร์ → ดึงข้อมูลหน้านั้นใหม่เองทุกครั้งที่ผู้ใช้
// กลับเข้าแอป (visibilitychange ทำงานทั้ง iOS และ Android ตอนสลับแอป/ปลดล็อกจอ)
// onResume ควรดึงแบบ silent: ไม่โชว์หน้าโหลด และถ้าพังให้คงข้อมูลเดิมไว้
export const useRefreshOnResume = (onResume) => {
  const callback = useRef(onResume);
  useEffect(() => {
    callback.current = onResume;
  });

  useEffect(() => {
    let hiddenAt = document.hidden ? Date.now() : null;
    const handle = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = null;
      // ออฟไลน์อยู่ก็ไม่ต้องยิง — ยิงไปก็พัง
      if (away >= RESUME_AFTER_MS && navigator.onLine !== false) callback.current?.();
    };
    document.addEventListener("visibilitychange", handle);
    return () => document.removeEventListener("visibilitychange", handle);
  }, []);
};
