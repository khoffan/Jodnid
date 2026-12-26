import { useEffect } from "react";
import { Check, FolderTree, LayoutDashboard, LogOut, ScrollText, SlidersHorizontal, Users } from "lucide-react";
import { NavLink, useNavigate } from "react-router";
import useAuthStore from "../../features/authentication/store/auth.store";
import useShellStore from "../../features/shell/store/shell.store";

const GROUPS = [
  {
    label: "MONITOR",
    items: [
      { label: "Overview", path: "/", icon: LayoutDashboard },
      { label: "Logs", path: "/logs", icon: ScrollText, badge: "errors" },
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
  `flex items-center gap-2.5 px-2.5 h-10 rounded-lg whitespace-nowrap transition-colors ${
    isActive
      ? "bg-night-hover text-white font-semibold [&>svg]:text-green-400"
      : "text-night-text hover:bg-night-hover/60 hover:text-white"
  }`;

// แถบข้างเต็มความสูง (console ใช้บนจอคอมเท่านั้น)
export default function AdminSidebar() {
  const navigate = useNavigate();
  const { user, signOut } = useAuthStore();
  const { health, errors24h, fetchHealth, fetchErrorCount } = useShellStore();
  const displayName = user?.name || user?.email?.split("@")[0] || "admin";

  useEffect(() => {
    fetchHealth();
    fetchErrorCount();
  }, [fetchHealth, fetchErrorCount]);

  const handleLogout = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  const offset = health?.server_time?.slice(-6);

  return (
    <nav
      aria-label="Admin"
      className="bg-night text-night-text w-62 shrink-0 h-full overflow-y-auto px-3.5 py-5 flex flex-col gap-6"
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

      {GROUPS.map((group) => (
        <div key={group.label} className="flex flex-col gap-0.5">
          <span className="text-[11px] tracking-[0.08em] text-night-muted px-2.5 pb-1.5">{group.label}</span>
          {group.items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.path} to={item.path} end className={linkClass}>
                <Icon size={18} aria-hidden="true" />
                {item.label}
                {item.badge === "errors" && errors24h > 0 && (
                  <span
                    className="ml-auto text-[11px] font-semibold bg-red-900 text-red-100 rounded-full px-2 py-px"
                    title="ERROR ใน 24 ชั่วโมง"
                  >
                    {errors24h > 99 ? "99+" : errors24h}
                    <span className="sr-only"> error ใน 24 ชั่วโมง</span>
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>
      ))}

      <div className="mt-auto flex flex-col gap-3">
        <div className="border border-night-line rounded-[10px] px-3 py-2.5 flex flex-col gap-1">
          <span className="text-[11px] tracking-[0.08em] text-night-muted">ENVIRONMENT</span>
          <span className="flex items-center gap-2 text-white font-semibold">
            <span
              className={`w-2 h-2 rounded-full ${health ? "bg-brand-bright" : "bg-gray-500"}`}
              aria-hidden="true"
            />
            {health ? (health.commit === "local" ? "Local" : "Production") : "ไม่ทราบสถานะ"}
          </span>
          {health && (
            <span className="font-mono text-[11px] text-night-muted">
              {health.commit}
              {offset && ` · ${offset}`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5 px-1.5 pt-3 border-t border-night-line">
          {user?.profile ? (
            <img src={user.profile} alt="" className="w-8 h-8 rounded-full object-cover" />
          ) : (
            <div className="w-8 h-8 rounded-full bg-night-hover text-white font-semibold flex items-center justify-center">
              {displayName.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="flex-1 min-w-0 flex flex-col leading-tight">
            <span className="text-white font-medium truncate">{displayName}</span>
            <span className="text-xs text-night-muted truncate">{user?.role ?? "—"} · LINE</span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="ออกจากระบบ"
            title="ออกจากระบบ"
            className="w-10 h-10 rounded-lg flex items-center justify-center hover:bg-night-hover hover:text-white"
          >
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </nav>
  );
}
