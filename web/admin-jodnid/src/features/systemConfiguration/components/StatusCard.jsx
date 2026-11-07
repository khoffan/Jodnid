const DOT = {
  ok: "bg-green-600",
  warn: "bg-amber-600",
  down: "bg-red-600",
  unknown: "bg-gray-400",
};

const buildItems = (status) => {
  if (!status) {
    return [
      { label: "Database", value: "ไม่ทราบสถานะ", state: "unknown" },
      { label: "LINE API", value: "ไม่ทราบสถานะ", state: "unknown" },
      { label: "OCR / Text", value: "ไม่ทราบสถานะ", state: "unknown" },
      { label: "Maintenance", value: "ไม่ทราบสถานะ", state: "unknown" },
    ];
  }

  const features = status.features ?? {};
  return [
    {
      label: "Database",
      value: status.database?.detail ?? "-",
      state: status.database?.ok ? "ok" : "down",
    },
    {
      label: "LINE API",
      value: status.line_api?.detail ?? "-",
      state: status.line_api?.ok ? "ok" : "down",
    },
    {
      label: "OCR / Text",
      value: `OCR ${features.is_ocr_active ? "เปิด" : "ปิด"} · ข้อความ${
        features.is_text_active ? "เปิด" : "ปิด"
      }`,
      state: features.is_ocr_active && features.is_text_active ? "ok" : "warn",
    },
    {
      label: "Maintenance",
      value: features.is_maintenance_mode ? "กำลังปรับปรุง" : "ให้บริการปกติ",
      state: features.is_maintenance_mode ? "warn" : "ok",
    },
  ];
};

// แถบสถานะระบบแถวเดียว — จุดสีบอกสถานะ ข้อความบอกรายละเอียด
export const StatusCards = ({ status }) => (
  <section
    aria-label="System status"
    className="bg-white border border-line rounded-[14px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 divide-line-soft"
  >
    {buildItems(status).map((item, index) => (
      <div
        key={item.label}
        className={`px-5 py-4 space-y-1.5 min-w-0 ${index > 0 ? "lg:border-l lg:border-line-soft" : ""}`}
      >
        <p className="text-xs font-medium text-muted">{item.label}</p>
        <p className="flex items-center gap-2 font-semibold">
          <span className={`w-2 h-2 rounded-full shrink-0 ${DOT[item.state] ?? DOT.unknown}`} />
          <span className="truncate" title={item.value}>
            {item.value}
          </span>
        </p>
      </div>
    ))}
  </section>
);
