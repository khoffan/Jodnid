import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { useWebAuthStore } from "../store/web_auth.store";
import { homePath } from "../../../../common/lib/homePath";
import { isStandalone } from "../../../../common/lib/device";
import { useInstallStore } from "../../install/store/install.store";
import { InstallSteps } from "../../install/components/InstallSteps";

export default function LoginPage() {
  const { login, error, loading, isAuth, handoffCode, claimHandoff, cancelHandoff, notice } =
    useWebAuthStore();
  const [notYet, setNotYet] = useState(false);
  const { platform, installed } = useInstallStore();
  // มือถือที่ยังเปิดผ่านเบราว์เซอร์: ให้การติดตั้งเป็นทางหลัก ปุ่ม login ในเบราว์เซอร์เป็นทางรอง
  const promoteInstall = !!platform && !installed;
  // Android กดติดตั้งจากหน้านี้สำเร็จ แต่ยังอยู่ในแท็บเบราว์เซอร์
  const justInstalled = installed && !isStandalone();

  // แอปบนหน้าจอโฮม: กลับมาจาก Safari แล้วรับ session ทันที
  useEffect(() => {
    if (!handoffCode) return;
    const onVisible = () => document.visibilityState === "visible" && claimHandoff();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [handoffCode, claimHandoff]);

  if (isAuth) return <Navigate to={homePath()} replace />;

  if (handoffCode) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[80vh] px-4 text-center">
        <div className="w-full max-w-sm bg-white border border-gray-100 rounded-3xl p-8 shadow-xl">
          <h2 className="text-lg font-semibold text-gray-700 mb-2">รอยืนยันใน Safari</h2>
          <p className="text-sm text-gray-500 mb-6">
            เข้าสู่ระบบ LINE ใน Safari แล้วกดยืนยันรหัสนี้ จากนั้นกลับมาที่แอป
          </p>
          <p className="text-5xl font-black tracking-[0.3em] text-primary-ink mb-6" aria-label="รหัสยืนยัน">
            {handoffCode}
          </p>
          <button
            onClick={async () => setNotYet(!(await claimHandoff()))}
            className="w-full min-h-11 py-3 bg-primary text-white rounded-2xl font-semibold"
          >
            ยืนยันแล้ว เข้าใช้งาน
          </button>
          <button onClick={cancelHandoff} className="mt-3 min-h-11 px-4 text-sm font-semibold text-gray-500">
            ยกเลิก
          </button>
          {notYet && !error && (
            <p className="mt-4 text-sm text-gray-500">ยังไม่ได้ยืนยันใน Safari — ยืนยันรหัสแล้วกลับมากดอีกครั้ง</p>
          )}
          {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-[80vh] px-4">
      {/* โลโก้และชื่อแอป */}
      <div className={`text-center ${promoteInstall ? "mb-6" : "mb-10"}`}>
        <img
          src="/logo-mark.png"
          alt="JodNid"
          className={`${promoteInstall ? "w-14 h-14" : "w-20 h-20"} rounded-2xl mx-auto mb-4 shadow-sm border border-gray-100`}
        />
        <h1 className="text-4xl font-extrabold text-gray-800 tracking-tight mb-2">
          JodNid
        </h1>
        <p className="text-gray-500 max-w-xs mx-auto">
          สมุดบัญชีอัจฉริยะ บันทึกรายรับ-รายจ่ายของคุณได้ทุกที่ทุกเวลา
        </p>
      </div>

      {/* เช่น หลังลบบัญชี */}
      {notice && (
        <p role="status" className="w-full max-w-sm mb-4 p-3 rounded-xl bg-primary-soft text-primary-ink text-sm text-center">
          {notice}
        </p>
      )}

      {promoteInstall && (
        <section
          aria-labelledby="install-title"
          className="w-full max-w-sm bg-white border-2 border-primary rounded-3xl p-6 shadow-xl mb-6"
        >
          <span className="inline-block mb-3 px-2.5 py-1 rounded-full bg-primary-soft text-primary-ink text-xs font-bold">
            แนะนำ · ทำก่อนเข้าสู่ระบบ
          </span>
          <h2 id="install-title" className="text-xl font-bold text-ink mb-1">
            ติดตั้งจดนิดลงหน้าจอโฮม
          </h2>
          <p className="text-sm text-ink-mute mb-5">
            เปิดจากไอคอนได้ทันที เต็มจอเหมือนแอป และรับแจ้งเตือนงบได้
            {platform === "ios" &&
              " — ติดตั้งก่อนแล้วเข้าสู่ระบบในแอปทีเดียว ถ้าเข้าสู่ระบบใน Safari ตอนนี้ ต้องเข้าสู่ระบบใหม่อีกครั้งในแอป"}
          </p>
          <InstallSteps loggedIn={false} />
        </section>
      )}

      {justInstalled && (
        <p role="status" className="w-full max-w-sm mb-6 p-4 rounded-2xl bg-primary-soft text-primary-ink text-sm text-center font-semibold">
          ✅ ติดตั้งแล้ว เปิดจดนิดจากไอคอนบนหน้าจอหลักแล้วเข้าสู่ระบบได้เลย
        </p>
      )}

      {/* การ์ด Login — ตอนชวนติดตั้งเป็นทางรอง (ปุ่มขอบ ไม่ใช่ปุ่มเขียว) */}
      <div
        className={`w-full max-w-sm flex flex-col items-center ${
          promoteInstall ? "px-2" : "bg-white border border-gray-100 rounded-3xl p-8 shadow-xl"
        }`}
      >
        <h2 className={promoteInstall ? "text-sm text-ink-mute mb-3" : "text-lg font-semibold text-gray-700 mb-6"}>
          {promoteInstall ? "หรือใช้งานในเบราว์เซอร์ไปก่อน" : "เข้าสู่ระบบเพื่อใช้งาน"}
        </h2>

        {/* ปุ่ม Login */}
        <button
          onClick={login}
          disabled={loading}
          className={`w-full py-3.5 px-6 rounded-2xl font-semibold active:scale-[0.98] transition-all flex items-center justify-center gap-3 ${
            promoteInstall
              ? "bg-white border border-hairline-strong text-ink"
              : "bg-primary hover:bg-primary-deep text-white shadow-md"
          } ${
            loading ? "opacity-75 cursor-not-allowed" : ""
          }`}
        >
          {loading ? (
            <svg
              className="animate-spin h-5 w-5"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              ></circle>
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              ></path>
            </svg>
          ) : (
            <>
              <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                <path d="M10 19.385l-5.769-5.77a.77.77 0 0 1 0-1.09l5.77-5.769a.77.77 0 1 1 1.09 1.09l-4.469 4.469h10.923a.77.77 0 0 1 0 1.538H6.621l4.469 4.469a.77.77 0 0 1-1.09 1.09z" />
              </svg>
              <span>เข้าสู่ระบบด้วย LINE</span>
            </>
          )}
        </button>

        {/* แสดง Error */}
        {error && (
          <div className="mt-5 p-3 bg-red-50 border border-red-200 rounded-xl w-full">
            <p className="text-sm text-red-600 text-center">{error}</p>
          </div>
        )}

        <p className={`text-xs text-gray-400 text-center ${promoteInstall ? "mt-4" : "mt-8"}`}>
          เข้าสู่ระบบครั้งเดียว ใช้ต่อได้ 30 วันบนเครื่องนี้
        </p>
      </div>
    </div>
  );
}
