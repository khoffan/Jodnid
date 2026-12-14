import { useEffect, useState } from "react";
import { useRefreshOnResume } from "../../../../common/lib/useRefreshOnResume";
import api from "../../../../common/lib/api";

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const money = (n) => Number(n).toLocaleString("th-TH", { maximumFractionDigits: 0 });
const label = (m) => `${MONTHS[m.month - 1]} ${String((m.year + 543) % 100).padStart(2, "0")}`;

// กราฟแท่งเทียบรายจ่ายรายเดือน (ทั้งหมดหรือหมวดเดียว) — series เดียว ไม่ต้องมี legend ชื่ออยู่ที่หัวกราฟ
export const TrendsPage = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [months, setMonths] = useState(6);
  const [categoryId, setCategoryId] = useState("");
  const [active, setActive] = useState(null);
  // เพิ่มค่าเมื่อกลับเข้าแอป → effect ด้านล่างดึงใหม่ (กราฟค้างของเดิมไว้จนข้อมูลใหม่มา ไม่กระพริบ)
  const [resumeKey, setResumeKey] = useState(0);
  useRefreshOnResume(() => setResumeKey((k) => k + 1));

  useEffect(() => {
    let alive = true;
    api
      .get("/api/web/stats/monthly", { params: { months } })
      .then((res) => alive && (setData(res.data), setError("")))
      .catch(() => alive && setError("ไม่สามารถดึงข้อมูลได้"));
    return () => {
      alive = false;
    };
  }, [months, resumeKey]);

  if (error) return <p className="p-7 text-sm text-red-600">⚠️ {error}</p>;
  if (!data) return <p className="p-7 text-sm text-gray-400">กำลังโหลด...</p>;

  const cat = data.categories.find((c) => c.id === categoryId);
  const values = data.months.map((m) => (categoryId ? m.by_category[categoryId] || 0 : m.expense));
  const max = Math.max(...values, 1);
  const peak = values.indexOf(Math.max(...values));
  const last = values.length - 1;
  const prev = values[last - 1];
  const change = prev ? Math.round(((values[last] - prev) / prev) * 100) : null;
  const title = cat ? `รายจ่ายหมวด ${cat.icon} ${cat.name}` : "รายจ่ายรวม";
  const select =
    "px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm min-h-11 focus:outline-none focus:ring-2 focus:ring-primary";

  return (
    <main className="px-4 sm:px-7 py-7 max-w-3xl">
      <h1 className="text-2xl font-bold text-ink tracking-tight">เทียบรายเดือน</h1>

      <div className="flex flex-wrap gap-2 mt-4 mb-6">
        <select
          aria-label="หมวดหมู่"
          className={select}
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          <option value="">ทุกหมวด</option>
          {data.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="ช่วงเวลา"
          className={select}
          value={months}
          onChange={(e) => setMonths(Number(e.target.value))}
        >
          <option value={3}>3 เดือน</option>
          <option value={6}>6 เดือน</option>
          <option value={12}>12 เดือน</option>
        </select>
      </div>

      <section className="bg-white rounded-card p-4" aria-labelledby="trend-title">
        <h2 id="trend-title" className="text-base font-bold text-ink">
          {title}
        </h2>
        <p className="text-sm text-ink-mute mb-4">
          เดือนนี้ ฿{money(values[last])}
          {change !== null &&
            ` · ${change > 0 ? "มากกว่า" : change < 0 ? "น้อยกว่า" : "เท่ากับ"}เดือนก่อน${change ? ` ${Math.abs(change)}%` : ""}`}
        </p>

        <div className="relative flex items-end gap-0.5 h-48 border-b border-gray-200" aria-hidden="true">
          {values.map((v, i) => {
            const showLabel = i === last || i === peak || active === i;
            return (
              <button
                key={i}
                type="button"
                tabIndex={-1}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onClick={() => setActive(active === i ? null : i)}
                className="flex-1 h-full flex flex-col justify-end items-center min-w-0 group"
              >
                {showLabel && (
                  <span
                    className={`text-[11px] mb-1 whitespace-nowrap ${active === i ? "text-ink font-semibold" : "text-ink-mute"}`}
                  >
                    ฿{money(v)}
                  </span>
                )}
                <span
                  className={`w-full max-w-10 rounded-t bg-primary-ink transition-opacity ${active !== null && active !== i ? "opacity-50" : ""}`}
                  style={{ height: `${Math.max((v / max) * 85, v ? 1 : 0)}%` }}
                />
              </button>
            );
          })}
        </div>
        <div className="flex gap-0.5 mt-1.5" aria-hidden="true">
          {data.months.map((m, i) => (
            <span
              key={i}
              className={`flex-1 text-center text-[11px] min-w-0 truncate ${i === last ? "text-ink font-semibold" : "text-ink-mute"}`}
            >
              {label(m)}
            </span>
          ))}
        </div>

        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-ink-mute min-h-11 flex items-center">ดูเป็นตาราง</summary>
          <table className="w-full mt-2">
            <caption className="sr-only">{title} รายเดือน</caption>
            <thead>
              <tr className="text-left text-ink-mute">
                <th className="py-1 font-medium">เดือน</th>
                <th className="py-1 font-medium text-right">{cat ? cat.name : "รายจ่าย"}</th>
                {!cat && <th className="py-1 font-medium text-right">รายรับ</th>}
              </tr>
            </thead>
            <tbody>
              {data.months.map((m, i) => (
                <tr key={i} className="border-t border-gray-100">
                  <td className="py-1.5">{label(m)}</td>
                  <td className="py-1.5 text-right">฿{money(values[i])}</td>
                  {!cat && <td className="py-1.5 text-right">฿{money(m.income)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
    </main>
  );
};
