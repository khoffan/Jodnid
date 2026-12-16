import { Navigate } from "react-router";
import useAuthStore from "../store/auth.store";
import { Alert } from "../../../common/components/ui";

export default function LoginPage() {
  const { user, startLogin, authError: errorMsg } = useAuthStore();

  if (user) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen flex flex-wrap bg-canvas">
      <div className="flex-[1_1_420px] bg-night text-night-text px-8 sm:px-12 py-10 sm:py-12 flex flex-col justify-between gap-10">
        <div className="flex items-center gap-3">
          <img src="/logo-mark.png" alt="" className="w-10 h-10 rounded-[10px]" />
          <div className="flex flex-col leading-tight">
            <span className="font-bold text-[17px] text-white">JodNid</span>
            <span className="text-[11px] tracking-[0.08em] text-night-muted">ADMIN CONSOLE</span>
          </div>
        </div>
        <div className="space-y-4 max-w-md">
          <h1 className="text-4xl leading-tight font-bold text-white tracking-tight">หลังบ้านของจดนิด</h1>
          <p className="text-base leading-relaxed text-[#b7c6bc]">
            ดูสุขภาพระบบ ปิด-เปิดฟีเจอร์ และช่วยผู้ใช้ที่ยอดงบเพี้ยน — สำหรับผู้ดูแลระบบเท่านั้น
          </p>
        </div>
        <span className="text-xs text-night-muted">ทุกการกระทำที่แก้ข้อมูลถูกบันทึกใน audit log</span>
      </div>

      <div className="flex-[999_1_480px] flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[400px] space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-[26px] font-bold tracking-tight">Sign in</h2>
            <p className="text-muted">ใช้บัญชี LINE ที่ลงทะเบียนเป็น admin</p>
          </div>

          {errorMsg && <Alert>{errorMsg}</Alert>}

          <button
            type="button"
            onClick={startLogin}
            className="w-full h-12 rounded-[10px] font-semibold bg-[#06c755] text-white hover:bg-[#05b14c] transition-colors"
          >
            Sign in with LINE
          </button>
        </div>
      </div>
    </div>
  );
}
