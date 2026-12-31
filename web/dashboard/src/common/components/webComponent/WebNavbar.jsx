import { useLocation } from "react-router";
import {
  BarChart3,
  Home,
  List,
  LogOut,
  Plus,
  Repeat,
  SlidersHorizontal,
  TrendingUp,
  UserRound,
} from "lucide-react";
import { PushToggle } from "../../../features/webapp/push/components/PushToggle";
import { NotificationBell } from "../../../features/webapp/notifications/components/NotificationBell";

// เมนูข้างของจอคอม — มือถือใช้ MobileTabBar แถบล่างแทน (หน้าที่ใช้ไม่บ่อยอยู่ในหน้า "เพิ่มเติม")
const ITEMS = [
  { path: "/add", label: "เพิ่มรายการ", icon: <Plus size={18} aria-hidden="true" /> },
  { path: "/overview", label: "ภาพรวมงบ", icon: <Home size={18} aria-hidden="true" /> },
  { path: "/summary", label: "สรุป", icon: <BarChart3 size={18} aria-hidden="true" /> },
  { path: "/", label: "รายการของฉัน", icon: <List size={18} aria-hidden="true" /> },
  { path: "/trends", label: "เทียบรายเดือน", icon: <TrendingUp size={18} aria-hidden="true" /> },
  { path: "/recurring", label: "รายการประจำ", icon: <Repeat size={18} aria-hidden="true" /> },
  { path: "/setup", label: "ตั้งงบประมาณ", icon: <SlidersHorizontal size={18} aria-hidden="true" /> },
  { path: "/account", label: "บัญชีของฉัน", icon: <UserRound size={18} aria-hidden="true" /> },
];

// จอคอม: แถบเมนูข้างสีมืด / มือถือ: แถบบนมีแค่โลโก้
export default function WebNavbar({ navigate, logout }) {
  const { pathname } = useLocation();

  return (
    <aside className="bg-canvas-night text-white md:w-60 md:shrink-0 md:h-screen md:sticky md:top-0 flex flex-col px-3.5 py-2 md:py-5 gap-6 z-10">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate("/")}
          className="flex items-center gap-2.5 min-h-11 px-2 text-left"
          aria-label="ไปหน้ารายการของฉัน"
        >
          <img src="/logo-mark.png" alt="JodNid" className="w-8 h-8 rounded-lg" />
          <span className="font-bold text-lg tracking-tight">JodNid</span>
        </button>
        <NotificationBell navigate={navigate} />
      </div>

      <nav aria-label="เมนูหลัก" className="hidden md:flex flex-col gap-1 flex-1">
        {ITEMS.map(({ path, label, icon }) => {
          const active = pathname === path;
          return (
            <button
              key={path}
              onClick={() => navigate(path)}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-2.5 min-h-11 px-3 rounded-lg text-sm transition ${
                active ? "bg-white/10 font-semibold text-white" : "text-hairline hover:bg-white/5"
              }`}
            >
              <span className={`flex ${active ? "text-primary" : ""}`}>{icon}</span>
              {label}
            </button>
          );
        })}

        <PushToggle />

        <button
          onClick={logout}
          className="mt-auto flex items-center gap-2.5 min-h-11 px-3 text-sm text-hairline hover:bg-white/5 border-t border-white/10 pt-3"
        >
          <LogOut size={18} aria-hidden="true" />
          ออกจากระบบ
        </button>
      </nav>
    </aside>
  );
}
