// แถวหมวดในหน้า "งบ": แถบ % งบ + ยอดเหลือ/เกิน — สีแถบบอกสถานะ (เกิน = แดง, เกิน 90% = ส้ม)
// ขีดบนแถบ = ควรใช้ถึงวันนี้กี่ % ถ้าใช้เท่าๆ กันทุกวัน (ความหมายเดียวกับขีดขาวบนวงแหวนด้านบน)
const categoryStatus = (cat) => {
  if (cat.remaining < 0) return "over";
  if (cat.percent > 90) return "warning";
  return "ok";
};

const STYLE = {
  over: { bar: "bg-red-600", text: "text-red-700" },
  warning: { bar: "bg-amber-500", text: "text-amber-800" },
  ok: { bar: "bg-primary", text: "text-ink-secondary" },
};

export const CategoryItem = ({ cat, pacePercent }) => {
  const status = categoryStatus(cat);
  const style = STYLE[status];
  const fill = Math.min(Math.max(cat.percent, 0), 100);

  return (
    <li className="flex items-start gap-3 py-3.5 first:pt-1 last:pb-1">
      <span
        className="size-10 shrink-0 rounded-card bg-[#f5f5f5] flex items-center justify-center text-lg"
        aria-hidden="true"
      >
        {cat.icon}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[15px] font-semibold text-ink truncate">{cat.name}</p>
          <p className={`shrink-0 text-sm font-bold ${style.text}`}>
            {status === "over"
              ? `เกินงบ ฿${Math.abs(cat.remaining).toLocaleString()}`
              : `เหลือ ฿${cat.remaining.toLocaleString()}`}
          </p>
        </div>
        <div className="mt-0.5 flex justify-between text-xs text-ink-mute">
          <span>
            ฿{cat.spent.toLocaleString()} / ฿{cat.limit.toLocaleString()}
          </span>
          <span>{Math.round(cat.percent)}%</span>
        </div>
        <div className="relative mt-2 h-2 rounded-full bg-[#ececec]" aria-hidden="true">
          <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${fill}%` }} />
          <span
            className="absolute -top-0.5 -bottom-0.5 w-0.5 rounded-full bg-ink/70"
            style={{ left: `calc(${pacePercent}% - 1px)` }}
          />
        </div>
      </div>
    </li>
  );
};
