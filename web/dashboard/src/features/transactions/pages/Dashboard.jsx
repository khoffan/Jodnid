import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import useTransactionStore from "../store/useTransectionStore";
import LoadingSkeleton from "../../../common/components/loading/LoadindSkeleton";

// วันที่ตามเวลาเครื่อง ตัดเวลาทิ้ง (เทียบวันด้วย getTime ได้)
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
// วันสุดท้ายของเดือน (month เริ่มที่ 1): วันที่ 0 ของเดือนถัดไป
const daysIn = (year, month) => new Date(year, month, 0).getDate();
const pad = (n) => String(n).padStart(2, "0");
const toInputDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const baht = (n) => `฿${Math.round(n).toLocaleString("th-TH")}`;
const thMonth = (d) => d.toLocaleDateString("th-TH", { month: "long", year: "numeric" });
const thDay = (d) => d.toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short" });

const dayLabel = (d, today) => {
  if (d.getTime() === today.getTime()) return `วันนี้ · ${d.toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`;
  if (d.getTime() === addDays(today, -1).getTime())
    return `เมื่อวาน · ${d.toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`;
  return thDay(d);
};

const card = "bg-white border border-hairline rounded-panel";
const field =
  "min-h-11 px-3 rounded-card border border-hairline-strong bg-white text-sm font-semibold text-ink outline-none focus:ring-2 focus:ring-primary cursor-pointer";
// คลิกตรงไหนของช่องก็เปิดปฏิทิน (ปกติต้องกดไอคอนเล็กๆ) — บางเบราว์เซอร์/iframe โยน error ปล่อยผ่าน
const openPicker = (e) => {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    /* ไม่มี showPicker ก็พิมพ์/กดไอคอนเองได้ */
  }
};

const Dashboard = ({ userId }) => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "daily" ? "daily" : "monthly";
  const isDaily = view === "daily";
  const { fetchDashboard, loading, dashboardData, transactions, error } = useTransactionStore();

  const today = startOfDay(new Date());
  const [date, setDate] = useState(today);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;

  useEffect(() => {
    if (userId) fetchDashboard(userId, view, date.getDate(), month, year);
  }, [userId, view, date, month, year, fetchDashboard]);

  const setView = (v) => setParams(v === "daily" ? { view: "daily" } : {}, { replace: true });
  // ไม่ให้เลือกอนาคต
  const pick = (d) => setDate(d > today ? today : d);
  const shiftMonth = (n) => {
    const target = new Date(year, month - 1 + n, 1);
    pick(new Date(target.getFullYear(), target.getMonth(), Math.min(date.getDate(), daysIn(target.getFullYear(), target.getMonth() + 1))));
  };

  // โหลดครั้งแรกเท่านั้นที่โชว์ skeleton — เปลี่ยนวัน/เดือนแล้วค้างข้อมูลเดิมไว้ ไม่กระพริบทั้งหน้า
  if (!dashboardData) {
    if (loading) return <LoadingSkeleton />;
    return <div className="p-10 text-center text-ink-mute">{error ? `⚠️ ${error}` : "ไม่พบข้อมูล"}</div>;
  }

  const {
    total_amount: spent = 0,
    total_income: income = 0,
    total_budget: budget = 0,
    remaining_budget: remaining = 0,
    summary = {},
    category_icons: icons = {},
    transaction_count,
  } = dashboardData;
  const totalCount = transaction_count ?? transactions.length;

  // --- ตัวเลขของการ์ดหลัก ---
  const isThisMonth = year === today.getFullYear() && month === today.getMonth() + 1;
  const monthDays = daysIn(year, month);
  const daysLeft = isThisMonth ? monthDays - today.getDate() + 1 : 0; // นับวันนี้ด้วย
  const avgPerDay = spent / (isThisMonth ? today.getDate() : monthDays);
  const perDayLeft = daysLeft > 0 ? Math.max(remaining, 0) / daysLeft : 0;
  const isToday = date.getTime() === today.getTime();
  // งบต่อวันของวันนี้ = (งบที่เหลือ + ที่ใช้ไปวันนี้) หารวันที่เหลือ — เลือกวันอื่นไม่มีความหมาย ไม่โชว์
  const dailyAllowance = isToday && budget > 0 ? Math.max(remaining + spent, 0) / daysLeft : 0;
  const barPct = isDaily
    ? dailyAllowance > 0 ? Math.min(100, (spent / dailyAllowance) * 100) : 0
    : budget > 0 ? Math.min(100, ((budget - remaining) / budget) * 100) : 0;
  const showBar = isDaily ? dailyAllowance > 0 : budget > 0;
  const over = isDaily ? dailyAllowance > 0 && spent > dailyAllowance : budget > 0 && remaining < 0;

  const cats = Object.entries(summary)
    .sort((a, b) => b[1] - a[1])
    .map(([name, amount]) => ({ name, amount, pct: spent > 0 ? Math.round((amount / spent) * 100) : 0 }));

  // รายเดือน: จัดกลุ่มตามวัน (date มาเป็น dd/mm/yyyy) / รายวัน: date คือเวลา HH:MM
  const groups = [];
  for (const tx of transactions) {
    const key = isDaily ? "day" : tx.date;
    let g = groups.find((x) => x.key === key);
    if (!g) {
      const [d, m, y] = tx.date.split("/").map(Number);
      g = { key, label: isDaily ? "" : dayLabel(new Date(y, m - 1, d), today), spent: 0, items: [] };
      groups.push(g);
    }
    if (tx.type === "expense") g.spent += tx.amount;
    g.items.push(tx);
  }

  // แถบ 7 วัน: จบที่ 3 วันหลังวันที่เลือก แต่ไม่เกินวันนี้
  const stripEnd = new Date(Math.min(addDays(date, 3).getTime(), today.getTime()));
  const strip = Array.from({ length: 7 }, (_, i) => addDays(stripEnd, i - 6));

  const navBtn =
    "size-11 shrink-0 rounded-card border border-hairline bg-white flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <div className={`px-4 py-5 md:px-10 md:py-8 pb-24 text-ink transition-opacity ${loading ? "opacity-60" : ""}`}>
      <div className="max-w-[1040px] flex flex-col gap-4 md:gap-6">
        {/* แท็บ + ตัวเลือกช่วงเวลา: มือถือแท็บอยู่บน, จอคอมแท็บอยู่ขวา */}
        <div className="flex flex-col md:flex-row-reverse md:items-center md:justify-between gap-4">
          <div role="tablist" aria-label="ช่วงสรุป" className="grid grid-cols-2 md:w-60 bg-[#efefef] rounded-card p-1">
            {[
              ["daily", "รายวัน"],
              ["monthly", "รายเดือน"],
            ].map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`min-h-10 rounded-lg text-sm font-bold ${
                  view === v ? "bg-white shadow-card text-ink" : "text-ink-mute"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {isDaily ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-lg md:text-[26px] font-extrabold">{thMonth(date)}</h1>
              <input
                type="date"
                value={toInputDate(date)}
                max={toInputDate(today)}
                onClick={openPicker}
                onChange={(e) => e.target.value && pick(new Date(`${e.target.value}T00:00`))}
                className={field}
                aria-label="เลือกวัน"
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-label="เดือนก่อนหน้า" onClick={() => shiftMonth(-1)} className={navBtn}>
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <h1 className="flex-1 md:flex-none text-center px-1 text-lg md:text-[26px] font-extrabold">{thMonth(date)}</h1>
              <button
                type="button"
                aria-label="เดือนถัดไป"
                onClick={() => shiftMonth(1)}
                disabled={isThisMonth}
                className={navBtn}
              >
                <ChevronRight size={20} aria-hidden="true" />
              </button>
              <input
                type="month"
                value={`${year}-${pad(month)}`}
                max={`${today.getFullYear()}-${pad(today.getMonth() + 1)}`}
                onClick={openPicker}
                onChange={(e) => {
                  // Firefox/Safari บนจอคอมไม่มี picker เดือน → เป็นช่องพิมพ์ "2026-12" รับเฉพาะรูปแบบนี้
                  if (!/^\d{4}-\d{2}$/.test(e.target.value)) return;
                  const [y, m] = e.target.value.split("-").map(Number);
                  pick(new Date(y, m - 1, Math.min(date.getDate(), daysIn(y, m))));
                }}
                className={`${field} w-full md:w-auto`}
                aria-label="เลือกเดือน"
              />
            </div>
          )}
        </div>

        {isDaily && (
          <div role="group" aria-label="เลือกวัน" className="flex gap-2 items-center">
            <button type="button" aria-label="สัปดาห์ก่อน" onClick={() => pick(addDays(date, -7))} className={`${navBtn} hidden md:flex h-16`}>
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <div className="flex-1 grid grid-cols-7 gap-1 md:gap-2">
              {strip.map((d) => {
                const on = d.getTime() === date.getTime();
                return (
                  <button
                    key={d.getTime()}
                    type="button"
                    aria-pressed={on}
                    aria-label={thDay(d)}
                    onClick={() => pick(d)}
                    className={`min-h-15 md:min-h-16 rounded-card border flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2 ${
                      on ? "bg-canvas-night border-canvas-night text-white" : "bg-white border-hairline text-ink-secondary"
                    }`}
                  >
                    <span className="text-[11px] md:text-[13px] opacity-80">
                      {d.toLocaleDateString("th-TH", { weekday: "short" })}
                    </span>
                    <span className="text-[17px] md:text-xl font-extrabold">{d.getDate()}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* การ์ดหลัก */}
        <section
          aria-labelledby="total-h"
          className="bg-canvas-night text-white rounded-panel p-4 md:px-6 md:py-5 flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-x-10"
        >
          <div className="flex flex-col gap-3 md:flex-[1_1_360px]">
            <div className="flex justify-between items-end">
              <div>
                <h2 id="total-h" className="text-[13px] font-semibold text-ink-faint">
                  {isDaily ? `ใช้${isToday ? "วันนี้" : ""} · ${thDay(date)}` : isThisMonth ? "ใช้ไปเดือนนี้" : `ใช้ไป ${thMonth(date)}`}
                </h2>
                <p className="mt-1 text-[32px] md:text-[40px] font-extrabold tracking-tight text-primary leading-tight">
                  {baht(spent)}
                </p>
              </div>
              {isDaily && <p className="mb-1.5 text-[13px] text-hairline-strong">{totalCount} รายการ</p>}
            </div>
            {showBar && (
                <>
                  <div className="h-2.5 bg-[#3a3a3a] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${over ? "bg-amber-400" : "bg-primary"}`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                  {isDaily ? (
                    <p className="text-[13px] text-hairline-strong">
                      ใช้ได้วันละ {baht(dailyAllowance)} ให้งบเดือนนี้พอ ·{" "}
                      {over ? (
                        <b className="text-amber-300">⚠️ เกินไป {baht(spent - dailyAllowance)}</b>
                      ) : (
                        <>
                          เหลือวันนี้ <b className="text-white">{baht(dailyAllowance - spent)}</b>
                        </>
                      )}
                    </p>
                  ) : (
                    <div className="flex flex-wrap justify-between gap-x-3 text-[13px] text-hairline-strong">
                      <span>งบ {baht(budget)}</span>
                      {over ? (
                        <b className="text-amber-300">⚠️ เกินงบ {baht(-remaining)}</b>
                      ) : (
                        <span>
                          เหลือ <b className="text-white">{baht(remaining)}</b>
                          {daysLeft > 0 && ` · ${daysLeft} วัน`}
                        </span>
                      )}
                    </div>
                  )}
                </>
            )}
            {!isDaily && budget === 0 && (
              <button type="button" onClick={() => navigate("/setup")} className="self-start min-h-11 text-[13px] font-semibold text-primary">
                ยังไม่ได้ตั้งงบเดือนนี้ — ตั้งงบ →
              </button>
            )}
          </div>

          {!isDaily && (
            <div className="grid grid-cols-3 gap-2 md:gap-4 md:flex-[1_1_300px] border-t border-[#333] pt-3.5 md:border-0 md:pt-0">
              {[
                ["เฉลี่ย/วัน", baht(avgPerDay), ""],
                ["ใช้ได้อีก/วัน", daysLeft > 0 && budget > 0 ? baht(perDayLeft) : "–", ""],
                ["รายรับ", income > 0 ? `+${baht(income)}` : "–", "text-primary"],
              ].map(([label, value, color]) => (
                <div key={label} className="md:bg-[#262626] md:rounded-card md:p-3.5">
                  <p className="text-[11px] md:text-xs text-ink-faint">{label}</p>
                  <p className={`mt-0.5 md:mt-1 text-[15px] md:text-xl font-bold md:font-extrabold ${color}`}>{value}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="grid gap-4 md:gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] items-start">
          <section aria-labelledby="cat-h" className={`${card} p-4 md:p-5 flex flex-col gap-3.5 md:gap-4`}>
            <h2 id="cat-h" className="text-[15px] md:text-base font-extrabold">แยกตามหมวด</h2>
            {cats.length === 0 ? (
              <p className="text-sm text-ink-mute">ยังไม่มีรายจ่าย</p>
            ) : (
              cats.map((c, i) => (
                <div key={c.name} className="flex flex-col gap-1.5">
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="font-semibold truncate">
                      {icons[c.name] || "🏷️"} {c.name}
                    </span>
                    <span className="shrink-0">
                      <b>{baht(c.amount)}</b> <span className="text-xs text-ink-mute">{c.pct}%</span>
                    </span>
                  </div>
                  <div className="h-1.5 md:h-2 bg-[#efefef] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${i === 0 ? "bg-primary" : "bg-[#9aa3ad]"}`}
                      style={{ width: `${c.pct}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </section>

          <section aria-labelledby="tx-h" className="flex flex-col gap-2 md:gap-0">
            <div className="md:bg-white md:border md:border-hairline md:rounded-panel md:px-5 md:pt-5 md:pb-2">
              <div className="flex justify-between items-baseline mb-2 md:mb-1">
                <h2 id="tx-h" className="text-[15px] md:text-base font-extrabold">
                  {isDaily ? `รายการของ${isToday ? "วันนี้" : "วันนั้น"}` : "รายการ"}
                </h2>
                <span className="text-xs md:text-[13px] text-ink-mute">
                  {totalCount > transactions.length ? `${transactions.length} จาก ${totalCount} รายการ` : `${totalCount} รายการ`}
                </span>
              </div>
              <div className={`${card} px-4 md:border-0 md:rounded-none md:px-0`}>
                {groups.length === 0 && (
                  <div className="py-8 text-center flex flex-col items-center gap-1">
                    <p className="text-sm text-ink-mute">
                      ยังไม่ได้จดอะไร{isDaily ? (isToday ? "ในวันนี้" : "ในวันนั้น") : "ในเดือนนี้"}
                    </p>
                    <button type="button" onClick={() => navigate("/add")} className="min-h-11 text-sm font-bold text-primary-ink">
                      + จดรายการ
                    </button>
                  </div>
                )}
                {groups.map((g, gi) => (
                  <div key={g.key}>
                    {!isDaily && (
                      <p
                        className={`pt-3 pb-1.5 text-xs font-bold text-ink-mute flex justify-between ${
                          gi > 0 ? "border-t border-hairline" : ""
                        }`}
                      >
                        <span>{g.label}</span>
                        {g.spent > 0 && <span>−{baht(g.spent)}</span>}
                      </p>
                    )}
                    {g.items.map((tx, idx) => (
                      <div key={idx} className="flex items-center gap-3 py-2.5 md:py-3 border-t border-[#f3f3f3] first:border-t-0 md:first:border-t">
                        {isDaily && <span className="w-11 md:w-12 shrink-0 text-xs md:text-[13px] font-semibold text-ink-mute">{tx.date}</span>}
                        <div className="size-10 shrink-0 rounded-card bg-[#f5f5f5] flex items-center justify-center text-lg" aria-hidden="true">
                          {tx.icon || "🏷️"}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[15px] font-semibold truncate">{tx.item}</p>
                          <p className="md:hidden text-xs text-ink-mute mt-0.5 truncate">{tx.category}</p>
                        </div>
                        <span className="hidden md:block basis-44 shrink text-[13px] text-ink-mute truncate">{tx.category}</span>
                        <span className={`w-20 text-right text-[15px] font-bold ${tx.type === "income" ? "text-primary-ink" : ""}`}>
                          {tx.type === "income" ? "+" : "−"}
                          {Math.round(tx.amount).toLocaleString("th-TH")}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
                {isDaily && isToday && groups.length > 0 && (
                  <button
                    type="button"
                    onClick={() => navigate("/add")}
                    className="w-full min-h-12 border-t border-[#f3f3f3] text-sm font-bold text-primary-ink"
                  >
                    + จดรายการวันนี้
                  </button>
                )}
              </div>
            </div>
            {!isDaily && totalCount > transactions.length && (
              <button type="button" onClick={() => navigate("/")} className="min-h-11 text-sm font-bold text-primary-ink">
                ดูทั้งหมดในประวัติ →
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
