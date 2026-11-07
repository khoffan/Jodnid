import { EmptyRow, Toggle } from "../../../common/components/ui";

// ค่า boolean ใน DB อาจเป็น "True" (backend อ่านแบบไม่สนตัวพิมพ์) — แสดงให้ตรงกับที่ระบบใช้จริง
const isTrue = (value) => String(value).toLowerCase() === "true";

export const ConfigTable = ({ configs, onEdit, onToggle }) => {
  const handleToggle = (config) => {
    if (onToggle) {
      const newValue = isTrue(config.value) ? "false" : "true";
      onToggle(config.key, newValue);
    }
  };

  if (!configs || configs.length === 0) {
    return <EmptyRow>ไม่พบข้อมูลการตั้งค่า</EmptyRow>;
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-[760px] text-left border-collapse">
        <thead>
          <tr className="bg-surface-soft text-muted text-xs">
            <th className="px-5 py-2.5 font-medium">Config</th>
            <th className="px-3 py-2.5 font-medium">Value</th>
            <th className="px-3 py-2.5 font-medium">Type</th>
            <th className="px-3 py-2.5 font-medium">Description</th>
            <th className="px-5 py-2.5 font-medium text-right">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {configs.map((config) => (
            <tr key={config.key} className="border-t border-line-soft hover:bg-surface-soft/60">
              <td className="px-5 py-3 whitespace-nowrap">
                <p className="font-medium">{config.name}</p>
                <p className="font-mono text-xs text-muted">{config.key}</p>
              </td>
              <td className="px-3 py-3">
                {config.value_type === "boolean" ? (
                  <div className="flex items-center gap-2.5">
                    <Toggle
                      checked={isTrue(config.value)}
                      label={config.name || config.key}
                      onChange={() => handleToggle(config)}
                    />
                    <span
                      className={`text-xs font-medium ${isTrue(config.value) ? "text-brand" : "text-muted"}`}
                    >
                      {isTrue(config.value) ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                ) : (
                  <code
                    className="block max-w-64 truncate font-mono text-[13px] text-ink-soft"
                    title={config.value}
                  >
                    {config.value}
                  </code>
                )}
              </td>
              <td className="px-3 py-3">
                <span className="text-xs font-medium text-ink-soft bg-line-soft px-2 py-0.5 rounded-md">
                  {config.value_type}
                </span>
              </td>
              <td className="px-3 py-3 text-muted max-w-xs truncate" title={config.description}>
                {config.description}
              </td>
              <td className="px-5 py-2 text-right whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onEdit(config)}
                  aria-label={`Edit ${config.key}`}
                  className="h-9 px-3 rounded-lg border border-field bg-white hover:bg-surface-soft"
                >
                  Edit
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
