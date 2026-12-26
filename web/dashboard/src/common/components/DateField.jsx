import { CalendarDays } from "lucide-react";
import { thDate } from "../lib/format";

// คอมเปิดปฏิทินเมื่อเรียก showPicker — มือถือเปิดเองเมื่อแตะ input / เบราว์เซอร์เก่าไม่มีก็ข้าม
const openPicker = (e) => {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    /* บาง iframe โยน error — ยังแตะ/พิมพ์เลือกได้ */
  }
};

// ช่องเลือกวันที่: โชว์วันที่แบบไทย ("15 ธ.ค. 2569") แต่ใช้ปฏิทินของ browser
// <input type="date"> จริงโปร่งใสคลุมทั้งกล่อง แตะตรงไหนก็เปิดปฏิทิน — value/onChange เป็น "YYYY-MM-DD"
export const DateField = ({ value, onChange, className = "", ...inputProps }) => (
  <span
    className={`relative inline-flex items-center justify-between gap-2 cursor-pointer focus-within:ring-2 focus-within:ring-primary ${className}`}
  >
    <span>{value ? thDate(value) : "เลือกวันที่"}</span>
    <CalendarDays size={16} aria-hidden="true" className="shrink-0 opacity-60" />
    <input
      type="date"
      value={value}
      onClick={openPicker}
      onChange={(e) => onChange(e.target.value)}
      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-base"
      {...inputProps}
    />
  </span>
);
