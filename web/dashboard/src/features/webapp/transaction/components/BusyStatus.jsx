import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

// แถบสถานะลอยตำแหน่งเดียวกับ toast — บอกว่ากำลังทำขั้นไหน + เวลาที่รอ ไม่ให้ผู้ใช้คิดว่าระบบค้าง
// OCR ปกติไม่กี่วินาที แต่เคยช้าถึง 85 วินาที → ไม่สัญญาเวลา แค่นับให้เห็นและยืนยันว่ายังทำงานอยู่
const SHOW_TIMER_AFTER = 3;
const SLOW_AFTER = 15;

// hint: ข้อความรองที่แสดงตลอด (เช่น สแกนเบื้องหลัง "ปิดแอปได้") แทนคำเตือน "อย่าเพิ่งปิดหน้านี้"
export const BusyStatus = ({ text, startedAt, hint = null }) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));

  return (
    <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-5 left-1/2 -translate-x-1/2 z-30 bg-canvas-night text-white rounded-card px-4 py-3 shadow-overlay text-sm w-[calc(100%-2rem)] max-w-sm">
      <div className="flex items-center gap-3">
        <Loader2 size={18} className="animate-spin shrink-0 text-primary" aria-hidden="true" />
        {/* อ่านออกเสียงเฉพาะตอนเปลี่ยนขั้น ไม่ใช่ทุกวินาที */}
        <span role="status" className="flex-1">{text}</span>
        {seconds >= SHOW_TIMER_AFTER && (
          <span className="shrink-0 tabular-nums text-ink-faint" aria-hidden="true">
            {seconds} วิ
          </span>
        )}
      </div>
      {hint && <p className="mt-1 pl-[30px] text-xs text-ink-faint">{hint}</p>}
      {!hint && seconds >= SLOW_AFTER && (
        <p role="status" className="mt-1 pl-[30px] text-xs text-ink-faint">
          ใช้เวลานานกว่าปกติ ระบบยังทำงานอยู่ อย่าเพิ่งปิดหน้านี้
        </p>
      )}
    </div>
  );
};
