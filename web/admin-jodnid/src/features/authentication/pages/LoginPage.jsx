import { useEffect } from "react";
import { Navigate } from "react-router";
import { MessageCircle } from "lucide-react";
import useAuthStore from "../store/auth.store";
import useShellStore from "../../shell/store/shell.store";
import { Alert } from "../../../common/components/ui";

// /api/health ไม่ต้อง login — บอกได้ตั้งแต่หน้านี้ว่า backend ตอบไหม และรันเวอร์ชันไหน
const HealthChip = ({ label, value, ok }) => (
  <div className="border border-night-line rounded-xl px-3.5 py-3">
    <span className="text-xs text-night-muted">{label}</span>
    <p className="mt-1 text-white font-semibold flex items-center gap-2">
      {ok !== undefined && (
        <span className={`w-2 h-2 rounded-full ${ok ? "bg-brand-bright" : "bg-red-500"}`} aria-hidden="true" />
      )}
      <span className={ok === undefined ? "font-mono text-[13px]" : ""}>{value}</span>
    </p>
  </div>
);

export default function LoginPage() {
  const { user, startLogin, authError: errorMsg } = useAuthStore();
  const { health, fetchHealth } = useShellStore();

  useEffect(() => {
    fetchHealth();
  }, [fetchHealth]);

  if (user) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen grid grid-cols-2">
      <section className="bg-night text-night-text px-16 py-14 flex flex-col gap-7">
        <div className="flex items-center gap-3">
          <img src="/logo-mark.png" alt="" className="w-10 h-10 rounded-[10px]" />
          <div className="flex flex-col leading-tight">
            <span className="font-bold text-lg text-white">JodNid</span>
            <span className="text-xs tracking-[0.08em] text-night-muted">ADMIN CONSOLE</span>
          </div>
        </div>
        <div className="mt-auto space-y-3.5 max-w-[460px]">
          <h1 className="text-[40px] leading-tight font-bold text-white tracking-tight">ดูแลจดนิดจากที่เดียว</h1>
          <p className="text-base leading-relaxed">สถานะระบบ, log, cron, ผู้ใช้ และสวิตช์ปิดฟีเจอร์ฉุกเฉิน</p>
        </div>
        <div className="grid grid-cols-3 gap-3 max-w-[520px]">
          <HealthChip label="API" value={health ? "ตอบปกติ" : "ไม่ตอบ"} ok={!!health} />
          <HealthChip label="Version" value={health?.commit ?? "—"} />
          <HealthChip label="เวลา server" value={health?.server_time?.slice(11, 16) ?? "—"} />
        </div>
        <p className="text-xs text-night-muted">ทุกการกระทำที่แก้ข้อมูลถูกบันทึกใน audit log</p>
      </section>

      <section className="bg-canvas flex items-center justify-center p-14">
        <div className="w-[400px] bg-white border border-line rounded-[18px] p-9 flex flex-col gap-5">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">เข้าสู่ระบบ</h2>
            <p className="mt-1.5 text-muted leading-relaxed">เฉพาะบัญชี LINE ที่อยู่ในรายชื่อผู้ดูแลเท่านั้น</p>
          </div>
          {/* เขียว LINE กับตัวขาว contrast แค่ 2.3:1 — ใช้ตัวเข้มแทน */}
          <button
            type="button"
            onClick={startLogin}
            className="h-12 rounded-xl bg-[#06c755] text-night text-[15px] font-semibold flex items-center justify-center gap-2.5 hover:bg-[#05b14c] transition-colors"
          >
            <MessageCircle size={20} aria-hidden="true" />
            เข้าสู่ระบบด้วย LINE
          </button>
          {errorMsg && <Alert>{errorMsg}</Alert>}
          <p className="text-xs text-muted leading-relaxed">
            session อยู่ได้ 7 วัน · เพิ่มผู้ดูแลได้ทาง <span className="font-mono">scripts/seed_admin.py</span> เท่านั้น
          </p>
        </div>
      </section>
    </div>
  );
}
