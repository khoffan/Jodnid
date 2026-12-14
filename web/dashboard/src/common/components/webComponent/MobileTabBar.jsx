import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { BarChart3, Home, List, MoreHorizontal, Plus } from "lucide-react";

// แถบเมนูล่างของมือถือ (จอคอมใช้เมนูข้างใน WebNavbar)
// "เพิ่มเติม" รวมหน้าที่ใช้ไม่บ่อยไว้ในหน้าบัญชี → ไฮไลต์เมื่ออยู่หน้าเหล่านั้นด้วย
const TABS = [
  { path: "/", label: "รายการ", icon: List, match: ["/"] },
  { path: "/summary", label: "สรุป", icon: BarChart3, match: ["/summary"] },
  { path: "/add", label: "จด", icon: Plus, match: ["/add"], primary: true },
  { path: "/overview", label: "งบ", icon: Home, match: ["/overview"] },
  {
    path: "/account",
    label: "เพิ่มเติม",
    icon: MoreHorizontal,
    match: ["/account", "/trends", "/recurring", "/setup"],
  },
];

// หน้าที่มีปุ่มล่างของตัวเองอยู่แล้ว → ไม่โชว์แถบ (ไม่งั้นทับกัน)
const HIDDEN_ON = ["/setup"];

const isTyping = (el) =>
  el instanceof HTMLElement &&
  (el.tagName === "TEXTAREA" || el.isContentEditable ||
    (el.tagName === "INPUT" && !["checkbox", "radio", "button", "submit", "file"].includes(el.type)));

const useTabBarVisible = () => {
  const { pathname } = useLocation();
  const [typing, setTyping] = useState(false);

  // คีย์บอร์ดเปิด (กำลังพิมพ์) → ซ่อนแถบ ไม่ให้ลอยขึ้นมาทับช่องพิมพ์บน Android
  useEffect(() => {
    const onFocusIn = (e) => setTyping(isTyping(e.target));
    const onFocusOut = () => setTyping(false);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  return !typing && !HIDDEN_ON.includes(pathname);
};

export const MobileTabBar = ({ navigate }) => {
  const { pathname } = useLocation();
  const visible = useTabBarVisible();

  if (!visible) return null;

  return (
    <nav
      aria-label="เมนูหลัก"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-hairline pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="grid grid-cols-5 max-w-lg mx-auto h-16">
        {TABS.map((tab) => {
          const { path, label, match, primary } = tab;
          const Icon = tab.icon;
          const active = match.includes(pathname);
          if (primary) {
            return (
              <li key={path} className="flex justify-center">
                <button
                  type="button"
                  onClick={() => navigate(path)}
                  aria-current={active ? "page" : undefined}
                  className="-mt-5 flex flex-col items-center gap-1 focus:outline-none group"
                >
                  <span
                    className={`flex items-center justify-center w-14 h-14 rounded-full bg-primary text-on-primary shadow-float ring-4 ring-white transition active:scale-95 group-focus-visible:ring-primary-soft-strong ${
                      active ? "bg-primary-deep" : ""
                    }`}
                  >
                    <Icon size={26} strokeWidth={2.5} aria-hidden="true" />
                  </span>
                  <span className={`text-[11px] font-semibold ${active ? "text-primary-ink" : "text-ink-secondary"}`}>
                    {label}
                  </span>
                </button>
              </li>
            );
          }
          return (
            <li key={path} className="flex">
              <button
                type="button"
                onClick={() => navigate(path)}
                aria-current={active ? "page" : undefined}
                className={`flex-1 flex flex-col items-center justify-center gap-1 text-[11px] transition focus:outline-none focus-visible:bg-canvas-soft ${
                  active ? "text-primary-ink font-semibold" : "text-ink-mute"
                }`}
              >
                <Icon size={22} strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
