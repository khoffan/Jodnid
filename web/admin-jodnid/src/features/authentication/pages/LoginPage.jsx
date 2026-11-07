import { useState } from "react";
import { Navigate } from "react-router";
import useAuthStore from "../store/auth.store";
import { Alert } from "../../../common/components/ui";
import { field } from "../../../common/lib/classes";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // error เก็บใน store: การตรวจสิทธิ์จบใน verifyAdmin ซึ่งอาจทำงานตอนหน้านี้ถูก render ใหม่
  const { user, signIn, isVerifying, authError: errorMsg } = useAuthStore();

  const handleSubmit = async (e) => {
    e.preventDefault();
    await signIn(email, password);
  };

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
            <p className="text-muted">ใช้บัญชี Firebase ที่ลงทะเบียนเป็น admin</p>
          </div>

          {errorMsg && <Alert>{errorMsg}</Alert>}

          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-ink-soft">Email</span>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`${field} h-12`}
                placeholder="name@example.com"
                required
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-ink-soft">Password</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${field} h-12`}
                placeholder="••••••••"
                required
              />
            </label>

            <button
              type="submit"
              disabled={isVerifying}
              className={`w-full h-12 mt-1 rounded-[10px] font-semibold transition-colors ${
                isVerifying
                  ? "bg-field text-ink-soft cursor-wait"
                  : "bg-brand text-white hover:bg-brand-hover"
              }`}
            >
              {isVerifying ? "กำลังตรวจสอบสิทธิ์..." : "เข้าสู่ระบบ"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
