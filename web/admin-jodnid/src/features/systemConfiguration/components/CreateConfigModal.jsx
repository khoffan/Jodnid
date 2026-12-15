import { useState } from "react";
import { Plus, Save, X } from "lucide-react";
import useConfigStore from "../store/system-config.store";
import { Alert, Modal, Toggle } from "../../../common/components/ui";

const EMPTY_FORM = { name: "", key: "", value: "", value_type: "string", description: "" };

export const CreateConfigModal = ({ isOpen, onOpenChange }) => {
  const createConfig = useConfigStore((state) => state.createConfig);
  const [useTextArea, setUseTextArea] = useState(false);
  const [formData, setFormData] = useState(EMPTY_FORM);
  // error จาก backend (ชื่อซ้ำ, ค่าผิดชนิด ฯลฯ) แสดงใน modal แทน alert()
  const [submitError, setSubmitError] = useState("");

  if (!isOpen) return null;

  // ปิดแล้วล้างฟอร์ม — เปิดครั้งหน้าจะได้ไม่เห็นค่า/ข้อความ error ค้าง
  const close = () => {
    setFormData(EMPTY_FORM);
    setSubmitError("");
    setUseTextArea(false);
    onOpenChange(false);
  };

  // ช่องว่าง / key ผิดรูปแบบ: browser ตรวจจาก required + pattern ก่อนถึง onSubmit
  // (backend ตรวจรูปแบบค่าตามชนิดอีกชั้น)
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError("");
    const result = await createConfig(formData);
    if (result.success) {
      close();
    } else {
      setSubmitError(result.error);
    }
  };

  return (
    <Modal onClose={close} labelledBy="create-config-modal-title">
      <form onSubmit={handleSubmit} className="contents">
        <div className="flex items-center justify-between px-6 py-4 border-b border-line-soft">
          <div className="flex items-center gap-2 text-brand">
            <Plus size={20} />
            <h2
              id="create-config-modal-title"
              className="font-semibold text-lg text-ink"
            >
              สร้าง Configuration ใหม่
            </h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="p-2 text-muted hover:text-ink hover:bg-line-soft rounded-lg transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">
              Display Name
            </label>
            <input
              type="text"
              required
              placeholder="เช่น เปิดปิดระบบ OCR"
              className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition"
              value={formData.name}
              onChange={(e) =>
                setFormData({ ...formData, name: e.target.value })
              }
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">
              System Key (snake_case)
            </label>
            <input
              type="text"
              required
              pattern="[a-z0-9_]+"
              title="ตัวเล็ก ตัวเลข และ _ เท่านั้น (snake_case)"
              placeholder="เช่น is_ocr_active"
              className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition"
              value={formData.key}
              onChange={(e) =>
                setFormData({ ...formData, key: e.target.value })
              }
            />
          </div>

          <div className="flex gap-3">
            <div className="space-y-1 w-1/3">
              <label className="text-xs font-medium text-muted">Type</label>
              <select
                className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition"
                value={formData.value_type}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    value_type: e.target.value,
                    // boolean ใช้ select ที่แสดง True เป็นค่าแรก ต้องตั้งค่าให้ตรงกับที่เห็น
                    value: e.target.value === "boolean" ? "true" : "",
                  })
                }
              >
                <option value="string">String</option>
                <option value="boolean">Boolean</option>
                <option value="int">Integer</option>
                <option value="json">JSON</option>
              </select>
            </div>

            <div className="space-y-1 flex-1">
              <div className="flex items-center gap-3">
                {/* Label บอกสถานะปัจจุบัน */}
                <span className="text-xs font-medium text-muted">
                  {useTextArea ? "Textarea" : "Input"}
                </span>

                {formData.value_type === "string" && (
                  <Toggle checked={useTextArea} label="Multi-line value" onChange={setUseTextArea} />
                )}
              </div>
              {formData.value_type === "boolean" && (
                <select
                  className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition"
                  value={formData.value}
                  onChange={(e) =>
                    setFormData({ ...formData, value: e.target.value })
                  }
                >
                  <option value="true">True</option>
                  <option value="false">False</option>
                </select>
              )}
              {formData.value_type === "json" && (
                <textarea
                  required
                  className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition"
                  value={formData.value}
                  onChange={(e) =>
                    setFormData({ ...formData, value: e.target.value })
                  }
                />
              )}
              {useTextArea && formData.value_type === "string" && (
                <textarea
                  className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition"
                  value={formData.value}
                  onChange={(e) =>
                    setFormData({ ...formData, value: e.target.value })
                  }
                />
              )}
              {/* ช่องพิมพ์ธรรมดาสำหรับ int และ string แบบบรรทัดเดียว (boolean/json มีช่องของตัวเองด้านบน) */}
              {(formData.value_type === "int" ||
                (formData.value_type === "string" && !useTextArea)) && (
                <input
                  type="text"
                  required={formData.value_type === "int"}
                  placeholder="ค่าเริ่มต้น"
                  className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition"
                  value={formData.value}
                  onChange={(e) =>
                    setFormData({ ...formData, value: e.target.value })
                  }
                />
              )}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">
              Description
            </label>
            <textarea
              required
              placeholder="คำอธิบายการใช้งาน..."
              className="w-full px-3 py-2.5 bg-white border border-field rounded-[10px] outline-none focus:ring-2 focus:ring-brand/15 focus:border-brand transition min-h-[80px]"
              value={formData.description}
              onChange={(e) =>
                setFormData({ ...formData, description: e.target.value })
              }
            />
          </div>
        </div>

        {submitError && (
          <div className="px-6 pb-4">
            <Alert title="สร้าง config ไม่สำเร็จ">{submitError}</Alert>
          </div>
        )}

        <div className="px-6 py-4 border-t border-line-soft flex justify-end gap-2">
          <button
            type="button"
            onClick={close}
            className="h-11 px-4 font-medium text-ink-soft hover:bg-line-soft rounded-[10px] transition-colors"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            className="flex items-center gap-2 h-11 px-4 font-semibold text-white bg-brand hover:bg-brand-hover rounded-[10px] transition-colors"
          >
            <Save size={16} />
            ยืนยันการสร้าง
          </button>
        </div>
      </form>
    </Modal>
  );
};
