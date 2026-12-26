import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Download, Search, X } from "lucide-react";
import useMonitoringStore, { PAGE_SIZE } from "../store/monitoring.store";
import { Alert, Card, EmptyRow, PageHeader, Pager } from "../../../common/components/ui";
import { btn } from "../../../common/lib/classes";
import { fullTime, shortId, shortTime } from "../../../common/lib/format";

const LEVEL_STYLE = {
  ERROR: "bg-red-50 text-red-800",
  CRITICAL: "bg-red-900 text-white",
  WARNING: "bg-amber-50 text-amber-800",
  INFO: "bg-blue-50 text-blue-800",
};

const LEVELS = [
  { value: "", label: "ทั้งหมด" },
  { value: "ERROR", label: "ERROR" },
  { value: "CRITICAL", label: "CRITICAL" },
  { value: "WARNING", label: "WARNING" },
  { value: "INFO", label: "INFO" },
];

const RANGES = [
  { value: "", label: "ทั้งหมด" },
  { value: "1", label: "24 ชั่วโมง" },
  { value: "7", label: "7 วัน" },
  { value: "30", label: "30 วัน" },
];

const AUTO_REFRESH_MS = 30_000;

const LevelChip = ({ level }) => (
  <span
    className={`px-2 py-0.5 rounded-md text-[11px] font-bold tracking-wide ${
      LEVEL_STYLE[level] ?? "bg-line-soft text-ink-soft"
    }`}
  >
    {level}
  </span>
);

// ส่งออกเฉพาะหน้าที่เห็น — ไม่ต้องมี endpoint ใหม่ (ทั้งก้อนใช้ตัวกรอง + เลื่อนหน้าเอา)
const exportCsv = (logs) => {
  const cell = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const rows = [["timestamp", "level", "module", "message", "user_id"]].concat(
    logs.map((log) => [log.timestamp, log.level, log.module, log.message, log.user_id]),
  );
  const blob = new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `jodnid-logs-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
};

const LogDetail = ({ log, onClose }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard?.writeText(JSON.stringify(log, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <Card aria-labelledby="h-detail" className="p-[18px] flex flex-col gap-3.5 sticky top-0">
      <div className="flex items-center gap-2.5">
        <LevelChip level={log.level} />
        <h2 id="h-detail" className="font-mono text-[15px] font-medium truncate">
          {log.module}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดรายละเอียด"
          className="ml-auto w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:bg-line-soft"
        >
          <X size={16} />
        </button>
      </div>
      <p className="text-[15px] font-medium break-words">{log.message}</p>
      <dl className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]">
        <dt className="text-muted">เวลา</dt>
        <dd className="font-mono text-xs">{fullTime(log.timestamp)}</dd>
        <dt className="text-muted">ผู้ใช้</dt>
        <dd>
          {log.user_id ? (
            <Link to={`/users?search=${encodeURIComponent(log.user_id)}`} className="font-mono text-xs text-brand hover:underline">
              {shortId(log.user_id)} · เปิดในหน้า Users
            </Link>
          ) : (
            "—"
          )}
        </dd>
        <dt className="text-muted">Env</dt>
        <dd className="font-mono text-xs">{log.environment ?? "—"}</dd>
      </dl>
      {log.payload && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted">PAYLOAD</p>
          <pre className="m-0 p-3 bg-surface-soft border border-line-soft rounded-[10px] font-mono text-xs leading-relaxed whitespace-pre-wrap break-words max-h-64 overflow-y-auto">
            {JSON.stringify(log.payload, null, 2)}
          </pre>
        </div>
      )}
      {log.stack_trace && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted">STACK TRACE</p>
          <pre className="m-0 p-3 bg-night text-night-text rounded-[10px] font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-words max-h-72 overflow-y-auto">
            {log.stack_trace}
          </pre>
        </div>
      )}
      <button type="button" onClick={copy} className={`${btn.secondary} h-10`}>
        {copied ? "คัดลอกแล้ว" : "คัดลอก JSON"}
      </button>
    </Card>
  );
};

export const SystemLogPage = () => {
  const { logs, logTotal, logOffset, logModules, filters, isLoading, error, fetchLogs, setFilter, nextPage, prevPage } =
    useMonitoringStore();
  const [params] = useSearchParams();
  const [selectedId, setSelectedId] = useState(params.get("id"));
  const [searchDraft, setSearchDraft] = useState(filters.search);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // ลิงก์จากหน้าอื่น: ?user= (หน้า Users) / ?module= (ประวัติการแก้ไขในหน้า Configs)
  // เปิดหน้าตรงๆ = ล้างสองตัวกรองนี้
  const urlUser = params.get("user") ?? "";
  const urlModule = params.get("module") ?? "";
  useEffect(() => {
    setFilter({ user: urlUser, module: urlModule });
  }, [urlUser, urlModule, setFilter]);

  // อัปเดตอัตโนมัติเฉพาะตอนดูหน้าแรก — หน้าถัดไปถ้าเลื่อนเองข้อมูลจะขยับหนีมือ
  useEffect(() => {
    if (!autoRefresh || logOffset !== 0) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") fetchLogs(0, { silent: true });
    }, AUTO_REFRESH_MS);
    return () => clearInterval(timer);
  }, [autoRefresh, logOffset, fetchLogs]);

  const selected = logs.find((log) => log.id === selectedId) ?? null;

  // J / K เลื่อนแถวที่เลือก, Esc ปิดรายละเอียด — ไม่ทำงานตอนพิมพ์ในช่องค้นหา
  const onKey = useCallback(
    (e) => {
      if (e.target.closest("input, select, textarea") || e.metaKey || e.ctrlKey) return;
      const index = logs.findIndex((log) => log.id === selectedId);
      if (e.key === "j" && logs.length) setSelectedId(logs[Math.min(logs.length - 1, index + 1)].id);
      if (e.key === "k" && logs.length) setSelectedId(logs[Math.max(0, index - 1)].id);
      if (e.key === "Escape") setSelectedId(null);
    },
    [logs, selectedId],
  );
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onKey]);

  const from = logTotal === 0 ? 0 : logOffset + 1;
  const to = Math.min(logOffset + PAGE_SIZE, logTotal);

  return (
    <div className="page">
      <PageHeader title="Logs" subtitle="telemetry ของ OCR, cron และข้อผิดพลาดที่เกิดขึ้นจริง · เวลาไทย">
        <label className="flex items-center gap-2 text-[13px] text-ink-soft">
          <input
            type="checkbox"
            checked={autoRefresh}
            onChange={(e) => setAutoRefresh(e.target.checked)}
            className="w-4 h-4 accent-brand"
          />
          อัปเดตอัตโนมัติทุก 30 วิ
        </label>
        <button type="button" onClick={() => exportCsv(logs)} disabled={!logs.length} className={`${btn.secondary} h-10`}>
          <Download size={16} />
          Export CSV
        </button>
      </PageHeader>

      <Card className="p-2.5 flex gap-2.5 items-center">
        <div role="group" aria-label="ระดับ" className="flex bg-canvas rounded-[10px] p-[3px] gap-0.5">
          {LEVELS.map((level) => (
            <button
              key={level.value || "all"}
              type="button"
              onClick={() => setFilter({ level: level.value })}
              aria-pressed={filters.level === level.value}
              className={`h-8 min-w-11 px-3 rounded-[7px] text-[13px] transition-colors ${
                filters.level === level.value ? "bg-ink text-white font-semibold" : "text-ink-soft hover:bg-white"
              }`}
            >
              {level.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 h-10 px-2.5 border border-field rounded-[10px] text-[13px] text-muted">
          Module
          <select
            value={filters.module}
            onChange={(e) => setFilter({ module: e.target.value })}
            className="bg-transparent outline-none text-ink font-mono text-[13px] max-w-52"
          >
            <option value="">ทุก module</option>
            {logModules.map((moduleName) => (
              <option key={moduleName} value={moduleName}>
                {moduleName}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 h-10 px-2.5 border border-field rounded-[10px] text-[13px] text-muted">
          ช่วงเวลา
          <select
            value={filters.days}
            onChange={(e) => setFilter({ days: e.target.value })}
            className="bg-transparent outline-none text-ink"
          >
            {RANGES.map((range) => (
              <option key={range.value} value={range.value}>
                {range.label}
              </option>
            ))}
          </select>
        </label>
        {filters.user && (
          <span className="flex items-center gap-1.5 h-10 pl-3 pr-1 rounded-[10px] bg-brand-soft text-[13px]">
            ผู้ใช้ <span className="font-mono text-xs">{shortId(filters.user)}</span>
            <button
              type="button"
              onClick={() => setFilter({ user: "" })}
              aria-label="ล้างตัวกรองผู้ใช้"
              className="w-8 h-8 rounded-md flex items-center justify-center hover:bg-black/5"
            >
              <X size={14} />
            </button>
          </span>
        )}
        <form
          className="flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            setFilter({ search: searchDraft });
          }}
        >
          <label className="flex items-center gap-2 h-10 px-3 border border-field rounded-[10px] text-muted focus-within:border-brand">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="ค้นหาในข้อความ แล้วกด Enter…"
              aria-label="ค้นหา log"
              className="flex-1 min-w-0 bg-transparent outline-none text-ink"
            />
          </label>
        </form>
      </Card>

      {error && <Alert title="ดึง log ไม่สำเร็จ">{error}</Alert>}

      <div className={`grid gap-4 items-start ${selected ? "grid-cols-[minmax(0,1fr)_400px]" : "grid-cols-1"}`}>
        <Card aria-label="รายการ log" className="overflow-hidden">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col" style={{ width: "14%" }}>เวลา</th>
                <th scope="col" style={{ width: "10%" }}>ระดับ</th>
                <th scope="col" style={{ width: "17%" }}>Module</th>
                <th scope="col" style={{ width: "46%" }}>ข้อความ</th>
                <th scope="col" style={{ width: "13%" }}>ผู้ใช้</th>
              </tr>
            </thead>
            <tbody>
              {!isLoading &&
                logs.map((log) => {
                  const active = log.id === selectedId;
                  return (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedId(active ? null : log.id)}
                      className={`cursor-pointer ${active ? "[&>td]:bg-brand-soft" : "hover:[&>td]:bg-surface-soft"}`}
                    >
                      <td className="font-mono text-xs text-muted whitespace-nowrap">{shortTime(log.timestamp)}</td>
                      <td>
                        <LevelChip level={log.level} />
                      </td>
                      <td className="font-mono text-xs truncate max-w-0" title={log.module}>
                        {log.module}
                      </td>
                      <td className="break-words">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(active ? null : log.id);
                          }}
                          aria-expanded={active}
                          className="text-left hover:underline"
                        >
                          {log.message}
                        </button>
                      </td>
                      <td className="font-mono text-xs text-muted whitespace-nowrap">{shortId(log.user_id)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
          {isLoading && <EmptyRow>กำลังโหลด...</EmptyRow>}
          {!isLoading && logs.length === 0 && <EmptyRow>ไม่พบ log ตามเงื่อนไข</EmptyRow>}
          <Pager
            from={from}
            to={to}
            total={logTotal}
            unit="แถว"
            onPrev={prevPage}
            onNext={nextPage}
            canPrev={logOffset > 0}
            canNext={logOffset + PAGE_SIZE < logTotal}
          />
          <p className="px-5 pb-3 -mt-1 text-xs text-muted">
            ใช้ <kbd className="font-mono border border-field rounded px-1 bg-white">J</kbd>{" "}
            <kbd className="font-mono border border-field rounded px-1 bg-white">K</kbd> เลื่อนแถว ·{" "}
            <kbd className="font-mono border border-field rounded px-1 bg-white">Esc</kbd> ปิดรายละเอียด
          </p>
        </Card>
        {selected && <LogDetail log={selected} onClose={() => setSelectedId(null)} />}
      </div>
    </div>
  );
};
