import { useEffect } from "react";
import { Routes, Route, Navigate } from "react-router";
import { SystemConfiguration } from "./features/systemConfiguration/pages/SystemConfiguration";

import AdminSidebar from "./common/components/AdminSidebar";
import TopBar from "./common/components/TopBar";
import LoginPage from "./features/authentication/pages/LoginPage";
import LoginCallbackPage from "./features/authentication/pages/LoginCallbackPage";
import AuthGuard from "./common/guard/AuthGuard";
import useAuthStore from "./features/authentication/store/auth.store";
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
      {/* หน้าโปรไฟล์เดิม — ชื่อ/role/ออกจากระบบย้ายไปอยู่มุมล่างของแถบข้างแล้ว */}
      <Route path="profile" element={<Navigate to="/" replace />} />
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
    // console ใช้บนจอคอมเท่านั้น: กว้างอย่างน้อย 1280px, ล็อกความสูงเท่าจอ
    // แถบข้างกับแถบบนอยู่กับที่ เลื่อนเฉพาะเนื้อหา (หน้าต่างแคบกว่านี้เลื่อนแนวนอนเอา)
    <div className="h-screen min-w-[1280px] flex overflow-hidden">
      {user && <AdminSidebar />}
      <div className="flex-1 min-w-0 flex flex-col">
        {user && <TopBar />}
        <main className="flex-1 min-h-0 overflow-y-auto">{element}</main>
      </div>
    </div>
  );
}
