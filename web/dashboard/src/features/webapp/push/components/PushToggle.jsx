import { useEffect } from "react";
import { Bell, BellOff } from "lucide-react";
import { usePushStore } from "../store/push.store";

const HINT = {
  "ios-install": "iPhone: กดแชร์ → เพิ่มไปยังหน้าจอโฮม แล้วเปิดจากไอคอนก่อน จึงจะเปิดแจ้งเตือนได้",
  denied: "เบราว์เซอร์บล็อกการแจ้งเตือนไว้ เปิดได้ในการตั้งค่าเว็บไซต์",
  unsupported: "เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน",
};

// ปุ่มเปิด/ปิด Web Push ในเมนู (แทนแจ้งเตือนผ่าน LINE)
export const PushToggle = () => {
  const { status, busy, message, init, enable, disable, sendTest } = usePushStore();

  useEffect(() => {
    init();
  }, [init]);

  const on = status === "on";
  const canToggle = status === "on" || status === "off";

  return (
    <div className="flex flex-col gap-1 px-3 py-2 text-sm">
      <button
        type="button"
        disabled={!canToggle || busy}
        onClick={on ? disable : enable}
        aria-pressed={on}
        className="flex items-center gap-2.5 min-h-11 -mx-3 px-3 rounded-lg text-hairline hover:bg-white/5 disabled:opacity-60"
      >
        {on ? <Bell size={18} aria-hidden="true" /> : <BellOff size={18} aria-hidden="true" />}
        {on ? "แจ้งเตือน: เปิด" : "เปิดแจ้งเตือน"}
      </button>
      {on && (
        <button
          type="button"
          disabled={busy}
          onClick={sendTest}
          className="self-start text-xs underline text-hairline"
        >
          ทดลองส่ง
        </button>
      )}
      {(HINT[status] || message) && (
        <p role="status" className="text-xs text-hairline/80">
          {message || HINT[status]}
        </p>
      )}
    </div>
  );
};
