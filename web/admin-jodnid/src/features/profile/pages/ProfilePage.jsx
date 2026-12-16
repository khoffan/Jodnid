import { useNavigate } from "react-router";
import useAuthStore from "../../authentication/store/auth.store";
import { Lock, LogOut } from "lucide-react";
import { Card, PageHeader } from "../../../common/components/ui";
import { btn } from "../../../common/lib/classes";

export default function ProfilePage() {
  // user คือแถว Administrator จาก backend — ชื่อ/รูปอัปเดตจาก LINE ทุกครั้งที่ login (แก้เองที่นี่ไม่ได้)
  const { user, signOut } = useAuthStore();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  const displayName = user?.name || user?.email?.split("@")[0] || "admin";

  return (
    <div className="px-4 sm:px-8 py-7 max-w-[760px] space-y-5">
      <PageHeader title="Profile" subtitle="บัญชี admin ของคุณ (ข้อมูลจาก LINE)" />

      <Card className="px-5 py-5 flex gap-3.5 items-center">
        {user?.profile ? (
          <img src={user.profile} alt="" className="w-14 h-14 rounded-full object-cover shrink-0" />
        ) : (
          <div className="w-14 h-14 rounded-full bg-brand-soft text-brand font-bold text-[22px] flex items-center justify-center shrink-0">
            {displayName.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 space-y-1">
          <h2 className="text-lg font-semibold truncate">{displayName}</h2>
          {user?.email && <p className="text-sm text-muted truncate">{user.email}</p>}
          {user?.role && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-green-50 text-green-800">
              ROLE · {user.role}
            </span>
          )}
        </div>
      </Card>

      <Card className="px-5 py-5 space-y-3.5">
        <h2 className="text-base font-semibold">Access</h2>
        <p className="flex gap-3 items-start text-ink-soft leading-relaxed">
          <Lock size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            สิทธิ์ admin ตรวจกับตาราง Administrator ทุกครั้งที่เข้าสู่ระบบ — การเพิ่ม admin ทำได้ผ่าน{" "}
            <code className="font-mono text-[13px] bg-canvas px-1.5 py-0.5 rounded">
              scripts/seed_admin.py
            </code>{" "}
            เท่านั้น
          </span>
        </p>
        <div className="flex flex-wrap justify-between items-center gap-3 pt-3.5 border-t border-line-soft">
          <span className="text-ink-soft">ออกจากระบบบนเครื่องนี้</span>
          <button type="button" onClick={handleLogout} className={btn.danger}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </Card>
    </div>
  );
}
