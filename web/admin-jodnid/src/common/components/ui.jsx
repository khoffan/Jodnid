import { useEffect, useRef } from "react";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, X } from "lucide-react";
import { btn } from "../lib/classes";

// ชิ้นส่วน UI ที่ทุกหน้าของ admin ใช้ร่วมกัน — สีอ้างจาก token ใน index.css

export const PageHeader = ({ title, subtitle, children }) => (
  <header className="flex flex-wrap items-end justify-between gap-4">
    <div className="space-y-1">
      <h1 className="text-[26px] font-bold tracking-tight">{title}</h1>
      {subtitle && <p className="text-muted">{subtitle}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2.5">{children}</div>}
  </header>
);

export const Card = ({ className = "", children, ...props }) => (
  <section className={`bg-white border border-line rounded-[14px] ${className}`} {...props}>
    {children}
  </section>
);

// แจ้งผลในหน้าแทน alert() — error ต้องเป็นข้อความภาษาไทยจาก backend (errorMessage ใน api.js)
export const Alert = ({ tone = "error", title, children, onClose }) => {
  const tones = {
    error: "bg-red-50 border-red-200 text-red-900",
    success: "bg-brand-soft border-green-200 text-green-900",
  };
  const Icon = tone === "success" ? CheckCircle2 : AlertCircle;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex gap-3 items-start border rounded-xl px-4 py-3 ${tones[tone]}`}
    >
      <Icon size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0 space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        {children && <p className="break-words">{children}</p>}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss"
          className="shrink-0 -my-1 -mr-2 w-8 h-8 inline-flex items-center justify-center rounded-md hover:bg-black/5"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
};

export const Toggle = ({ checked, onChange, label, disabled = false, tone = "brand" }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex shrink-0 w-[52px] h-[30px] rounded-full transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
      checked ? (tone === "warn" ? "bg-amber-700" : "bg-brand") : "bg-[#c5ccc6]"
    }`}
  >
    <span
      className={`absolute top-[3px] w-6 h-6 rounded-full bg-white shadow transition-[left] ${
        checked ? "left-[25px]" : "left-[3px]"
      }`}
    />
  </button>
);

// <dialog> ของ browser: Esc ปิด, focus ไม่หลุดออกนอก modal, backdrop มาเอง — render เฉพาะตอนเปิด
// Esc ไม่ปิดเอง แต่เรียก onClose ให้ state ของผู้เรียกเป็นตัวตัดสิน (บางตัวต้องล้างฟอร์มก่อนปิด)
export const Modal = ({ onClose, labelledBy, children }) => {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto p-0 bg-white rounded-[14px] shadow-xl w-[calc(100%-2rem)] max-w-md max-h-[90vh] open:flex flex-col overflow-hidden backdrop:bg-night/50"
    >
      {children}
    </dialog>
  );
};

export const Pager =({ from, to, total, unit, onPrev, onNext, canPrev, canNext }) => (
  <div className="flex items-center justify-between gap-3 px-5 py-2.5 border-t border-line-soft text-sm text-muted">
    <span>
      {from}–{to} จาก {total.toLocaleString()} {unit}
    </span>
    <div className="flex gap-1.5">
      <button type="button" onClick={onPrev} disabled={!canPrev} aria-label="Previous page" className={btn.icon}>
        <ChevronLeft size={16} />
      </button>
      <button type="button" onClick={onNext} disabled={!canNext} aria-label="Next page" className={btn.icon}>
        <ChevronRight size={16} />
      </button>
    </div>
  </div>
);

export const EmptyRow = ({ children }) => (
  <p className="px-5 py-10 text-center text-muted">{children}</p>
);
