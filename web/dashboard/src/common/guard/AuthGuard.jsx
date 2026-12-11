import { useWebAuthStore } from "../../features/webapp/auth/store/web_auth.store";
import { useEffect } from "react";
import LoadingCheckUser from "../components/loading/LoadingCheckUser";
import { useNavigate, Outlet, Navigate, useLocation } from "react-router";
import { WifiOff } from "lucide-react";

export default function AuthGuard() {
  const { loading, isAuth, isOnboarded, offline } = useWebAuthStore();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // ถ้าโหลดสถานะเสร็จแล้ว และไม่มี user ให้เด้งไปหน้า login
    if (!loading && !isAuth && !offline) {
      navigate("/login", { replace: true });
      return;
    }

    // ถ้ายังไม่ onboarding ให้บังคับไปหน้า setup ก่อน
    if (!loading && isAuth && !isOnboarded && location.pathname !== "/setup") {
      navigate("/setup", { replace: true });
    }
  }, [loading, isAuth, isOnboarded, offline, location.pathname, navigate]);

  // 1. ระหว่างเช็คสถานะ login
  if (loading) return <LoadingCheckUser text="กำลังยืนยันตัวตน" />;

  // เปิดแอปตอนเน็ตหลุด: ยังไม่รู้ว่า session ดีไหม อย่าเด้งไป login
  if (offline && !isAuth) {
    return (
      <main className="min-h-dvh flex flex-col items-center justify-center gap-4 p-6 text-center">
        <WifiOff size={40} aria-hidden="true" className="text-gray-400" />
        <p role="alert" className="text-base">
          📡 ไม่มีอินเทอร์เน็ต เชื่อมต่อแล้วลองใหม่อีกครั้ง
        </p>
        <button
          onClick={() => window.location.reload()}
          className="min-h-11 px-5 rounded-lg bg-primary-ink text-white font-semibold"
        >
          ลองใหม่
        </button>
      </main>
    );
  }

  // 2. ถ้ามี User แล้ว ให้แสดงเนื้อหาข้างใน (children)
  // 3. ถ้าไม่มี User ตัว useEffect ข้างบนจะทำงานเพื่อเปลี่ยนหน้า
  return isAuth ? <Outlet /> : <Navigate to="/login" replace />;
}
