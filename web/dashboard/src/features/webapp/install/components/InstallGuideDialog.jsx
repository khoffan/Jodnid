import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { X } from "lucide-react";
import { useInstallStore } from "../store/install.store";
import { InstallSteps } from "./InstallSteps";

// reason: ข้อความบอกเหตุผลที่ต้องติดตั้ง (เช่น ตอนกดเปิดแจ้งเตือนบน iPhone)
export const InstallGuideDialog = ({ open, onClose, reason }) => {
  const { platform } = useInstallStore();
  return (
    <Dialog open={open} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-black/40" aria-hidden="true" />
      <div className="fixed inset-0 flex items-end sm:items-center justify-center p-4">
        <DialogPanel className="w-full max-w-md bg-white rounded-panel shadow-overlay p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="flex items-start justify-between gap-3 mb-1">
            <DialogTitle className="text-lg font-bold text-ink">
              ติดตั้งจดนิดไว้บนหน้าจอโฮม
            </DialogTitle>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิด"
              className="-m-2 min-h-11 min-w-11 flex items-center justify-center text-ink-mute"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <Description className="text-sm text-ink-mute mb-5">
            {reason || (
              <>
                เปิดได้จากไอคอนเหมือนแอป เต็มจอ และรับแจ้งเตือนงบได้
                {platform === "ios" && " (iPhone รับแจ้งเตือนได้เฉพาะตอนติดตั้งแล้ว)"}
              </>
            )}
          </Description>

          <InstallSteps />
        </DialogPanel>
      </div>
    </Dialog>
  );
};
