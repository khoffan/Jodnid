import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { Bell } from "lucide-react";
import api from "../../../../common/lib/api";
import { thDateTime } from "../../../../common/lib/format";
import { useRefreshOnResume } from "../../../../common/lib/useRefreshOnResume";

// กระดิ่งบนแถบบน: ประวัติแจ้งเตือนล่าสุด (เก็บไว้ทุกครั้งแม้ไม่ได้เปิด push) — เปิดดู = อ่านทั้งหมด
export const NotificationBell = ({ navigate }) => {
  const { pathname } = useLocation();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState(false);

  const load = useCallback(
    () =>
      api
        .get("/api/web/notifications")
        .then((res) => {
          setItems(res.data.data);
          setUnread(res.data.unread);
          setError(false);
        })
        .catch(() => setError(true)),
    []
  );

  // โหลดใหม่ตอนเปลี่ยนหน้า + กลับมาเปิดแอป จะได้เห็นแจ้งเตือนจาก cron/สแกนเบื้องหลัง
  useEffect(() => {
    load();
  }, [load, pathname]);
  useRefreshOnResume(load);

  const markRead = () => {
    if (!unread) return;
    setUnread(0);
    api.post("/api/web/notifications/read").catch(() => {});
  };

  return (
    <Popover className="relative">
      <PopoverButton
        onClick={markRead}
        className="relative flex items-center justify-center w-11 h-11 rounded-lg text-hairline hover:bg-white/5"
        aria-label={unread ? `แจ้งเตือน ยังไม่ได้อ่าน ${unread} รายการ` : "แจ้งเตือน"}
      >
        <Bell size={20} aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-4 text-center">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </PopoverButton>
      <PopoverPanel
        anchor={{ to: "bottom end", gap: 4 }}
        className="z-50 w-80 max-w-[calc(100vw-1rem)] max-h-[70vh] overflow-y-auto rounded-xl bg-white text-ink shadow-lg border border-hairline"
      >
        {({ close }) => (
          <>
            <p className="px-4 py-3 text-sm font-semibold border-b border-hairline">🔔 แจ้งเตือน</p>
            {error && items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-ink-mute text-center">ไม่สามารถดึงข้อมูลได้</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-ink-mute text-center">ยังไม่มีแจ้งเตือน</p>
            ) : (
              <ul>
                {items.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        navigate(n.url);
                      }}
                      className={`w-full text-left px-4 py-3 border-b border-hairline last:border-0 hover:bg-canvas-soft ${
                        n.read_at ? "" : "bg-primary-soft"
                      }`}
                    >
                      <p className="text-sm font-semibold">{n.title}</p>
                      <p className="text-sm text-ink-secondary whitespace-pre-line">{n.body}</p>
                      <p className="text-xs text-ink-mute mt-1">{thDateTime(n.created_at)}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </PopoverPanel>
    </Popover>
  );
};
