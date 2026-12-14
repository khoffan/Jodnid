import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { usePushStore } from "../store/push.store";
import { InstallGuideDialog } from "../../install/components/InstallGuideDialog";

const HINT = {
  "ios-install": "iPhone ต้องติดตั้งลงหน้าจอโฮมก่อน — กดเพื่อดูวิธี",
  denied: "เบราว์เซอร์บล็อกการแจ้งเตือนไว้ เปิดได้ในการตั้งค่าเว็บไซต์",
  unsupported: "เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน",
};

// สีตามพื้นที่วาง: dark = เมนูข้างจอคอม, light = หน้า "เพิ่มเติม" บนมือถือ
const TONE = {
  dark: { button: "text-hairline hover:bg-white/5", sub: "text-hairline", hint: "text-hairline/80" },
  light: { button: "text-ink-secondary hover:bg-canvas-soft", sub: "text-primary-ink", hint: "text-ink-mute" },
};

// ปุ่มเปิด/ปิด Web Push
export const PushToggle = ({ tone = "dark" }) => {
  const t = TONE[tone];
  const { status, busy, message, init, enable, disable, sendTest } = usePushStore();

  useEffect(() => {
    init();
  }, [init]);

  const on = status === "on";
  // iPhone ที่ยังเปิดผ่าน Safari: กดแล้วเปิดวิธีติดตั้ง (iOS ส่งแจ้งเตือนได้เฉพาะแอปบนหน้าจอโฮม)
  const needsInstall = status === "ios-install";
  const canToggle = status === "on" || status === "off" || needsInstall;
  const [guideOpen, setGuideOpen] = useState(false);

  return (
    <div className="flex flex-col gap-1 px-3 py-2 text-sm">
      <button
        type="button"
        disabled={!canToggle || busy}
        onClick={needsInstall ? () => setGuideOpen(true) : on ? disable : enable}
        aria-pressed={on}
        className={`flex items-center gap-2.5 min-h-11 -mx-3 px-3 rounded-lg ${t.button} disabled:opacity-60`}
      >
        {on ? <Bell size={18} aria-hidden="true" /> : <BellOff size={18} aria-hidden="true" />}
        {on ? "แจ้งเตือน: เปิด" : "เปิดแจ้งเตือน"}
      </button>
      {on && (
        <button
          type="button"
          disabled={busy}
          onClick={sendTest}
          className={`self-start min-h-11 text-xs underline ${t.sub}`}
        >
          ทดลองส่ง
        </button>
      )}
      {(HINT[status] || message) && (
        <p role="status" className={`text-xs ${t.hint}`}>
          {message || HINT[status]}
        </p>
      )}
      <InstallGuideDialog
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        reason="iPhone ส่งแจ้งเตือนได้เฉพาะแอปที่ติดตั้งไว้บนหน้าจอโฮม ติดตั้งแล้วเปิดจดนิดจากไอคอน แล้วกด “เปิดแจ้งเตือน” อีกครั้ง"
      />
    </div>
  );
};
