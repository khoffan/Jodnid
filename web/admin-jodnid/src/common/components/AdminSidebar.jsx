import { Check, FolderTree, LayoutDashboard, LogOut, ScrollText, SlidersHorizontal, Users } from "lucide-react";
import { NavLink, useNavigate } from "react-router";
import useAuthStore from "../../features/authentication/store/auth.store";

const GROUPS = [
  {
    label: "MONITOR",
    items: [
      { label: "Overview", path: "/", icon: LayoutDashboard },
      { label: "Logs", path: "/logs", icon: ScrollText },
    ],
  },
  {
    label: "MANAGE",
    items: [
      { label: "Configs", path: "/configs", icon: SlidersHorizontal },
      { label: "Users", path: "/users", icon: Users },
      { label: "Categories", path: "/categories", icon: FolderTree },
    ],
  },
];

const linkClass = ({ isActive }) =>
  `flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg whitespace-nowrap transition-colors ${
    isActive
      ? "bg-night-hover text-white font-semibold [&>svg]:text-green-400"
      : "text-night-text hover:bg-night-hover/60 hover:text-white"
  }`;

// จอใหญ่เป็นแถบข้างเต็มความสูง จอเล็กยุบเป็นแถบบนที่เลื่อนเมนูแนวนอนได้
export default function AdminSidebar() {
  const navigate = useNavigate();
  const { user, signOut } = useAuthStore();
  const displayName = user?.name || user?.email?.split("@")[0] || "admin";

  const handleLogout = () => {
    signOut();
    navigate("/", { replace: true });
  };

  return (
    <nav
      aria-label="Admin"
      className="bg-night text-night-text lg:w-60 lg:shrink-0 lg:h-full lg:overflow-y-autopx-3.5 py-3 lg:py-5 flex flex-col gap-3 lg:gap-6"
    >
      <div className="flex items-center gap-2.5 px-2">
        <div className="w-8 h-8 rounded-lg bg-brand-bright flex items-center justify-center">
          <Check size={18} strokeWidth={2.75} className="text-night" aria-hidden="true" />
        </div>
        <div className="flex flex-col leading-tight">
          <span className="font-bold text-[15px] text-white">JodNid</span>
          <span className="text-[11px] tracking-[0.08em] text-night-muted">ADMIN CONSOLE</span>
        </div>
      </div>

      <div className="flex lg:flex-col gap-1 lg:gap-6 overflow-x-auto -mx-1 px-1">
        {GROUPS.map((group) => (
          <div key={group.label} className="flex lg:flex-col gap-1 lg:gap-0.5">
            <span className="hidden lg:block text-[11px] tracking-[0.08em] text-night-muted px-2.5 pb-1.5">
              {group.label}
            </span>
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink key={item.path} to={item.path} end className={linkClass}>
                  <Icon size={18} aria-hidden="true" />
                  {item.label}
                </NavLink>
              );
            })}
          </div>
        ))}
        {/* จอเล็กซ่อนการ์ดโปรไฟล์ด้านล่าง จึงต้องมีทางไปหน้าโปรไฟล์ (ปุ่มออกจากระบบอยู่ในนั้น) */}
        <NavLink
          to="/profile"
          className={(state) => `lg:hidden ${linkClass(state)}`}
        >
          {displayName}
        </NavLink>
      </div>

      <div className="hidden lg:flex mt-auto items-center gap-2.5 px-2.5 pt-3 border-t border-night-line">
        <div className="w-8 h-8 rounded-full bg-night-hover text-white font-semibold flex items-center justify-center">
          {displayName.charAt(0).toUpperCase()}
        </div>
        <NavLink to="/profile" className="flex-1 min-w-0 flex flex-col leading-tight group">
          <span className="text-white font-medium truncate group-hover:underline">{displayName}</span>
          <span className="text-xs text-night-muted truncate">{user?.email}</span>
        </NavLink>
        <button
          type="button"
          onClick={handleLogout}
          aria-label="Sign out"
          title="ออกจากระบบ"
          className="w-11 h-11 rounded-lg flex items-center justify-center hover:bg-night-hover hover:text-white"
        >
          <LogOut size={18} />
        </button>
      </div>
    </nav>
  );
}
