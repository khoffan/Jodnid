import { useState } from "react";
import { useNavigate } from "react-router";
import { updatePassword, updateProfile } from "firebase/auth";
import { auth } from "../../../common/firebase/firebase_config"; // ปรับ path ตามไฟล์ firebase config ของคุณ
import useAuthStore from "../../authentication/store/auth.store";
import api, { errorMessage } from "../../../common/lib/api";
import { Lock, LogOut, Pencil, Save } from "lucide-react";
import { Alert, Card, PageHeader } from "../../../common/components/ui";
import { btn, field, labelText } from "../../../common/lib/classes";

export default function ProfilePage() {
  // user คือแถว Administrator จาก backend (name / phone / email)
  const { user, setUser, signOut } = useAuthStore();
  const navigate = useNavigate();

  // State สำหรับโหมดและข้อมูล
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({
    fullName: user?.name || "",
    phone: user?.phone || "",
    newPassword: "",
    confirmPassword: "",
  });

  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState({ type: "", msg: "" });

  const passwordMismatch =
    formData.confirmPassword !== "" && formData.newPassword !== formData.confirmPassword;

  const cancelEdit = () => {
    setIsEditing(false);
    setStatus({ type: "", msg: "" });
    setFormData({
      fullName: user?.name || "",
      phone: user?.phone || "",
      newPassword: "",
      confirmPassword: "",
    });
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setLoading(true);
    setStatus({ type: "", msg: "" });

    try {
      if (formData.newPassword && formData.newPassword !== formData.confirmPassword) {
        throw new Error("รหัสผ่านไม่ตรงกัน");
      }

      // 1. อัปเดตข้อมูลพื้นฐานทั้งใน Firebase และแถว Administrator (เดิมเบอร์โทรไม่ถูกบันทึกที่ไหนเลย)
      await updateProfile(auth.currentUser, {
        displayName: formData.fullName,
      });
      const response = await api.post("/api/administrator/sync", {
        name: formData.fullName,
        phone: formData.phone,
      });
      if (!response.data?.success) throw new Error(response.data?.message || "บันทึกไม่สำเร็จ");
      setUser(response.data.data);

      // 2. อัปเดตรหัสผ่าน (ถ้ามีการกรอก)
      if (formData.newPassword) {
        await updatePassword(auth.currentUser, formData.newPassword);
      }

      setStatus({ type: "success", msg: "อัปเดตข้อมูลสำเร็จแล้ว" });
      setIsEditing(false); // ปิดโหมดแก้ไข
      setFormData((prev) => ({
        ...prev,
        newPassword: "",
        confirmPassword: "",
      }));
    } catch (error) {
      setStatus({ type: "error", msg: errorMessage(error, error.message || "บันทึกไม่สำเร็จ") });
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    signOut();
    navigate("/", { replace: true });
  };

  const displayName = user?.name || user?.email?.split("@")[0] || "admin";

  return (
    <div className="px-4 sm:px-8 py-7 max-w-[760px] space-y-5">
      <PageHeader title="Profile" subtitle="บัญชี admin ของคุณ" />

      {status.msg && (
        <Alert
          tone={status.type === "success" ? "success" : "error"}
          onClose={() => setStatus({ type: "", msg: "" })}
        >
          {status.msg}
        </Alert>
      )}

      <Card className="overflow-hidden">
        <form onSubmit={handleUpdateProfile}>
          <div className="flex flex-wrap gap-4 items-center justify-between px-5 py-5 border-b border-line-soft">
            <div className="flex gap-3.5 items-center min-w-0">
              <div className="w-14 h-14 rounded-full bg-brand-soft text-brand font-bold text-[22px] flex items-center justify-center shrink-0">
                {displayName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 space-y-1">
                <h2 className="text-lg font-semibold truncate">{displayName}</h2>
                {user?.role && (
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-green-50 text-green-800">
                    ROLE · {user.role}
                  </span>
                )}
              </div>
            </div>
            {!isEditing && (
              <button type="button" onClick={() => setIsEditing(true)} className={btn.secondary}>
                <Pencil size={15} /> Edit profile
              </button>
            )}
          </div>

          <div className="px-5 py-5 grid gap-4 grid-cols-1 md:grid-cols-2">
            <label className="space-y-1.5 md:col-span-2">
              <span className={labelText}>Email</span>
              <input type="email" value={user?.email ?? ""} disabled className={field} />
              <span className="block text-xs text-muted">เปลี่ยนอีเมลได้ที่ Firebase console เท่านั้น</span>
            </label>
            <label className="space-y-1.5">
              <span className={labelText}>Full name</span>
              <input
                disabled={!isEditing}
                type="text"
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                className={field}
                placeholder="กรุณากรอกชื่อ-นามสกุล"
              />
            </label>
            <label className="space-y-1.5">
              <span className={labelText}>Phone</span>
              <input
                disabled={!isEditing}
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className={field}
                placeholder="08X-XXX-XXXX"
              />
            </label>
          </div>

          {/* ส่วนเปลี่ยนรหัสผ่าน (จะแสดงเมื่ออยู่ในโหมดแก้ไขเท่านั้น) */}
          {isEditing && (
            <div className="px-5 pb-5 space-y-4">
              <div className="pt-5 border-t border-line-soft space-y-0.5">
                <p className="font-semibold flex items-center gap-2">
                  <Lock size={16} /> Change password
                </p>
                <p className="text-[13px] text-muted">เว้นว่างไว้ถ้าไม่ต้องการเปลี่ยน</p>
              </div>
              <div className="grid gap-4 grid-cols-1 md:grid-cols-2">
                <label className="space-y-1.5">
                  <span className={labelText}>New password</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={formData.newPassword}
                    onChange={(e) => setFormData({ ...formData, newPassword: e.target.value })}
                    className={field}
                  />
                </label>
                <label className="space-y-1.5">
                  <span className={labelText}>Confirm password</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    aria-invalid={passwordMismatch}
                    value={formData.confirmPassword}
                    onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                    className={`${field} ${passwordMismatch ? "border-red-600" : ""}`}
                  />
                  {passwordMismatch && (
                    <span className="block text-xs text-red-700">รหัสผ่านไม่ตรงกัน</span>
                  )}
                </label>
              </div>
              <div className="flex flex-wrap gap-2.5 justify-end">
                <button type="button" onClick={cancelEdit} className={btn.secondary}>
                  Cancel
                </button>
                <button disabled={loading || passwordMismatch} type="submit" className={btn.primary}>
                  <Save size={16} /> {loading ? "กำลังบันทึก..." : "Save changes"}
                </button>
              </div>
            </div>
          )}
        </form>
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
