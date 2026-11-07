import { Save, Info, X } from "lucide-react";
import { useState, useEffect } from "react";
import Switch from "../../../common/components/Switch";
import { Alert } from "../../../common/components/ui";

export const ConfigModal = ({
  isOpen,
  onOpenChange,
  selectedConfig,
  onSave,
}) => {
  const [localName, setLocalName] = useState("");
  const [localValue, setLocalValue] = useState("");
  const [localDesc, setLocalDesc] = useState("");
  const [useTextArea, setUseTextArea] = useState(false);
  // ข้อความ error จาก backend — แสดงใน modal ค่าที่แก้จะได้ไม่หาย
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (selectedConfig) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLocalName(selectedConfig.name || "");
      setLocalValue(selectedConfig.value || "");
      setLocalDesc(selectedConfig.description || "");
      // ตั้งใหม่ทุกครั้งที่เปิด config อื่น (value อาจเป็น null)
      setUseTextArea((selectedConfig.value || "").includes("\n"));
      setSaveError("");
    }
  }, [selectedConfig]);

  if (!isOpen) return null;

  const close = () => onOpenChange(false);

  const handleSave = async () => {
    setSaveError("");
    const result = await onSave({
      ...selectedConfig,
      name: localName,
      value: localValue,
      description: localDesc,
    });
    if (result?.success) close();
    else setSaveError(result?.error || "บันทึกไม่สำเร็จ");
  };

  const isBoolean = selectedConfig?.value_type === "boolean";
  const isEnabled = String(localValue).toLowerCase() === "true";

  const toggleBoolean = () => {
    setLocalValue(isEnabled ? "false" : "true");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-night/50 p-4">
      <div
        className="bg-white rounded-[14px] shadow-xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-line-soft">
          <div>
            <div className="flex items-center gap-2 text-brand">
              <Info size={18} />
              <h2 className="font-semibold text-lg text-ink">
                แก้ไขการตั้งค่า
              </h2>
            </div>
            <p className="text-xs text-muted mt-1">{selectedConfig?.name}</p>
          </div>
          <button
            onClick={close}
            className="p-2 text-muted hover:text-ink hover:bg-line-soft rounded-lg transition-colors self-start"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* เปิดการแก้ไข name */}
          <div>
            <label className="text-xs font-medium text-muted">Name</label>
            <input
              type="text"
              className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition"
              placeholder="กรอกชื่อการตั้งค่า..."
              value={localName}
              onChange={(e) => setLocalName(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">
              System Key
            </label>
            <input
              type="text"
              readOnly
              className="w-full px-3 py-2.5 bg-surface-soft border border-line rounded-[10px] text-ink-soft font-mono text-sm cursor-not-allowed"
              value={selectedConfig?.key || ""}
            />
          </div>

          {isBoolean ? (
            <div className="flex justify-between items-center p-4 bg-surface-soft rounded-xl border border-line">
              <div className="flex flex-col">
                <span className="text-sm font-medium text-ink">
                  สถานะการใช้งาน
                </span>
                <span className="text-xs text-muted">
                  เปิดหรือปิดฟีเจอร์นี้ในระบบ
                </span>
              </div>
              <button
                type="button"
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-brand/40 focus:ring-offset-2 ${isEnabled ? "bg-brand" : "bg-[#c5ccc6]"}`}
                onClick={toggleBoolean}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${isEnabled ? "translate-x-6" : "translate-x-1"}`}
                />
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                <label className="text-xs font-medium text-muted">
                  Value
                </label>
                <Switch
                  value={useTextArea}
                  onChange={(value) => setUseTextArea(value)}
                />
              </div>
              {useTextArea ? (
                <textarea
                  className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition"
                  placeholder="กรอกค่าการตั้งค่า..."
                  value={localValue}
                  onChange={(e) => setLocalValue(e.target.value)}
                />
              ) : (
                <input
                  type="text"
                  className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition"
                  placeholder="กรอกค่าการตั้งค่า..."
                  value={localValue}
                  onChange={(e) => setLocalValue(e.target.value)}
                />
              )}
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">
              Description
            </label>
            <textarea
              className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition min-h-[80px]"
              placeholder="อธิบายว่า Config นี้ใช้ทำอะไร..."
              value={localDesc}
              onChange={(e) => setLocalDesc(e.target.value)}
            />
          </div>
        </div>

        {saveError && (
          <div className="px-6 pb-4">
            <Alert title="บันทึกไม่สำเร็จ">{saveError}</Alert>
          </div>
        )}

        <div className="px-6 py-4 border-t border-line-soft flex justify-end gap-2">
          <button
            onClick={close}
            className="h-11 px-4 font-medium text-ink-soft hover:bg-line-soft rounded-[10px] transition-colors"
          >
            ยกเลิก
          </button>
          <button
            onClick={handleSave}
            className="flex items-center gap-2 h-11 px-4 font-semibold text-white bg-brand hover:bg-brand-hover rounded-[10px] transition-colors"
          >
            <Save size={16} />
            บันทึกการเปลี่ยนแปลง
          </button>
        </div>
      </div>
    </div>
  );
};
