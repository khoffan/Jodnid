// class ของปุ่ม/ช่องกรอกที่ใช้ซ้ำทุกหน้า — สีอ้างจาก token ใน index.css

export const btn = {
  primary:
    "inline-flex items-center justify-center gap-2 h-11 px-4 rounded-[10px] bg-brand text-white font-semibold hover:bg-brand-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed",
  secondary:
    "inline-flex items-center justify-center gap-2 h-11 px-4 rounded-[10px] border border-field bg-white text-ink font-medium hover:bg-surface-soft transition-colors disabled:opacity-50 disabled:cursor-not-allowed",
  danger:
    "inline-flex items-center justify-center gap-2 h-11 px-4 rounded-[10px] border border-red-200 bg-white text-red-700 font-semibold hover:bg-red-50 transition-colors disabled:opacity-50",
  icon: "inline-flex items-center justify-center w-9 h-9 rounded-lg border border-field bg-white text-ink-soft hover:bg-surface-soft transition-colors disabled:opacity-40",
};

export const field =
  "w-full h-11 px-3 rounded-[10px] border border-field bg-white text-ink placeholder:text-muted/70 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 transition disabled:bg-surface-soft disabled:text-ink-soft";

export const labelText = "text-xs font-medium text-muted";
