import { useEffect, useState } from "react";
import { Link } from "react-router";
import { RefreshCw } from "lucide-react";
import useMonitoringStore from "../store/monitoring.store";
import useConfigStore from "../../systemConfiguration/store/system-config.store";
import { StatusCards } from "../../systemConfiguration/components/StatusCard";
import { Alert, Card, PageHeader } from "../../../common/components/ui";
import { btn } from "../../../common/lib/classes";

const RANGES = [
  { days: 1, label: "24h", long: "24 ชั่วโมง" },
  { days: 7, label: "7 วัน", long: "7 วัน" },
  { days: 30, label: "30 วัน", long: "30 วัน" },
];

const formatTime = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value ?? "-";
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
};

const Stat = ({ label, value, children }) => (
  <Card className="p-5 flex flex-col gap-2.5">
    <p className="text-[13px] font-medium text-muted">{label}</p>
    <p className="text-[32px] leading-none font-bold tracking-tight tabular-nums">{value}</p>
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
      <div
        className={`h-full ${warn ? "bg-amber-600" : "bg-green-600"}`}
        style={{ width: `${Math.min(100, value ?? 0)}%` }}
      />
    </div>
    <p className={`text-xs ${warn ? "text-amber-800" : "text-muted"}`}>{hint}</p>
  </div>
);

export const DashboardPage = () => {
  const { metrics, metricsError, fetchMetrics, recentErrors, fetchRecentErrors } =
    useMonitoringStore();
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
      <div role="group" aria-label="Range" className="flex bg-white border border-field rounded-[10px] p-[3px] gap-0.5">
        {RANGES.map((item) => (
          <button
            key={item.days}
            type="button"
            onClick={() => setDays(item.days)}
            aria-pressed={item.days === days}
            className={`h-9 min-w-11 px-3.5 rounded-[7px] transition-colors ${
              item.days === days ? "bg-ink text-white font-semibold" : "text-ink-soft hover:bg-line-soft"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <button type="button" onClick={reload} className={btn.secondary}>
        <RefreshCw size={16} />
        Reload
      </button>
    </PageHeader>
  );

  if (metricsError) {
    return (
      <div className="px-4 sm:px-8 py-7 max-w-[1120px] space-y-6">
        {header}
        <Alert title="ดึงข้อมูลสรุปไม่สำเร็จ">{metricsError}</Alert>
      </div>
    );
  }

  if (!metrics) {
    return (
      <div className="px-4 sm:px-8 py-7 max-w-[1120px] space-y-6">
        {header}
        <p className="text-muted">กำลังโหลดข้อมูลสรุป...</p>
      </div>
    );
  }

  const { users, transactions, ocr, errors_in_range: errors } = metrics;
  const onboardedPct = users.total ? Math.round((users.onboarded / users.total) * 100) : 0;
  const sources = transactions.sources_this_month || {};
  const sourceTotal = Object.values(sources).reduce((sum, n) => sum + n, 0);
  const webPct = sourceTotal
    ? Math.round((((sources.web || 0) + (sources.web_image || 0)) / sourceTotal) * 100)
    : null;
  const successWarn = ocr.success_rate !== null && ocr.success_rate < 90;
  const mismatchWarn = ocr.total_mismatch_rate !== null && ocr.total_mismatch_rate >= 10;

  return (
    <div className="px-4 sm:px-8 py-7 max-w-[1120px] space-y-6">
      {header}

      <div className="space-y-2">
        <StatusCards status={status} />
        <Link to="/configs" className="inline-block text-[13px] font-medium text-brand hover:text-brand-hover">
          เปิด-ปิดสวิตช์ระบบใน Configs →
        </Link>
      </div>

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="ผู้ใช้ทั้งหมด" value={users.total.toLocaleString()}>
          <p className="text-[13px] font-medium text-brand">
            +{users.new_in_range.toLocaleString()} คนใหม่ใน {range.long}
          </p>
        </Stat>
        <Stat label="ตั้งค่าเริ่มต้นแล้ว" value={users.onboarded.toLocaleString()}>
          <div className="h-1.5 rounded-full bg-line-soft overflow-hidden">
            <div className="h-full bg-green-600" style={{ width: `${onboardedPct}%` }} />
          </div>
          <p className="text-[13px] text-muted">
            {onboardedPct}% · {(users.total - users.onboarded).toLocaleString()} คนยังไม่ตั้งงบ
          </p>
        </Stat>
        <Stat label="รายการเดือนนี้" value={transactions.this_month.toLocaleString()}>
          <p className="text-[13px] text-muted">วันนี้ {transactions.today.toLocaleString()} รายการ</p>
          {webPct !== null && (
            <p className="text-[13px] text-muted">จดจากเว็บ {webPct}% · LINE {100 - webPct}%</p>
          )}
        </Stat>
        <Stat label="ยอดรวมเดือนนี้" value={`฿${transactions.amount_this_month.toLocaleString()}`}>
          <p className="text-[13px] text-muted">
            โหมดบันทึกด่วน {users.bypass_mode.toLocaleString()} คน
          </p>
        </Stat>
      </div>

      <div className="flex flex-wrap gap-4 items-stretch">
        <Card aria-labelledby="ocr-quality" className="flex-[1_1_420px] min-w-0 px-5 py-5 space-y-5">
          <div className="flex justify-between items-baseline gap-3">
            <h2 id="ocr-quality" className="text-base font-semibold">
              Receipt OCR quality
            </h2>
            <span className="text-xs text-muted">จากตัวอย่าง {ocr.sample_size} รูป</span>
          </div>
          <Meter
            label="อ่านสำเร็จ"
            value={ocr.success_rate}
            warn={successWarn}
            hint="เป้า ≥ 90%"
          />
          <Meter
            label="ยอดไม่ลงตัว (ต้องให้ผู้ใช้ยืนยันเอง)"
            value={ocr.total_mismatch_rate}
            warn={mismatchWarn}
            hint={`${mismatchWarn ? "เกินเกณฑ์ 10%" : "เกณฑ์ < 10%"} · ${ocr.total_mismatched} รายการ`}
          />
          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-line-soft">
            <div className="space-y-1">
              <p className="text-xs text-muted">เวลาเฉลี่ย (median)</p>
              <p className="text-xl font-semibold tabular-nums">
                {ocr.median_latency_ms === null ? "-" : `${ocr.median_latency_ms.toLocaleString()} ms`}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted">ข้อผิดพลาดระดับ ERROR</p>
              <p className={`text-xl font-semibold tabular-nums ${errors > 0 ? "text-red-700" : ""}`}>
                {errors}
              </p>
            </div>
          </div>
        </Card>

        <Card aria-labelledby="recent-errors" className="flex-[1.3_1_480px] min-w-0 pt-5 pb-2 flex flex-col">
          <div className="flex justify-between items-baseline gap-3 px-5 pb-3">
            <h2 id="recent-errors" className="text-base font-semibold">
              Recent errors
            </h2>
            <Link to="/logs" className="text-[13px] font-medium text-brand hover:text-brand-hover">
              ดูทั้งหมดใน Logs →
            </Link>
          </div>
          {recentErrors.length === 0 ? (
            <p className="px-5 py-6 border-t border-line-soft text-muted">ไม่มี error ล่าสุด</p>
          ) : (
            recentErrors.map((log) => (
              <div
                key={log.id}
                className="grid grid-cols-[64px_minmax(0,150px)_minmax(0,1fr)] gap-3 px-5 py-2.5 border-t border-line-soft items-baseline"
              >
                <span className="font-mono text-xs text-muted">{formatTime(log.timestamp)}</span>
                <span className="font-mono text-xs truncate">{log.module}</span>
                <span className="truncate" title={log.message}>
                  {log.message}
                </span>
              </div>
            ))
          )}
        </Card>
      </div>
    </div>
  );
};
