import { useWebAuthStore } from "../../features/webapp/auth/store/web_auth.store";
import { useEffect } from "react";
import LoadingCheckUser from "../components/loading/LoadingCheckUser";
import { useNavigate, Outlet, Navigate, useLocation } from "react-router";

export default function AuthGuard() {
  const { loading, isAuth, isOnboarded } = useWebAuthStore();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // ถ้าโหลดสถานะเสร็จแล้ว และไม่มี user ให้เด้งไปหน้า login
    if (!loading && !isAuth) {
      navigate("/login", { replace: true });
      return;
    }

    // ถ้ายังไม่ onboarding ให้บังคับไปหน้า setup ก่อน
    if (!loading && isAuth && !isOnboarded && location.pathname !== "/setup") {
      navigate("/setup", { replace: true });
    }
  }, [loading, isAuth, isOnboarded, location.pathname, navigate]);

  // 1. ระหว่างเช็คสถานะ login
  if (loading) return <LoadingCheckUser text="กำลังยืนยันตัวตน" />;

  // 2. ถ้ามี User แล้ว ให้แสดงเนื้อหาข้างใน (children)
  // 3. ถ้าไม่มี User ตัว useEffect ข้างบนจะทำงานเพื่อเปลี่ยนหน้า
  return isAuth ? <Outlet /> : <Navigate to="/login" replace />;
}
