// การ์ดหมวดหมู่: วงแหวน % งบ + ยอดเหลือ/เกิน — ขอบสีบอกสถานะ (เกิน = แดง, เกิน 90% = ส้ม)
const RING = 2 * Math.PI * 16;

export const CategoryItem = ({ cat }) => {
  const isOver = cat.remaining < 0;
  const isWarning = !isOver && cat.percent > 90;
  const ringColor = isOver ? "#d93025" : isWarning ? "#e08a00" : "var(--color-primary)";
  const border = isOver
    ? "border-2 border-red-600"
    : isWarning
      ? "border-2 border-amber-500"
      : "border border-hairline";

  return (
    <div className={`bg-white rounded-panel p-3.5 flex flex-col gap-2 ${border}`}>
      <div className="flex items-center justify-between">
        <span className="text-2xl" aria-hidden="true">
          {cat.icon}
        </span>
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="16" fill="none" stroke="#ececec" strokeWidth="5" />
          <circle
            cx="20"
            cy="20"
            r="16"
            fill="none"
            stroke={ringColor}
            strokeWidth="5"
            strokeDasharray={`${(Math.min(cat.percent, 100) / 100) * RING} ${RING}`}
            transform="rotate(-90 20 20)"
          />
        </svg>
      </div>
      <p className="text-sm font-semibold text-ink">{cat.name}</p>
      <p className="text-xs text-ink-mute">
        ฿{cat.spent.toLocaleString()} / ฿{cat.limit.toLocaleString()}
      </p>
      <p
        className={`text-sm font-bold ${isOver ? "text-red-700" : isWarning ? "text-amber-800" : "text-ink-secondary"}`}
      >
        {isOver
          ? `เกินงบ ฿${Math.abs(cat.remaining).toLocaleString()}`
          : `เหลือ ฿${cat.remaining.toLocaleString()}`}
      </p>
    </div>
  );
};
