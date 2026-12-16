import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router";
import useAuthStore from "../store/auth.store";

// LINE เด้งกลับมาพร้อม ?code=&state= → แลกเป็น cookie session ที่ backend
export default function LoginCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const started = useRef(false); // code ใช้ได้ครั้งเดียว — กัน StrictMode เรียก effect ซ้ำ

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    useAuthStore
      .getState()
      .completeLogin(params.get("code"), params.get("state"))
      .then((ok) => navigate(ok ? "/" : "/login", { replace: true }));
  }, [params, navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-canvas">
      <div className="text-center">
        <div className="w-12 h-12 border-4 border-brand border-t-transparent rounded-full animate-spin mx-auto"></div>
        <p className="mt-4 text-muted font-medium">กำลังตรวจสอบสิทธิ์...</p>
      </div>
    </div>
  );
}
