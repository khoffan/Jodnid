const baht = (value) => `฿${Math.round(value).toLocaleString()}`;

// คาดยอดสิ้นเดือน — ตัวเลขชุดเดียวกับ push คาดการณ์งบของ cron budget-forecast
export const ForecastCard = ({ forecast }) => {
  if (!forecast || forecast.categories.length === 0) return null;
  const { total_projected, total_budget, categories } = forecast;
  const risky = categories.filter((c) => c.status === "over" || c.status === "at_risk");

  return (
    <section aria-label="คาดการณ์สิ้นเดือน" className="bg-white rounded-card p-4 space-y-2 shadow-card">
      <p className="text-sm text-ink-mute">🔮 คาดว่าสิ้นเดือนจะใช้</p>
      <p className="text-2xl font-extrabold tracking-tight text-ink">
        {baht(total_projected)}
        {total_budget && (
          <span className="text-sm font-normal text-ink-mute"> จากงบ {baht(total_budget)}</span>
        )}
      </p>
      {risky.map((c) => (
        <p key={c.name} className="flex justify-between gap-3 text-sm">
          <span className="min-w-0 truncate">
            {c.icon} {c.name}
          </span>
          <span className={c.status === "over" ? "text-red-600 font-semibold" : "text-amber-700"}>
            {c.status === "over" ? "เกินงบแล้ว" : `คาดว่าเกิน ${baht(c.projected - c.budget)}`}
          </span>
        </p>
      ))}
    </section>
  );
};
