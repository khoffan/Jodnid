import { useState } from "react";
import { useLocation } from "react-router";
import {
  BarChart3,
  Home,
  List,
  LogOut,
  Menu,
  Plus,
  Repeat,
  SlidersHorizontal,
  TrendingUp,
  UserRound,
  X,
} from "lucide-react";
import { PushToggle } from "../../../features/webapp/push/components/PushToggle";

// มือถือโชว์แค่เมนูที่ใช้บ่อย (desktopOnly ซ่อนบนจอเล็ก แต่ยังเข้าผ่าน URL ได้)
const ITEMS = [
  { path: "/add", label: "เพิ่มรายการ", icon: <Plus size={18} aria-hidden="true" /> },
  { path: "/overview", label: "ภาพรวมงบ", icon: <Home size={18} aria-hidden="true" /> },
  { path: "/summary", label: "สรุป", icon: <BarChart3 size={18} aria-hidden="true" /> },
  { path: "/", label: "รายการของฉัน", icon: <List size={18} aria-hidden="true" />, desktopOnly: true },
  { path: "/trends", label: "เทียบรายเดือน", icon: <TrendingUp size={18} aria-hidden="true" />, desktopOnly: true },
  { path: "/recurring", label: "รายการประจำ", icon: <Repeat size={18} aria-hidden="true" />, desktopOnly: true },
  { path: "/setup", label: "ตั้งงบประมาณ", icon: <SlidersHorizontal size={18} aria-hidden="true" />, desktopOnly: true },
  // ไม่ desktopOnly — มือถือต้องเข้าหน้าบัญชีได้ (ลบบัญชี)
  { path: "/account", label: "บัญชีของฉัน", icon: <UserRound size={18} aria-hidden="true" /> },
];

// แถบเมนูข้างสีมืด (จอคอม) / แถบบน + เมนูพับ (มือถือ)
export default function WebNavbar({ navigate, logout }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();

  const handleNavigate = (path) => {
    setMenuOpen(false);
    navigate(path);
  };

  return (
    <aside className="bg-canvas-night text-white md:w-60 md:shrink-0 md:h-screen md:sticky md:top-0 flex flex-col px-3.5 py-4 md:py-5 gap-6 z-10">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => handleNavigate("/")}
          className="flex items-center gap-2.5 px-2 text-left"
          aria-label="ไปหน้ารายการของฉัน"
        >
          <img src="/logo-mark.png" alt="JodNid" className="w-8 h-8 rounded-lg" />
          <span className="font-bold text-lg tracking-tight">JodNid</span>
        </button>
        <button
          type="button"
          className="md:hidden p-2 rounded-lg text-hairline hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-primary"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label="เปิดเมนู"
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      <nav
        aria-label="เมนูหลัก"
        className={`${menuOpen ? "flex" : "hidden"} md:flex flex-col gap-1 md:flex-1`}
      >
        {ITEMS.map(({ path, label, icon, desktopOnly }) => {
          const active = pathname === path;
          return (
            <button
              key={path}
              onClick={() => handleNavigate(path)}
              aria-current={active ? "page" : undefined}
              className={`${desktopOnly ? "hidden md:flex" : "flex"} items-center gap-2.5 min-h-11 px-3 rounded-lg text-sm transition ${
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
          onClick={() => {
            setMenuOpen(false);
            logout();
          }}
          className="md:mt-auto flex items-center gap-2.5 min-h-11 px-3 rounded-lg text-sm text-hairline hover:bg-white/5 md:border-t md:border-white/10 md:rounded-none md:pt-3"
        >
          <LogOut size={18} aria-hidden="true" />
          ออกจากระบบ
        </button>
      </nav>
    </aside>
  );
}
