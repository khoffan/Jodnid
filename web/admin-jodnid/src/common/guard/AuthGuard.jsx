import { useEffect } from "react";
import { useNavigate, Outlet, Navigate } from "react-router";
import useAuthStore from "../../features/authentication/store/auth.store";

export default function AuthGuard() {
  const { user, isLoading } = useAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    // ถ้าโหลดสถานะเสร็จแล้ว และไม่มี user ให้เด้งไปหน้า login
    if (!isLoading && !user) {
      navigate("/login", { replace: true });
    }
  }, [user, isLoading, navigate]);

  // 1. ระหว่างถาม backend ว่า session ยังใช้ได้ไหม (isLoading) ให้โชว์หน้าโหลด
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-brand border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="mt-4 text-muted font-medium">กำลังยืนยันตัวตน...</p>
        </div>
      </div>
    );
  }

  // 2. ถ้ามี User แล้ว ให้แสดงเนื้อหาข้างใน (children)
  // 3. ถ้าไม่มี User ตัว useEffect ข้างบนจะทำงานเพื่อเปลี่ยนหน้า
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}
