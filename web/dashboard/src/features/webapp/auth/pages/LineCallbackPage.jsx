import { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router";
import { useWebAuthStore } from "../store/web_auth.store";
import { homePath } from "../../../../common/lib/homePath";

export default function LineCallbackPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const completeLineLogin = useWebAuthStore((state) => state.completeLineLogin);
  const confirmHandoff = useWebAuthStore((state) => state.confirmHandoff);
  const [error, setError] = useState(null);
  // login ที่เริ่มจากแอปบนหน้าจอโฮม: { displayCode, done, busy }
  const [handoff, setHandoff] = useState(null);
  // code ของ LINE ใช้ได้ครั้งเดียว — StrictMode/รีเฟรชทำให้ effect รันซ้ำแล้วครั้งที่สองจะล้ม
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    const params = new URLSearchParams(location.search);
    completeLineLogin(params.get("code"), params.get("state")).then((result) => {
      if (result.handoff) {
        setHandoff({ displayCode: result.displayCode, done: false, busy: false });
        return;
      }
      if (!result.success) {
        setError(result.error);
        return;
      }
      navigate(result.isOnboarded ? homePath() : "/setup", { replace: true });
    });
  }, [location.search, navigate, completeLineLogin]);

  const handleConfirm = async () => {
    const params = new URLSearchParams(location.search);
    setHandoff((h) => ({ ...h, busy: true }));
    const result = await confirmHandoff(params.get("code"), params.get("state"));
    if (!result.success) {
      setHandoff(null);
      setError(result.error);
      return;
    }
    setHandoff((h) => ({ ...h, busy: false, done: true }));
  };

  if (handoff) {
    return (
      <div className="max-w-md mx-auto min-h-screen bg-white p-6 flex flex-col justify-center items-center text-center">
        {handoff.done ? (
          <>
            <div className="text-5xl mb-4">✅</div>
            <h1 className="text-2xl font-extrabold text-gray-800 mb-2">เข้าสู่ระบบแล้ว</h1>
            <p className="text-gray-500 max-w-xs">
              กลับไปที่แอป JodNid บนหน้าจอโฮมได้เลย แอปจะเข้าสู่ระบบให้เอง
            </p>
          </>
        ) : (
          <>
            <div className="text-5xl mb-4">📲</div>
            <h1 className="text-2xl font-extrabold text-gray-800 mb-2">ยืนยันเข้าสู่ระบบในแอป</h1>
            <p className="text-gray-500 max-w-xs mb-6">
              ตรวจว่ารหัสนี้ตรงกับที่แอป JodNid บนเครื่องนี้แสดงอยู่
            </p>
            <p className="text-5xl font-black tracking-[0.3em] text-primary-ink mb-6" aria-label="รหัสยืนยัน">
              {handoff.displayCode}
            </p>
            <p className="text-xs text-red-600 max-w-xs mb-6">
              ⚠️ ถ้าคุณไม่ได้กดเข้าสู่ระบบจากแอป JodNid เอง ห้ามกดยืนยัน
            </p>
            <button
              onClick={handleConfirm}
              disabled={handoff.busy}
              className="w-full max-w-xs min-h-11 py-3 bg-primary text-white rounded-2xl font-semibold disabled:opacity-60"
            >
              {handoff.busy ? "กำลังยืนยัน..." : "รหัสตรงกัน ยืนยัน"}
            </button>
            <button
              onClick={() => navigate("/login", { replace: true })}
              className="mt-3 min-h-11 px-4 text-sm font-semibold text-gray-500"
            >
              ยกเลิก
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto min-h-screen bg-white p-6 flex flex-col justify-center items-center text-center">
      <div className="w-16 h-16 bg-primary-soft rounded-2xl flex items-center justify-center mb-6 shadow-sm border border-primary-soft-strong animate-pulse">
        <span className="text-3xl">🔑</span>
      </div>

      <h1 className="text-2xl font-extrabold text-gray-800 tracking-tight mb-2">
        กำลังเข้าสู่ระบบ
      </h1>

      {error ? (
        <div className="mt-4 p-4 bg-red-50 border border-red-100 rounded-2xl w-full">
          <p className="text-sm text-red-600 font-medium">⚠️ {error}</p>
          <button
            onClick={() => navigate("/login", { replace: true })}
            className="mt-4 px-4 py-2 bg-gray-100 text-gray-600 rounded-xl text-sm font-semibold hover:bg-gray-200 transition"
          >
            กลับไปหน้าเข้าสู่ระบบ
          </button>
        </div>
      ) : (
        <p className="text-sm text-gray-400 mt-1 max-w-xs">กำลังตรวจสอบข้อมูล กรุณารอสักครู่...</p>
      )}
    </div>
  );
}
