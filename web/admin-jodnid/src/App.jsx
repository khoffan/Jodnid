import { useEffect } from "react";
import { Routes, Route, Navigate } from "react-router";
import { SystemConfiguration } from "./features/systemConfiguration/pages/SystemConfiguration";

import AdminSidebar from "./common/components/AdminSidebar";
import LoginPage from "./features/authentication/pages/LoginPage";
import LoginCallbackPage from "./features/authentication/pages/LoginCallbackPage";
import AuthGuard from "./common/guard/AuthGuard";
import useAuthStore from "./features/authentication/store/auth.store";
import ProfilePage from "./features/profile/pages/ProfilePage";
import { DashboardPage } from "./features/monitoring/pages/DashboardPage";
import { SystemLogPage } from "./features/monitoring/pages/SystemLogPage";
import { UsersPage } from "./features/users/pages/UsersPage";
import { CategoriesPage } from "./features/categories/pages/CategoriesPage";

const element = (
  <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/login/callback" element={<LoginCallbackPage />} />
    <Route path="/" element={<AuthGuard />}>
      <Route index element={<DashboardPage />} />
      <Route path="configs" element={<SystemConfiguration />} />
      {/* URL เดิมก่อนย้าย Overview มาเป็นหน้าแรก — bookmark เก่าจะได้ไม่เจอหน้าว่าง */}
      <Route path="dashboard" element={<Navigate to="/" replace />} />
      <Route path="logs" element={<SystemLogPage />} />
      <Route path="users" element={<UsersPage />} />
      <Route path="categories" element={<CategoriesPage />} />
      <Route path="profile" element={<ProfilePage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </Routes>
);

export default function App() {
  const { user, isLoading } = useAuthStore();
  useEffect(() => {
    // หน้า callback แลก code เอง — ไม่ต้องถาม /me ซ้อน (จะได้ 401 แล้วเด้งกลับหน้า login ก่อน)
    if (window.location.pathname === "/login/callback") {
      useAuthStore.setState({ isLoading: false });
      return;
    }
    useAuthStore.getState().loadMe();
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen w-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }
  return (
    // จอใหญ่: ล็อกความสูงเท่าจอ ให้ sidebar อยู่กับที่ แล้วเลื่อนเฉพาะเนื้อหาใน main
    <div className="min-h-screen lg:flex lg:h-screen lg:overflow-hidden">
      {user && <AdminSidebar />}
      <main className="flex-1 min-w-0 lg:overflow-y-auto">{element}</main>
    </div>
  );
}
