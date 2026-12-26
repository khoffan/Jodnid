import { shortTime } from "../../../common/lib/format";

const DOT = {
  ok: "bg-green-600",
  warn: "bg-amber-600",
  down: "bg-red-600",
  unknown: "bg-gray-400",
};

// cron ที่รันล่าสุด (ตัวไหนก็ได้) + เตือนถ้าวันนั้นถูกเรียกซ้ำ
const latestCron = (cron = []) =>
  cron
    .filter((job) => job.last_run)
    .sort((a, b) => String(b.last_run).localeCompare(String(a.last_run)))[0];

const buildItems = (status, metrics) => {
  if (!status) {
    return ["Database", "Web Push", "OCR / Text", "Maintenance", "Cron ล่าสุด"].map((label) => ({
      label,
      value: "ไม่ทราบสถานะ",
      state: "unknown",
    }));
  }
  const features = status.features ?? {};
  const cron = latestCron(metrics?.cron);
  const latency = status.database?.latency_ms;
  const devices = metrics?.push_devices;
  return [
    {
      label: "Database",
      value: status.database?.ok
        ? `เชื่อมต่อได้${latency != null ? ` · ${latency} ms` : ""}`
        : status.database?.detail ?? "-",
      state: status.database?.ok ? "ok" : "down",
    },
    {
      label: "Web Push",
      value: status.web_push?.ok
        ? `พร้อมส่ง${devices != null ? ` · ${devices.toLocaleString()} เครื่อง` : ""}`
        : status.web_push?.detail ?? "-",
      state: status.web_push?.ok ? "ok" : "down",
    },
    {
      label: "OCR / Text",
      value: `OCR ${features.is_ocr_active ? "เปิด" : "ปิด"} · ข้อความ${features.is_text_active ? "เปิด" : "ปิด"}`,
      state: features.is_ocr_active && features.is_text_active ? "ok" : "warn",
    },
    {
      label: "Maintenance",
      value: features.is_maintenance_mode ? "กำลังปรับปรุง" : "ให้บริการปกติ",
      state: features.is_maintenance_mode ? "warn" : "ok",
    },
    {
      label: "Cron ล่าสุด",
      value: cron ? `${cron.path} · ${shortTime(cron.last_run)}` : "ยังไม่เคยรัน",
      state: !cron ? "unknown" : cron.runs_that_day > 1 || cron.level === "ERROR" ? "warn" : "ok",
    },
  ];
};

// แถบสถานะระบบแถวเดียว — จุดสีบอกสถานะ ข้อความบอกรายละเอียด
export const StatusCards = ({ status, metrics }) => (
  <section
    aria-label="สถานะระบบ"
    className="bg-white border border-line rounded-[14px] grid grid-cols-5"
  >
    {buildItems(status, metrics).map((item, index) => (
      <div
        key={item.label}
        className={`px-[18px] py-3.5 space-y-1 min-w-0 ${index > 0 ? "border-l border-line-soft" : ""}`}
      >
        <p className="text-xs text-muted">{item.label}</p>
        <p className="flex items-center gap-2 font-semibold">
          <span className={`w-2 h-2 rounded-full shrink-0 ${DOT[item.state] ?? DOT.unknown}`} aria-hidden="true" />
          <span className="truncate" title={item.value}>
            {item.value}
          </span>
        </p>
      </div>
    ))}
  </section>
);
