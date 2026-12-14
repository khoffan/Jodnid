import { useState } from "react";
import { Smartphone, X } from "lucide-react";
import { useInstallStore } from "../store/install.store";
import { InstallGuideDialog } from "./InstallGuideDialog";

// แบนเนอร์ชวนติดตั้งบนหน้า "จด" — เฉพาะ iPhone/Android ที่ยังเปิดผ่านเบราว์เซอร์
// Android ที่เบราว์เซอร์ส่ง prompt มา: กดแล้วขึ้นหน้าติดตั้งของระบบเลย, ที่เหลือเปิดคู่มือ
export const InstallBanner = () => {
  const { platform, installed, dismissed, deferredPrompt, dismiss, promptInstall } =
    useInstallStore();
  const [guideOpen, setGuideOpen] = useState(false);

  if (!platform || installed || dismissed) return null;

  const install = async () => {
    if (!(await promptInstall())) setGuideOpen(true);
  };

  return (
    <>
      <div className="flex items-center gap-3 bg-primary-soft rounded-card p-3 mb-4">
        <Smartphone size={22} className="shrink-0 text-primary-ink" aria-hidden="true" />
        <p className="flex-1 min-w-0 text-sm text-ink">
          <b>ติดตั้งจดนิดไว้บนหน้าจอโฮม</b>
          <span className="block text-ink-mute">เปิดเร็วเหมือนแอป และรับแจ้งเตือนงบได้</span>
        </p>
        <button
          type="button"
          onClick={install}
          className="shrink-0 min-h-11 px-3 rounded-card bg-primary text-on-primary text-sm font-bold"
        >
          {deferredPrompt ? "ติดตั้ง" : "ดูวิธี"}
        </button>
        <button
          type="button"
          aria-label="ไม่ต้องแสดงอีก"
          onClick={dismiss}
          className="shrink-0 -mr-1 min-h-11 min-w-9 flex items-center justify-center text-ink-mute"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <InstallGuideDialog open={guideOpen} onClose={() => setGuideOpen(false)} />
    </>
  );
};
