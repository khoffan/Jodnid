import { useState } from "react";
import { useNavigate } from "react-router";
import {
  ChevronRight,
  ExternalLink,
  LogOut,
  Repeat,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  TrendingUp,
  UserRound,
} from "lucide-react";
import { useWebAuthStore } from "../../auth/store/web_auth.store";
import { usePushStore } from "../../push/store/push.store";
import { clearOfflineQueue, useWebTransaction } from "../../transaction/store/web.transaction.store";
import { clearSharedImage, getPushSubscription } from "../../../../common/lib/pwa";
import { DeleteAccountDialog } from "../components/DeleteAccountDialog";
import { PushToggle } from "../../push/components/PushToggle";
import { useInstallStore } from "../../install/store/install.store";
import { InstallGuideDialog } from "../../install/components/InstallGuideDialog";

const PRIVACY_URL = "https://jodnid-home.vercel.app/privacy";

// หน้าที่ใช้ไม่บ่อย — มือถือเข้าจากแท็บ "เพิ่มเติม" (จอคอมอยู่ในเมนูข้างแล้ว)
const MORE_LINKS = [
  { path: "/trends", label: "เทียบรายเดือน", icon: TrendingUp },
  { path: "/recurring", label: "รายการประจำ", icon: Repeat },
  { path: "/setup", label: "ตั้งงบประมาณ", icon: SlidersHorizontal },
];

// หน้าบัญชี / "เพิ่มเติม": โปรไฟล์จาก LINE, เมนูรอง (มือถือ), แจ้งเตือน, ออกจากระบบ, ลบบัญชี
export const AccountPage = ({ onLogout }) => {
  const { user, deleteAccount } = useWebAuthStore();
  const navigate = useNavigate();
  const [dialogOpen, setDialogOpen] = useState(false);
  const { platform, installed, promptInstall } = useInstallStore();
  const [guideOpen, setGuideOpen] = useState(false);
  const install = async () => {
    if (!(await promptInstall())) setGuideOpen(true);
  };

  const handleDelete = async () => {
    const result = await deleteAccount();
    if (!result.success) return result;

    // server ลบ push subscription แล้ว — เหลือยกเลิกฝั่งเบราว์เซอร์ (ไม่เรียก API: session หมดแล้ว จะได้ 401)
    const sub = await getPushSubscription().catch(() => null);
    await sub?.unsubscribe().catch(() => {});
    usePushStore.setState({ status: "off" });
    // ล้างสิ่งที่ค้างในเครื่อง ไม่ให้คนที่ใช้เครื่องต่อเห็น
    useWebTransaction.getState().reset();
    clearOfflineQueue();
    await clearSharedImage();
    navigate("/login", { replace: true });
    return result;
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 md:py-10 flex flex-col gap-6">
      <h1 className="text-2xl font-bold text-ink">บัญชีของฉัน</h1>

      <section className="bg-white border border-hairline rounded-card p-5 flex items-center gap-4">
        {user?.picture ? (
          <img src={user.picture} alt="" className="w-14 h-14 rounded-full object-cover" />
        ) : (
          <span className="w-14 h-14 rounded-full bg-primary-soft text-primary-ink flex items-center justify-center">
            <UserRound size={26} aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <p className="font-semibold text-ink truncate">{user?.name || "ผู้ใช้ JodNid"}</p>
          <p className="text-sm text-ink-mute">เข้าสู่ระบบด้วยบัญชี LINE</p>
        </div>
      </section>

      <section aria-label="เมนูเพิ่มเติม" className="md:hidden bg-white border border-hairline rounded-card overflow-hidden">
        <ul className="divide-y divide-hairline">
          {MORE_LINKS.map(({ path, label, icon }) => {
            const Icon = icon;
            return (
              <li key={path}>
                <button
                  type="button"
                  onClick={() => navigate(path)}
                  className="w-full flex items-center gap-3 min-h-12 px-4 text-sm text-ink-secondary hover:bg-canvas-soft"
                >
                  <Icon size={18} className="text-ink-mute" aria-hidden="true" />
                  <span className="flex-1 text-left">{label}</span>
                  <ChevronRight size={16} className="text-ink-faint" aria-hidden="true" />
                </button>
              </li>
            );
          })}
          {/* ปิดแบนเนอร์ในหน้า "จด" ไปแล้วก็ยังติดตั้งจากตรงนี้ได้ */}
          {platform && !installed && (
            <li>
              <button
                type="button"
                onClick={install}
                className="w-full flex items-center gap-3 min-h-12 px-4 text-sm text-ink-secondary hover:bg-canvas-soft"
              >
                <Smartphone size={18} className="text-ink-mute" aria-hidden="true" />
                <span className="flex-1 text-left">ติดตั้งแอปบนหน้าจอโฮม</span>
                <ChevronRight size={16} className="text-ink-faint" aria-hidden="true" />
              </button>
            </li>
          )}
          <li className="px-1">
            <PushToggle tone="light" />
          </li>
          <li>
            <button
              type="button"
              onClick={onLogout}
              className="w-full flex items-center gap-3 min-h-12 px-4 text-sm text-ink-secondary hover:bg-canvas-soft"
            >
              <LogOut size={18} className="text-ink-mute" aria-hidden="true" />
              ออกจากระบบ
            </button>
          </li>
        </ul>
      </section>

      <a
        href={PRIVACY_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 min-h-11 text-sm font-semibold text-primary-ink hover:underline self-start"
      >
        นโยบายความเป็นส่วนตัว
        <ExternalLink size={14} aria-hidden="true" />
      </a>

      <section className="bg-white border border-red-200 rounded-card p-5" aria-labelledby="delete-account-title">
        <h2 id="delete-account-title" className="font-semibold text-red-700 mb-1">
          ลบบัญชีผู้ใช้งาน
        </h2>
        <p className="text-sm text-ink-secondary mb-1">
          ลบบัญชีและข้อมูลทั้งหมดของคุณออกจาก JodNid ถาวร รวมถึงรายการ งบประมาณ และรูปใบเสร็จ กู้คืนไม่ได้
        </p>
        <p className="text-sm text-ink-mute mb-4">
          ต้องการเก็บประวัติไว้? ดาวน์โหลดเป็นไฟล์ CSV ได้ที่หน้า “รายการของฉัน” ก่อนลบ
        </p>
        <button
          type="button"
          onClick={() => setDialogOpen(true)}
          className="inline-flex items-center gap-2 min-h-11 px-4 rounded-control bg-red-600 text-white text-sm font-semibold hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
        >
          <Trash2 size={16} aria-hidden="true" />
          ลบบัญชีผู้ใช้งาน
        </button>
      </section>

      <InstallGuideDialog open={guideOpen} onClose={() => setGuideOpen(false)} />
      <DeleteAccountDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
