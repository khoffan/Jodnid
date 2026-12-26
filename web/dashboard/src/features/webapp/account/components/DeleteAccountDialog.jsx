import { useState } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { AlertTriangle } from "lucide-react";

// ต้องพิมพ์คำนี้ให้ตรงก่อนปุ่มลบจะกดได้ — กันกดพลาด เพราะลบแล้วกู้คืนไม่ได้
const CONFIRM_WORD = "ลบบัญชี";

const WILL_DELETE = [
  "รายการรับ-จ่ายทั้งหมด และรูปสลิป/ใบเสร็จที่แนบไว้",
  "งบประมาณ หมวดหมู่ที่สร้างเอง และรายการประจำ",
  "การตั้งค่าแจ้งเตือน และการเข้าสู่ระบบในทุกเครื่อง",
];

// onConfirm คืน { success, error } — ปิดกล่องเองไม่ได้ระหว่างกำลังลบ
export const DeleteAccountDialog = ({ open, onClose, onConfirm }) => {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const close = () => {
    if (busy) return;
    setTyped("");
    setError("");
    onClose();
  };

  const submit = async (e) => {
    e.preventDefault();
    if (typed.trim() !== CONFIRM_WORD || busy) return;
    setBusy(true);
    setError("");
    const result = await onConfirm();
    // สำเร็จ = หน้านี้ถูกพาไปหน้า login แล้ว ไม่ต้อง setState ต่อ
    if (!result.success) {
      setError(result.error);
      setBusy(false);
    }
  };

  const ready = typed.trim() === CONFIRM_WORD;

  return (
    <Dialog open={open} onClose={close} className="relative z-50">
      <div className="fixed inset-0 bg-black/40" aria-hidden="true" />
      <div className="fixed inset-0 flex items-end sm:items-center justify-center p-4">
        <DialogPanel className="w-full max-w-md bg-white rounded-panel shadow-overlay p-6">
          <div className="flex items-start gap-3 mb-4">
            <span className="flex items-center justify-center w-10 h-10 shrink-0 rounded-full bg-red-50 text-red-600">
              <AlertTriangle size={20} aria-hidden="true" />
            </span>
            <div>
              <DialogTitle className="text-lg font-bold text-ink">ลบบัญชีถาวร?</DialogTitle>
              <Description className="text-sm text-ink-mute mt-1">
                ข้อมูลเหล่านี้จะถูกลบทันทีและกู้คืนไม่ได้
              </Description>
            </div>
          </div>

          <ul className="mb-5 flex flex-col gap-1.5 text-sm text-ink-secondary list-disc pl-5 marker:text-red-600">
            {WILL_DELETE.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>

          <form onSubmit={submit}>
            <label htmlFor="confirm-delete" className="block text-sm text-ink-secondary mb-2">
              พิมพ์ <strong className="text-red-700">{CONFIRM_WORD}</strong> เพื่อยืนยัน
            </label>
            <input
              id="confirm-delete"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              disabled={busy}
              className="w-full px-3 py-2 min-h-11 bg-white border border-hairline-strong rounded-control text-sm focus:outline-none focus:ring-2 focus:ring-red-600"
            />

            {error && (
              <p role="alert" className="mt-3 text-sm text-red-600">
                {error}
              </p>
            )}

            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={close}
                disabled={busy}
                className="min-h-11 px-4 rounded-control border border-hairline text-sm font-semibold text-ink-secondary hover:bg-canvas-soft disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={!ready || busy}
                className="min-h-11 px-4 rounded-control bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:bg-red-200 disabled:text-red-700 disabled:cursor-not-allowed"
              >
                {busy ? "กำลังลบ…" : "ลบบัญชีถาวร"}
              </button>
            </div>
          </form>
        </DialogPanel>
      </div>
    </Dialog>
  );
};
