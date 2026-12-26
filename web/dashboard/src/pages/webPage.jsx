import { useEffect, useRef } from "react";
import { Navigate, Route, Routes, useNavigate, useParams } from "react-router";
import LoginPage from "../features/webapp/auth/pages/LoginPage";
import AuthGuard from "../common/guard/AuthGuard";
import TransactionListPage from "../features/webapp/transaction/pages/TransactionListPage";
import AddTransactionPage from "../features/webapp/transaction/pages/AddTransactionPage";
import LoginCallbackPage from "../features/webapp/auth/pages/LineCallbackPage";
import { WebOnboarding } from "../features/dashboard/pages/WebOnboarding";
import { MobileOnboarding } from "../features/dashboard/pages/MobileOnboarding";
import { OverviewPage } from "../features/dashboard/pages/OverviewPage";
import Dashboard from "../features/transactions/pages/Dashboard";
import WebNavbar from "../common/components/webComponent/WebNavbar";
import { MobileTabBar } from "../common/components/webComponent/MobileTabBar";
import { TAB_BAR_SPACE } from "../common/lib/tabBar";
import { clearSharedImage } from "../common/lib/pwa";
import { homePath } from "../common/lib/homePath";
import { useMediaQuery } from "../common/lib/useMediaQuery";
import { usePushStore } from "../features/webapp/push/store/push.store";
import { RecurringPage } from "../features/webapp/recurring/pages/RecurringPage";
import { TrendsPage } from "../features/webapp/trends/pages/TrendsPage";
import { AccountPage } from "../features/webapp/account/pages/AccountPage";
import { useWebAuthStore } from "../features/webapp/auth/store/web_auth.store";
import {
  clearOfflineQueue,
  useWebTransaction,
} from "../features/webapp/transaction/store/web.transaction.store";

const LegacySummaryRedirect = () => {
  const { view } = useParams();
  return <Navigate replace to={view === "daily" ? "/summary?view=daily" : "/summary"} />;
};

export default function WebPage() {
  const { userId, logout, isAuth } = useWebAuthStore();
  const navigate = useNavigate();
  // หน้า /setup สลับแบบมือถือ/จอคอมตามจอจริง (หมุนจอ / ย่อขยายหน้าต่าง) — breakpoint เดียวกับ md
  const isMobile = useMediaQuery("(max-width: 767px)");

  // มือถือเปิดแอปที่ "/" → ไปหน้าจดเลย (เฉพาะตอนเปิด ปุ่ม "ดูรายการทั้งหมด" ยังพากลับ "/" ได้)
  // navigate เปลี่ยนตัวทุกครั้งที่ path เปลี่ยน → ใช้ ref กันไม่ให้เด้งซ้ำ
  const checkedHome = useRef(false);
  useEffect(() => {
    if (checkedHome.current) return;
    checkedHome.current = true;
    if (window.location.pathname === "/" && homePath() !== "/") navigate(homePath(), { replace: true });
  }, [navigate]);

  // ส่งรายการที่จดตอนออฟไลน์: ตอนเข้าแอป และทุกครั้งที่เน็ตกลับมา
  useEffect(() => {
    if (!isAuth) return;
    const flush = () => useWebTransaction.getState().flushOfflineQueue();
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [isAuth]);

  // ล้างข้อมูลรายการในหน่วยความจำด้วย ไม่ให้ค้างให้คนที่ใช้เครื่องต่อเห็น
  const handleLogout = async () => {
    useWebTransaction.getState().reset();
    clearOfflineQueue();
    await clearSharedImage();
    await usePushStore.getState().disable().catch(() => {});
    await logout();
    navigate("/login", { replace: true });
  };

  const element = (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/login/callback" element={<LoginCallbackPage />} />
      <Route path="/" element={<AuthGuard />}>
        <Route index element={<TransactionListPage />} />
        <Route path="/add" element={<AddTransactionPage />} />
        <Route
          path="/overview"
          element={
            <div className="max-w-2xl mx-auto">
              <OverviewPage userId={userId} />
            </div>
          }
        />
        <Route path="/summary" element={<Dashboard userId={userId} />} />
        {/* ลิงก์เก่า (bookmark / Web Push ที่ส่งไปแล้ว) → หน้าเดียวแล้วเลือก view ให้ */}
        <Route path="/summary/:view" element={<LegacySummaryRedirect />} />
        <Route
          path="/setup"
          element={
            // มือถือ = stepper ทีละขั้น, จอคอม = หน้าเดียว (logic เดียวกันใน useOnboarding)
            isMobile ? (
              <div className="px-5 pt-6 bg-white min-h-screen">
                <MobileOnboarding userId={userId} />
              </div>
            ) : (
              <WebOnboarding userId={userId} />
            )
          }
        />
        <Route path="/recurring" element={<RecurringPage />} />
        <Route path="/trends" element={<TrendsPage />} />
        <Route path="/account" element={<AccountPage onLogout={handleLogout} />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );

  return (
    <div className="w-full min-h-screen bg-canvas-soft md:flex">
      {isAuth && <WebNavbar navigate={navigate} logout={handleLogout} />}
      {/* มือถือ: เว้นที่ล่างให้แถบเมนู ไม่ให้บังเนื้อหาท้ายหน้า */}
      <div className={`flex-1 min-w-0 ${isAuth ? TAB_BAR_SPACE : ""}`}>{element}</div>
      {isAuth && <MobileTabBar navigate={navigate} />}
    </div>
  );
}
