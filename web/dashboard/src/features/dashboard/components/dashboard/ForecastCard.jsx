import { TrendingUp } from "lucide-react";

const baht = (value) => `฿${Math.round(value).toLocaleString()}`;

// คาดยอดสิ้นเดือน — ตัวเลขชุดเดียวกับ push คาดการณ์งบของ cron budget-forecast
export const ForecastCard = ({ forecast }) => {
  if (!forecast || forecast.categories.length === 0) return null;
  const { total_projected, total_budget, categories } = forecast;
  const risky = categories.filter((c) => c.status === "over" || c.status === "at_risk");
  const overall = total_budget && total_projected > total_budget;

  return (
    <section aria-label="คาดการณ์สิ้นเดือน" className="bg-white rounded-panel p-4 shadow-card">
      <p className="flex items-center gap-1.5 text-sm text-ink-mute">
        <TrendingUp size={16} aria-hidden="true" />
        คาดว่าสิ้นเดือนจะใช้
      </p>
      <p className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
        {baht(total_projected)}
        {total_budget && (
          <span className={`text-sm font-normal ${overall ? "text-red-700" : "text-ink-mute"}`}>
            {" "}
            จากงบ {baht(total_budget)}
          </span>
        )}
      </p>
      {risky.length > 0 ? (
        <ul className="mt-3 pt-3 border-t border-hairline flex flex-col gap-2">
          {risky.map((c) => (
            <li key={c.name} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-ink-secondary">
                <span aria-hidden="true">{c.icon}</span> {c.name}
              </span>
              <span
                className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-semibold ${
                  c.status === "over" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"
                }`}
              >
                {c.status === "over" ? "เกินงบแล้ว" : `คาดว่าเกิน ${baht(c.projected - c.budget)}`}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-primary-ink">✅ ทุกหมวดน่าจะอยู่ในงบถึงสิ้นเดือน</p>
      )}
    </section>
  );
};
