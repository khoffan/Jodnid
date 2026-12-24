import { useEffect, useState } from "react";
import { Link } from "react-router";
import { RefreshCw } from "lucide-react";
import useMonitoringStore from "../store/monitoring.store";
import useConfigStore from "../../systemConfiguration/store/system-config.store";
import { StatusCards } from "../../systemConfiguration/components/StatusCard";
import { Alert, Card, PageHeader } from "../../../common/components/ui";
import { btn } from "../../../common/lib/classes";
import { num, shortTime } from "../../../common/lib/format";

const RANGES = [
  { days: 1, label: "24h", long: "24 ชั่วโมง" },
  { days: 7, label: "7 วัน", long: "7 วัน" },
  { days: 30, label: "30 วัน", long: "30 วัน" },
];

const Stat = ({ label, value, children }) => (
  <Card className="p-[18px] flex flex-col gap-2">
    <p className="text-[13px] text-muted">{label}</p>
    <p className="text-[30px] leading-none font-bold tracking-tight tabular-nums">{value}</p>
    {children}
  </Card>
);

// แถบเทียบกับเกณฑ์ — tone เปลี่ยนเมื่อหลุดเกณฑ์
const Meter = ({ label, value, warn, hint }) => (
  <div className="space-y-2">
    <div className="flex justify-between gap-3">
      <span>{label}</span>
      <span className={`font-semibold tabular-nums ${warn ? "text-amber-800" : ""}`}>
        {value === null ? "-" : `${value}%`}
      </span>
    </div>
    <div className="h-2 rounded-full bg-line-soft overflow-hidden">
      <div className={`h-full ${warn ? "bg-amber-600" : "bg-green-600"}`} style={{ width: `${Math.min(100, value ?? 0)}%` }} />
    </div>
    <p className={`text-xs ${warn ? "text-amber-800" : "text-muted"}`}>{hint}</p>
  </div>
);

// รายการต่อวัน 7 วันล่าสุด แยกพิมพ์ / สแกน
const DailyChart = ({ daily }) => {
  const max = Math.max(1, ...daily.map((d) => d.text + d.scan));
  return (
    <Card aria-labelledby="h-daily" className="px-5 py-[18px] flex flex-col gap-3.5">
      <div className="flex items-baseline gap-3">
        <h2 id="h-daily" className="text-[15px] font-semibold">
          รายการต่อวัน
        </h2>
        <span className="ml-auto flex gap-3 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-brand" aria-hidden="true" />
            พิมพ์
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-green-300" aria-hidden="true" />
            สแกน
          </span>
        </span>
      </div>
      <div className="grid grid-cols-7 gap-3.5 items-end h-[150px] border-b border-line">
        {daily.map((d) => (
          <div
            key={d.date}
            className="h-full flex flex-col justify-end"
            title={`${d.date}: พิมพ์ ${d.text} · สแกน ${d.scan}`}
          >
            <div className="bg-green-300 rounded-t" style={{ height: `${(d.scan / max) * 100}%` }} />
            <div className={`bg-brand ${d.scan ? "" : "rounded-t"}`} style={{ height: `${(d.text / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-3.5 text-xs text-muted text-center -mt-1.5">
        {daily.map((d) => (
          <span key={d.date}>
            {new Date(`${d.date}T00:00`).toLocaleDateString("th-TH", { weekday: "short", day: "numeric" })}
            <span className="block tabular-nums text-ink-soft">{d.text + d.scan}</span>
          </span>
        ))}
      </div>
    </Card>
  );
};

// ผลของ cron ดูจาก log บรรทัดสรุปตอนจบ — ถูกเรียกเกินวันละครั้ง = Apps Script retry (แจ้งเตือนซ้ำ)
const CronTable = ({ cron }) => (
  <Card aria-labelledby="h-cron" className="overflow-hidden">
    <div className="flex items-baseline px-4 pt-4 pb-3">
      <h2 id="h-cron" className="text-[15px] font-semibold">
        Cron jobs
      </h2>
      <span className="ml-auto text-xs text-muted">จาก log บรรทัดสรุปของแต่ละรอบ</span>
    </div>
    <table className="admin-table">
      <thead>
        <tr>
          <th scope="col" style={{ width: "34%" }}>Job</th>
          <th scope="col" style={{ width: "24%" }}>ล่าสุด</th>
          <th scope="col" style={{ width: "42%" }}>ผล</th>
        </tr>
      </thead>
      <tbody>
        {cron.map((job) => {
          const repeated = job.runs_that_day > 1;
          return (
            <tr key={job.module}>
              <th scope="row" className="font-mono text-xs font-normal text-left">
                {job.path}
              </th>
              <td className="whitespace-nowrap">{job.last_run ? shortTime(job.last_run) : "—"}</td>
              <td className={job.level === "ERROR" || repeated ? "text-amber-800" : "text-ink-soft"}>
                <span className="block truncate" title={job.message ?? ""}>
                  {repeated ? `⚠️ ถูกเรียก ${job.runs_that_day} รอบในวันนั้น` : job.message ?? "ยังไม่เคยรัน"}
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </Card>
);

export const DashboardPage = () => {
  const { metrics, metricsError, fetchMetrics, recentErrors, fetchRecentErrors } = useMonitoringStore();
  const { status, fetchStatus } = useConfigStore();
  const [days, setDays] = useState(7);

  useEffect(() => {
    fetchMetrics(days);
  }, [fetchMetrics, days]);

  useEffect(() => {
    fetchStatus();
    fetchRecentErrors();
  }, [fetchStatus, fetchRecentErrors]);

  const reload = () => {
    fetchMetrics(days);
    fetchStatus();
    fetchRecentErrors();
  };

  const range = RANGES.find((item) => item.days === days) ?? RANGES[1];

  const header = (
    <PageHeader title="Overview" subtitle={`ภาพรวมระบบย้อนหลัง ${range.long}`}>
      <div role="group" aria-label="ช่วงเวลา" className="flex bg-white border border-field rounded-[10px] p-[3px] gap-0.5">
        {RANGES.map((item) => (
          <button
            key={item.days}
            type="button"
            onClick={() => setDays(item.days)}
            aria-pressed={item.days === days}
            className={`h-[34px] min-w-13 px-3 rounded-[7px] transition-colors ${
              item.days === days ? "bg-ink text-white font-semibold" : "text-ink-soft hover:bg-line-soft"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <button type="button" onClick={reload} className={`${btn.secondary} h-10`}>
        <RefreshCw size={16} />
        Reload
      </button>
    </PageHeader>
  );

  if (metricsError || !metrics) {
    return (
      <div className="page">
        {header}
        {metricsError ? (
          <Alert title="ดึงข้อมูลสรุปไม่สำเร็จ">{metricsError}</Alert>
        ) : (
          <p className="text-muted">กำลังโหลดข้อมูลสรุป...</p>
        )}
      </div>
    );
  }

  const { users, transactions, ocr, errors_in_range: errors } = metrics;
  const onboardedPct = users.total ? Math.round((users.onboarded / users.total) * 100) : 0;
  const successWarn = ocr.success_rate !== null && ocr.success_rate < 90;
  const mismatchWarn = ocr.total_mismatch_rate !== null && ocr.total_mismatch_rate >= 10;
  const sources = transactions.sources_this_month ?? {};
  const scanned = Object.entries(sources)
    .filter(([key]) => key.includes("image"))
    .reduce((sum, [, n]) => sum + n, 0);
  const scanPct = transactions.this_month ? Math.round((scanned / transactions.this_month) * 100) : 0;
  const avgPerUser = users.total ? Math.round(transactions.amount_this_month / users.total) : 0;

  return (
    <div className="page">
      {header}

      <div className="space-y-2">
        <StatusCards status={status} metrics={metrics} />
        <Link to="/configs" className="inline-block text-[13px] font-medium text-brand hover:text-brand-hover">
          เปิด-ปิดสวิตช์ระบบใน Configs →
        </Link>
      </div>

      <div className="grid grid-cols-4 gap-4">
        <Stat label="ผู้ใช้ทั้งหมด" value={num(users.total)}>
          <p className="text-[13px] font-medium text-brand">
            +{num(users.new_in_range)} คนใหม่ใน {range.long}
          </p>
        </Stat>
        <Stat label="ตั้งค่าเริ่มต้นแล้ว" value={num(users.onboarded)}>
          <div className="h-1.5 rounded-full bg-line-soft overflow-hidden">
            <div className="h-full bg-green-600" style={{ width: `${onboardedPct}%` }} />
          </div>
          <p className="text-[13px] text-muted">
            {onboardedPct}% · {num(users.total - users.onboarded)} คนยังไม่ตั้งงบ
          </p>
        </Stat>
        <Stat label="รายการเดือนนี้" value={num(transactions.this_month)}>
          <p className="text-[13px] text-muted">
            วันนี้ {num(transactions.today)} รายการ · สแกน {scanPct}%
          </p>
        </Stat>
        <Stat label="ยอดรวมเดือนนี้" value={`฿${num(Math.round(transactions.amount_this_month))}`}>
          <p className="text-[13px] text-muted">เฉลี่ย ฿{num(avgPerUser)} ต่อผู้ใช้</p>
        </Stat>
      </div>

      <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-4 items-start">
        <div className="space-y-4">
          <DailyChart daily={metrics.daily ?? []} />
          <Card aria-labelledby="h-ocr" className="px-5 py-[18px] grid grid-cols-2 gap-x-7 gap-y-4">
            <div className="col-span-2 flex items-baseline">
              <h2 id="h-ocr" className="text-[15px] font-semibold">
                Receipt OCR quality
              </h2>
              <span className="ml-auto text-xs text-muted">จากตัวอย่าง {ocr.sample_size} รูป</span>
            </div>
            <Meter label="อ่านสำเร็จ" value={ocr.success_rate} warn={successWarn} hint="เป้า ≥ 90%" />
            <Meter
              label="ยอดไม่ลงตัว"
              value={ocr.total_mismatch_rate}
              warn={mismatchWarn}
              hint={`${mismatchWarn ? "เกินเกณฑ์ 10%" : "เกณฑ์ < 10%"} · ${ocr.total_mismatched} รายการ`}
            />
            <div className="pt-3 border-t border-line-soft">
              <p className="text-xs text-muted">เวลาเฉลี่ย (median)</p>
              <p className="text-xl font-semibold tabular-nums">
                {ocr.median_latency_ms === null ? "-" : `${num(ocr.median_latency_ms)} ms`}
              </p>
            </div>
            <div className="pt-3 border-t border-line-soft">
              <p className="text-xs text-muted">ERROR ใน {range.long}</p>
              <p className={`text-xl font-semibold tabular-nums ${errors > 0 ? "text-red-700" : ""}`}>{errors}</p>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <CronTable cron={metrics.cron ?? []} />
          <Card aria-labelledby="h-err" className="overflow-hidden">
            <div className="flex items-baseline px-4 pt-4 pb-3">
              <h2 id="h-err" className="text-[15px] font-semibold">
                Recent errors
              </h2>
              <Link to="/logs" className="ml-auto text-[13px] font-medium text-brand hover:text-brand-hover">
                ดูทั้งหมดใน Logs →
              </Link>
            </div>
            {recentErrors.length === 0 ? (
              <p className="px-4 py-6 border-t border-line-soft text-muted">ไม่มี error ล่าสุด</p>
            ) : (
              recentErrors.map((log) => (
                <Link
                  key={log.id}
                  to={`/logs?id=${log.id}`}
                  className="grid grid-cols-[96px_140px_minmax(0,1fr)] gap-3 px-4 py-2.5 border-t border-line-soft items-baseline text-[13px] hover:bg-surface-soft"
                >
                  <span className="font-mono text-xs text-muted whitespace-nowrap">{shortTime(log.timestamp)}</span>
                  <span className="font-mono text-xs truncate">{log.module}</span>
                  <span className="truncate" title={log.message}>
                    {log.message}
                  </span>
                </Link>
              ))
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};
