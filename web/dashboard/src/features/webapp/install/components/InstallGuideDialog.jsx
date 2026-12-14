import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { EllipsisVertical, ExternalLink, Share, SquarePlus, X } from "lucide-react";
import { iosBrowser } from "../../../../common/lib/device";
import { useInstallStore } from "../store/install.store";

const Icon = ({ as }) => {
  const Comp = as;
  return (
    <Comp size={16} className="inline -mt-0.5 mx-0.5 text-primary-ink" aria-hidden="true" />
  );
};

const iosSteps = () => [
  iosBrowser() === "safari" ? (
    <>
      กดปุ่มแชร์ <Icon as={Share} /> ที่แถบด้านล่างของ Safari (ถ้าไม่เห็น ให้กด ··· ก่อน)
    </>
  ) : (
    <>
      กดปุ่มแชร์ <Icon as={Share} /> ที่ช่องที่อยู่เว็บด้านบน
    </>
  ),
  <>
    เลื่อนลงแล้วเลือก <b>“เพิ่มไปยังหน้าจอโฮม”</b> <Icon as={SquarePlus} />
  </>,
  <>
    กด <b>“เพิ่ม”</b> ที่มุมขวาบน แล้วเปิดจดนิดจากไอคอนบนหน้าจอโฮม
  </>,
];

const androidSteps = [
  <>
    กดปุ่มเมนู <Icon as={EllipsisVertical} /> ที่มุมขวาบนของเบราว์เซอร์
  </>,
  <>
    เลือก <b>“ติดตั้งแอป”</b> หรือ <b>“เพิ่มลงในหน้าจอหลัก”</b>
  </>,
  <>
    กด <b>“ติดตั้ง”</b> แล้วเปิดจดนิดจากไอคอนบนหน้าจอหลัก
  </>,
];

// ในแอป LINE เปิดลิงก์ด้วย ?openExternalBrowser=1 จะเด้งไปเบราว์เซอร์หลักของเครื่องให้เอง
const externalUrl = () => `${window.location.origin}/add?openExternalBrowser=1`;

export const InstallGuideDialog = ({ open, onClose }) => {
  const { platform, inApp } = useInstallStore();
  const browserName = platform === "ios" ? "Safari" : "Chrome";
  const steps = platform === "ios" ? iosSteps() : androidSteps;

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
            เปิดได้จากไอคอนเหมือนแอป เต็มจอ และรับแจ้งเตือนงบได้
            {platform === "ios" && " (iPhone รับแจ้งเตือนได้เฉพาะตอนติดตั้งแล้ว)"}
          </Description>

          {inApp ? (
            <div className="space-y-4">
              <p className="text-sm text-ink">
                เบราว์เซอร์ในแอป {inApp} ติดตั้งไม่ได้ ต้องเปิดหน้านี้ใน {browserName} ก่อน
                แล้วทำตามขั้นตอนอีกครั้ง
              </p>
              {inApp === "LINE" ? (
                <a
                  href={externalUrl()}
                  className="flex items-center justify-center gap-2 w-full min-h-12 rounded-card font-bold bg-primary text-on-primary"
                >
                  เปิดใน {browserName}
                  <ExternalLink size={16} aria-hidden="true" />
                </a>
              ) : (
                <p className="text-sm text-ink-mute">
                  กดปุ่ม ··· ของ {inApp} แล้วเลือก “เปิดในเบราว์เซอร์”
                </p>
              )}
              <p className="text-xs text-ink-mute">เปิดใน {browserName} แล้วต้องเข้าสู่ระบบด้วย LINE อีกครั้ง</p>
            </div>
          ) : (
            <ol className="space-y-3">
              {steps.map((step, i) => (
                <li key={i} className="flex gap-3 text-sm text-ink leading-relaxed">
                  <span className="size-7 shrink-0 rounded-full bg-primary-soft text-primary-ink font-bold flex items-center justify-center">
                    {i + 1}
                  </span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          )}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
