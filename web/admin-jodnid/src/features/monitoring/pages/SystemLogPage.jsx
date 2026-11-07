import { Fragment, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, RefreshCw, Search } from "lucide-react";
import useMonitoringStore, { PAGE_SIZE } from "../store/monitoring.store";
import { Alert, Card, EmptyRow, PageHeader, Pager } from "../../../common/components/ui";
import { btn } from "../../../common/lib/classes";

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

const formatTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("th-TH");
};

export const SystemLogPage = () => {
  const {
    logs,
    logTotal,
    logOffset,
    logModules,
    filters,
    isLoading,
    error,
    fetchLogs,
    setFilter,
    nextPage,
    prevPage,
  } = useMonitoringStore();
  const [expandedId, setExpandedId] = useState(null);
  const [searchDraft, setSearchDraft] = useState("");

  useEffect(() => {
    fetchLogs(0);
  }, [fetchLogs]);

  const from = logTotal === 0 ? 0 : logOffset + 1;
  const to = Math.min(logOffset + PAGE_SIZE, logTotal);

  return (
    <div className="px-4 sm:px-8 py-7 max-w-[1120px] space-y-5">
      <PageHeader
        title="Logs"
        subtitle="telemetry ของ OCR และข้อผิดพลาดที่เกิดขึ้นจริง โดยไม่ต้องเปิดฐานข้อมูล"
      >
        <button type="button" onClick={() => fetchLogs(logOffset)} className={btn.secondary}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </PageHeader>

      <Card className="p-3 flex flex-wrap gap-2.5 items-center">
        <div role="group" aria-label="Level" className="flex flex-wrap bg-canvas rounded-[10px] p-[3px] gap-0.5">
          {LEVELS.map((level) => (
            <button
              key={level.value || "all"}
              type="button"
              onClick={() => setFilter({ level: level.value })}
              aria-pressed={filters.level === level.value}
              className={`h-[34px] min-w-11 px-3 rounded-[7px] text-[13px] transition-colors ${
                filters.level === level.value
                  ? "bg-ink text-white font-semibold"
                  : "text-ink-soft hover:bg-white"
              }`}
            >
              {level.label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 h-10 px-2.5 border border-field rounded-[10px] text-muted">
          <span className="text-[13px]">Module</span>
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

        <form
          className="flex-[1_1_240px]"
          onSubmit={(e) => {
            e.preventDefault();
            setFilter({ search: searchDraft });
          }}
        >
          <label className="flex items-center gap-2 h-10 px-3 border border-field rounded-[10px] text-muted focus-within:border-brand">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Search messages</span>
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="ค้นหาในข้อความ แล้วกด Enter..."
              className="flex-1 min-w-0 bg-transparent outline-none text-ink"
            />
          </label>
        </form>
      </Card>

      {error && <Alert title="ดึง log ไม่สำเร็จ">{error}</Alert>}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left border-collapse">
            <thead>
              <tr className="bg-surface-soft text-muted text-xs">
                <th className="px-5 py-2.5 font-medium w-44">เวลา</th>
                <th className="px-3 py-2.5 font-medium w-28">ระดับ</th>
                <th className="px-3 py-2.5 font-medium w-48">Module</th>
                <th className="px-3 py-2.5 font-medium">ข้อความ</th>
                <th className="px-5 py-2.5 w-10">
                  <span className="sr-only">Expand</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {!isLoading &&
                logs.map((log) => {
                  const open = expandedId === log.id;
                  const toggle = () => setExpandedId(open ? null : log.id);
                  return (
                    <Fragment key={log.id}>
                      <tr
                        onClick={toggle}
                        className={`border-t border-line-soft cursor-pointer align-top ${
                          open ? "bg-surface-soft" : "hover:bg-surface-soft/60"
                        }`}
                      >
                        <td className="px-5 py-3 font-mono text-xs text-muted whitespace-nowrap">
                          {formatTime(log.timestamp)}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold tracking-wide ${
                              LEVEL_STYLE[log.level] ?? "bg-line-soft text-ink-soft"
                            }`}
                          >
                            {log.level}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-mono text-xs whitespace-nowrap">{log.module}</td>
                        <td className="px-3 py-3 break-words">{log.message}</td>
                        <td className="px-5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle();
                            }}
                            aria-expanded={open}
                            aria-label={open ? "Collapse" : "Expand"}
                            className="w-7 h-7 inline-flex items-center justify-center rounded-md text-muted hover:bg-line-soft"
                          >
                            {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          </button>
                        </td>
                      </tr>
                      {open && (
                        <tr className="bg-surface-soft">
                          <td colSpan={5} className="px-5 pb-4 pt-0 space-y-2">
                            {log.user_id && (
                              <p className="text-xs text-muted">
                                user_id <span className="font-mono text-ink">{log.user_id}</span>
                              </p>
                            )}
                            {log.payload && (
                              <pre className="bg-night text-[#d7e3da] rounded-[10px] px-4 py-3.5 font-mono text-xs leading-relaxed overflow-x-auto">
                                {JSON.stringify(log.payload, null, 2)}
                              </pre>
                            )}
                            {log.stack_trace && (
                              <pre className="bg-red-50 text-red-800 rounded-[10px] px-4 py-3.5 font-mono text-xs overflow-x-auto">
                                {log.stack_trace}
                              </pre>
                            )}
                            {!log.user_id && !log.payload && !log.stack_trace && (
                              <p className="text-xs text-muted">ไม่มีรายละเอียดเพิ่มเติม</p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
            </tbody>
          </table>
          {isLoading && <EmptyRow>กำลังโหลด...</EmptyRow>}
          {!isLoading && logs.length === 0 && <EmptyRow>ไม่พบข้อมูลตามเงื่อนไขที่เลือก</EmptyRow>}
        </div>

        <Pager
          from={from}
          to={to}
          total={logTotal}
          unit="รายการ"
          onPrev={prevPage}
          onNext={nextPage}
          canPrev={logOffset > 0}
          canNext={logOffset + PAGE_SIZE < logTotal}
        />
      </Card>
    </div>
  );
};
