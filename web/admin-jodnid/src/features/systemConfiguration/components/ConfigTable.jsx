import { EmptyRow, Toggle } from "../../../common/components/ui";
import { shortDay } from "../../../common/lib/format";

// ค่า boolean ใน DB อาจเป็น "True" (backend อ่านแบบไม่สนตัวพิมพ์) — แสดงให้ตรงกับที่ระบบใช้จริง
const isTrue = (value) => String(value).toLowerCase() === "true";

export const ConfigTable = ({ configs, onEdit, onToggle }) => {
  if (!configs || configs.length === 0) {
    return <EmptyRow>ไม่พบข้อมูลการตั้งค่า</EmptyRow>;
  }

  return (
    <table className="admin-table">
      <thead>
        <tr>
          <th scope="col" style={{ width: "25%" }}>Key</th>
          <th scope="col" style={{ width: "25%" }}>ชื่อ</th>
          <th scope="col" style={{ width: "10%" }}>ชนิด</th>
          <th scope="col" style={{ width: "19%" }}>ค่า</th>
          <th scope="col" style={{ width: "12%" }}>แก้ล่าสุด</th>
          <th scope="col" style={{ width: "9%" }}>
            <span className="sr-only">การทำงาน</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {configs.map((config) => (
          <tr key={config.key} className="hover:[&>*]:bg-surface-soft">
            <th scope="row" className="text-left font-mono text-xs font-medium break-all">
              {config.key}
            </th>
            <td>
              <span className="block truncate" title={config.description || config.name}>
                {config.name}
              </span>
            </td>
            <td>
              <span className="text-xs text-ink-soft border border-field rounded-md px-1.5 py-px">{config.value_type}</span>
            </td>
            <td>
              {config.value_type === "boolean" ? (
                <Toggle
                  checked={isTrue(config.value)}
                  label={config.name || config.key}
                  tone={config.key === "is_maintenance_mode" ? "warn" : "brand"}
                  onChange={() => onToggle(config.key, isTrue(config.value) ? "false" : "true")}
                />
              ) : (
                <code
                  className="inline-block max-w-full truncate align-middle font-mono text-xs bg-canvas rounded-md px-2 py-0.5"
                  title={config.value}
                >
                  {config.value}
                </code>
              )}
            </td>
            <td className="text-xs text-muted whitespace-nowrap">{shortDay(config.updated_at, true)}</td>
            <td className="text-right">
              <button
                type="button"
                onClick={() => onEdit(config)}
                aria-label={`แก้ไข ${config.key}`}
                className="h-8 px-2.5 rounded-lg border border-field bg-white text-[13px] hover:bg-surface-soft"
              >
                แก้ไข
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
