import { useState } from "react";
import { X } from "lucide-react";

const DISMISS_KEY = "ios_install_hint_dismissed"; // ค่าตั้งหน้าจอ ไม่ใช่ token

// iOS ไม่มีปุ่มติดตั้งอัตโนมัติ ต้องบอกวิธีเอง
const shouldShow = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) &&
  !window.navigator.standalone &&
  !localStorage.getItem(DISMISS_KEY);

export const InstallHint = () => {
  const [show, setShow] = useState(shouldShow);
  if (!show) return null;
  return (
    <div className="flex items-start gap-2 bg-primary-soft rounded-card p-3 mb-4 text-sm">
      <p className="flex-1">
        📲 ติดตั้งเป็นแอป: กดปุ่มแชร์ของ Safari แล้วเลือก "เพิ่มไปยังหน้าจอโฮม"
      </p>
      <button
        type="button"
        aria-label="ปิดคำแนะนำ"
        onClick={() => {
          localStorage.setItem(DISMISS_KEY, "1");
          setShow(false);
        }}
        className="min-h-11 min-w-11 -m-2 flex items-center justify-center"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
};
