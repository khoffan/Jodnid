import { useEffect } from "react";
import { Link } from "react-router";
import { BarChart3, CalendarDays, Home, SlidersHorizontal } from "lucide-react";
import { useOverviewStore } from "../store/overview.store";
import LoadingSkeleton from "../../../common/components/loading/LoadindSkeleton";
import { StatCard } from "../components/dashboard/StatCard";
import { CategoryItem } from "../components/dashboard/CategoryItem";
import { ForecastCard } from "../components/dashboard/ForecastCard";

const RING = 2 * Math.PI * 64;

// showNav: แถบเมนูลอยของ LIFF — สาย web มี WebNavbar อยู่แล้ว
export const OverviewPage = ({ userId, showNav = true }) => {
  const { overviewStat, loading, error, forecast, fetchOverviewStat, fetchForecast } =
    useOverviewStore();

  useEffect(() => {
    if (userId) {
      const now = new Date();
      fetchOverviewStat(
        userId,
        now.getDate(),
        now.getMonth() + 1,
        now.getFullYear(),
      );
      fetchForecast();
    }
  }, [userId, fetchOverviewStat, fetchForecast]);

  if (loading) return <div className="p-5"><LoadingSkeleton /></div>;
  if (error) return <div className="p-10 text-center text-sm text-red-600">⚠️ {error}</div>;

  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - now.getDate() + 1; // รวมวันนี้ → ไม่มีวันเป็น 0
  const { monthlyTotal, budgetLimit } = overviewStat;
  const remaining = budgetLimit - monthlyTotal;
  const usedPercent = budgetLimit > 0 ? (monthlyTotal / budgetLimit) * 100 : 0;
  const pacePercent = (now.getDate() / daysInMonth) * 100; // ควรใช้ถึงวันนี้กี่ %
  const perDay = Math.max(remaining, 0) / daysLeft;
  const ringColor = usedPercent > 100 ? "#d93025" : "var(--color-primary)";

  return (
    <div className="pb-32">
      <section aria-label="งบเดือนนี้" className="bg-canvas-night text-white px-5 pt-8 pb-14 space-y-5">
        <div className="flex justify-between items-center">
          <h1 className="text-lg font-semibold">
            {now.toLocaleDateString("th-TH", { month: "long", year: "numeric" })}
          </h1>
          <span className="text-sm text-ink-faint">เหลือ {daysLeft} วัน (รวมวันนี้)</span>
        </div>

        <div className="flex items-center gap-5">
          <div className="relative w-37 h-37 shrink-0">
            <svg
              width="148"
              height="148"
              viewBox="0 0 148 148"
              role="img"
              aria-label={`ใช้งบไป ${usedPercent.toFixed(0)} เปอร์เซ็นต์`}
            >
              <circle cx="74" cy="74" r="64" fill="none" stroke="#3a3a3a" strokeWidth="12" />
              <circle
                cx="74"
                cy="74"
                r="64"
                fill="none"
                stroke={ringColor}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={`${(Math.min(usedPercent, 100) / 100) * RING} ${RING}`}
                transform="rotate(-90 74 74)"
              />
              {/* ขีดขาว = จุดที่ควรใช้ถึงวันนี้ ถ้าใช้ตามงบเท่าๆ กันทุกวัน */}
              <circle
                cx="74"
                cy="74"
                r="64"
                fill="none"
                stroke="#ffffff"
                strokeWidth="14"
                strokeDasharray={`2 ${RING}`}
                strokeDashoffset={-(pacePercent / 100) * RING}
                transform="rotate(-90 74 74)"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-extrabold tracking-tight">{usedPercent.toFixed(0)}%</span>
              <span className="text-xs text-ink-faint">ของงบ</span>
            </div>
          </div>
          <div className="space-y-1 min-w-0">
            <p className="text-sm text-ink-faint">{remaining < 0 ? "เกินงบแล้ว" : "เหลือใช้ได้"}</p>
            <p className={`text-3xl font-extrabold tracking-tight ${remaining < 0 ? "text-red-400" : "text-primary"}`}>
              ฿{Math.abs(remaining).toLocaleString()}
            </p>
            <p className="text-sm text-ink-faint">จากงบ ฿{budgetLimit.toLocaleString()}</p>
            <p className="text-xs text-ink-faint pt-1">ขีดขาว = ควรใช้ถึงวันนี้ ({pacePercent.toFixed(0)}%)</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <StatCard label="ใช้ได้วันละ" value={perDay} />
          <StatCard label="วันนี้" value={overviewStat.dailyTotal} />
          <StatCard label="เฉลี่ยต่อวัน" value={overviewStat.dailyAverage} />
        </div>
      </section>

      <main className="-mt-8 relative bg-canvas-soft rounded-t-3xl px-4 pt-5 space-y-3">
        <ForecastCard forecast={forecast} />
        <div className="flex justify-between items-center px-1">
          <h2 className="text-base font-bold text-ink">หมวดหมู่</h2>
          <Link to="/setup" className="text-sm font-semibold text-primary-ink">
            แก้งบ
          </Link>
        </div>
        {overviewStat.categories.length > 0 ? (
          <div className="grid grid-cols-2 gap-2.5">
            {overviewStat.categories.map((cat) => (
              <CategoryItem key={cat.name} cat={cat} />
            ))}
          </div>
        ) : (
          <p className="text-center py-6 text-ink-mute text-sm">ยังไม่มีข้อมูล</p>
        )}
      </main>

      {/* ทางไปหน้าอื่นของ LIFF (เดิมเข้าได้จากลิงก์ใน LINE เท่านั้น) */}
      {showNav && (
      <nav aria-label="เมนูหลัก" className="fixed bottom-5 inset-x-0 mx-auto max-w-md px-4">
        <div className="grid grid-cols-4 gap-1 bg-canvas-night rounded-full p-1.5 shadow-overlay">
          <Link
            to="/"
            aria-current="page"
            className="min-h-12 rounded-full bg-primary text-on-primary flex items-center justify-center gap-1.5 text-sm font-bold"
          >
            <Home size={18} aria-hidden="true" /> ภาพรวม
          </Link>
          <Link
            to="/summary/daily"
            aria-label="สรุปวันนี้"
            className="min-h-12 rounded-full text-hairline flex items-center justify-center"
          >
            <CalendarDays size={20} aria-hidden="true" />
          </Link>
          <Link
            to="/summary/monthly"
            aria-label="สรุปเดือนนี้"
            className="min-h-12 rounded-full text-hairline flex items-center justify-center"
          >
            <BarChart3 size={20} aria-hidden="true" />
          </Link>
          <Link
            to="/setup"
            aria-label="ตั้งงบ"
            className="min-h-12 rounded-full text-hairline flex items-center justify-center"
          >
            <SlidersHorizontal size={20} aria-hidden="true" />
          </Link>
        </div>
      </nav>
      )}
    </div>
  );
};
