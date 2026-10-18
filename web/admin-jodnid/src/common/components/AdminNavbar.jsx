import { FolderTree, LayoutDashboard, ScrollText, Settings, Users } from "lucide-react";
import { Link as RouterLink, useLocation, useNavigate } from "react-router";
import useAuthStore from "../../features/authentication/store/auth.store";
import UserProfileCard from "./UserProfileCard";

export default function AdminNavbar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const menuItems = [
    { label: "Configs", path: "/", icon: <Settings size={18} /> },
    { label: "Stats", path: "/dashboard", icon: <LayoutDashboard size={18} /> },
    { label: "Logs", path: "/logs", icon: <ScrollText size={18} /> },
    { label: "Users", path: "/users", icon: <Users size={18} /> },
    { label: "Categories", path: "/categories", icon: <FolderTree size={18} /> },
  ];

  const { user, signOut } = useAuthStore();

  const handleLogout = () => {
    signOut();
    navigate("/", {
      replace: true,
    });
  };

  return (
    <nav className="flex items-center px-6 py-3 border-b border-gray-200 bg-white/70 backdrop-blur-md sticky top-0 z-50 justify-between">
      <div className="flex items-center gap-2">
        <img src="/logo-mark.png" alt="JodNid" className="w-8 h-8 rounded-lg" />
        <p className="font-bold text-gray-800">JodNid ADMIN</p>
      </div>
      <div className="hidden sm:flex items-center gap-6">
        {menuItems.map((item) => {
          const isActive = pathname === item.path;
          return (
            <RouterLink
              key={item.path}
              to={item.path}
              className={`flex items-center gap-2 font-medium transition-colors ${isActive ? "text-blue-600" : "text-gray-600 hover:text-gray-900"}`}
            >
              {item.icon} {item.label}
            </RouterLink>
          );
        })}
      </div>
      <UserProfileCard user={user} handleLogout={handleLogout} />
    </nav>
  );
}
