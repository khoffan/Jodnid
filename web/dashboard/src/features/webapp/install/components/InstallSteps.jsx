import { Download, EllipsisVertical, ExternalLink, Share, SquarePlus } from "lucide-react";
import { iosBrowser } from "../../../../common/lib/device";
import { useInstallStore } from "../store/install.store";

// ขั้นตอนติดตั้งตามเครื่อง — ใช้ทั้งในกล่องคำแนะนำ (InstallGuideDialog) และหน้า login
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
const externalUrl = () => `${window.location.origin}${window.location.pathname}?openExternalBrowser=1`;

// loggedIn: เปิดเบราว์เซอร์ใหม่แล้วต้อง login อีกรอบ — บอกเฉพาะตอนที่ login อยู่แล้ว
export const InstallSteps = ({ loggedIn = true }) => {
  const { platform, inApp, deferredPrompt, promptInstall } = useInstallStore();
  const browserName = platform === "ios" ? "Safari" : "Chrome";

  if (inApp) {
    return (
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
        {loggedIn && (
          <p className="text-xs text-ink-mute">เปิดใน {browserName} แล้วต้องเข้าสู่ระบบด้วย LINE อีกครั้ง</p>
        )}
      </div>
    );
  }

  // Android ที่เบราว์เซอร์พร้อมติดตั้ง: ปุ่มเดียวจบ
  if (deferredPrompt) {
    return (
      <button
        type="button"
        onClick={promptInstall}
        className="flex items-center justify-center gap-2 w-full min-h-12 rounded-card font-bold bg-primary text-on-primary"
      >
        <Download size={18} aria-hidden="true" />
        ติดตั้งแอป
      </button>
    );
  }

  const steps = platform === "ios" ? iosSteps() : androidSteps;
  return (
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
  );
};
