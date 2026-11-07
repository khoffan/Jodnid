import { useEffect, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import useUsersStore, { PAGE_SIZE } from "../store/users.store";
import { Alert, Card, EmptyRow, PageHeader, Pager, Toggle } from "../../../common/components/ui";
import { btn } from "../../../common/lib/classes";

const formatDate = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("th-TH");
};

const nameOf = (user) => user.display_name ?? "ไม่ระบุชื่อ";

const Avatar = ({ user, size = "w-8 h-8", active = false }) =>
  user.picture_url ? (
    <img src={user.picture_url} alt="" className={`${size} rounded-full object-cover shrink-0`} />
  ) : (
    <div
      className={`${size} rounded-full shrink-0 flex items-center justify-center font-semibold text-[13px] ${
        active ? "bg-brand text-white" : "bg-line-soft text-ink-soft"
      }`}
    >
      {nameOf(user).charAt(0)}
    </div>
  );

// แผงรายละเอียดของผู้ใช้ที่เลือก — ยืนยันในแผงแทน confirm() และแจ้งผลในแผงแทน alert()
const UserDetail = ({ user, onToggleBypass, onSyncBudgets }) => {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const run = async (action) => {
    setBusy(true);
    setResult(null);
    setResult(await action());
    setBusy(false);
  };

  const next = !user.use_bypass_mode;

  return (
    <Card aria-label="User detail" className="p-5 space-y-5">
      <div className="flex gap-3 items-center">
        <Avatar user={user} size="w-12 h-12" active />
        <div className="min-w-0">
          <p className="font-semibold text-base truncate">{nameOf(user)}</p>
          <p className="font-mono text-xs text-muted truncate" title={user.line_user_id}>
            {user.line_user_id}
          </p>
          <p className="text-xs text-muted">สมัครเมื่อ {formatDate(user.created_at)}</p>
        </div>
      </div>

      {result && (
        <Alert tone={result.tone} onClose={() => setResult(null)}>
          {result.text}
        </Alert>
      )}

      <div className="space-y-2.5 pt-4 border-t border-line-soft">
        <div className="flex justify-between items-center gap-3">
          <div className="space-y-0.5">
            <p className="font-semibold">⚡ โหมดบันทึกด่วน</p>
            <p className="text-[13px] text-muted">
              บันทึกทันทีโดยไม่ต้องกดยืนยัน (ยอดไม่ลงตัวยังถามอยู่)
            </p>
          </div>
          <Toggle
            checked={user.use_bypass_mode}
            label="Bypass mode"
            disabled={busy}
            onChange={() => setConfirming(true)}
          />
        </div>
        {confirming && (
          <div className="bg-surface-soft border border-field rounded-[10px] p-3 space-y-2.5">
            <p>
              {next ? "เปิด" : "ปิด"}โหมดบันทึกด่วนให้ "{nameOf(user)}"?
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="h-10 px-3.5 rounded-lg border border-field bg-white hover:bg-surface-soft"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirming(false);
                  run(async () => {
                    const res = await onToggleBypass(user, next);
                    return res.success
                      ? { tone: "success", text: `${next ? "เปิด" : "ปิด"}โหมดบันทึกด่วนแล้ว` }
                      : { tone: "error", text: "ไม่สามารถอัปเดตได้: " + res.error };
                  });
                }}
                className="h-10 px-3.5 rounded-lg bg-brand text-white font-semibold hover:bg-brand-hover disabled:opacity-50"
              >
                ยืนยัน
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2.5 pt-4 border-t border-line-soft">
        <div className="space-y-0.5">
          <p className="font-semibold">ซ่อมยอดงบเดือนนี้</p>
          <p className="text-[13px] text-muted">
            คำนวณ current_spent ใหม่จากรายการจริง — ใช้เมื่อผู้ใช้แจ้งว่ายอดงบไม่ตรง
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const res = await onSyncBudgets(user);
              return res.success
                ? { tone: "success", text: `ซ่อมยอดงบเดือนนี้แล้ว (แก้ ${res.updated} หมวด)` }
                : { tone: "error", text: "ซ่อมยอดงบไม่สำเร็จ: " + res.error };
            })
          }
          className={`${btn.secondary} w-full`}
        >
          <RefreshCw size={16} className={busy ? "animate-spin" : ""} />
          Sync budgets
        </button>
      </div>
    </Card>
  );
};

export const UsersPage = () => {
  const {
    users,
    total,
    offset,
    isLoading,
    error,
    fetchUsers,
    setSearch,
    toggleBypassMode,
    syncBudgets,
    nextPage,
    prevPage,
  } = useUsersStore();
  const [searchDraft, setSearchDraft] = useState("");
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    fetchUsers(0);
  }, [fetchUsers]);

  // หาจาก list ทุกครั้ง ค่าจะได้อัปเดตตามหลัง toggle ที่ดึงหน้าใหม่
  const selected = users.find((user) => user.line_user_id === selectedId) ?? null;

  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE_SIZE, total);

  return (
    <div className="px-4 sm:px-8 py-7 max-w-[1120px] space-y-5">
      <PageHeader
        title="Users"
        subtitle={`ผู้ใช้ทั้งหมด ${total.toLocaleString()} คน · เลือกแถวเพื่อปรับโหมดบันทึกด่วนหรือซ่อมยอดงบ`}
      >
        <form
          className="w-full sm:w-[340px]"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchDraft);
          }}
        >
          <label className="flex items-center gap-2 h-11 px-3 border border-field bg-white rounded-[10px] text-muted focus-within:border-brand">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Search users</span>
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="ชื่อ, LINE user id หรืออีเมล..."
              className="flex-1 min-w-0 bg-transparent outline-none text-ink"
            />
          </label>
        </form>
      </PageHeader>

      {error && <Alert title="ดึงรายชื่อผู้ใช้ไม่สำเร็จ">{error}</Alert>}

      <div className="flex flex-wrap gap-4 items-start">
        <Card aria-label="User list" className="flex-[999_1_520px] min-w-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left border-collapse">
              <thead>
                <tr className="bg-surface-soft text-muted text-xs">
                  <th className="px-4 py-2.5 font-medium">ผู้ใช้</th>
                  <th className="px-3 py-2.5 font-medium">สถานะ</th>
                  <th className="px-3 py-2.5 font-medium">สมัครเมื่อ</th>
                  <th className="px-4 py-2.5 font-medium">บันทึกด่วน</th>
                </tr>
              </thead>
              <tbody>
                {!isLoading &&
                  users.map((user) => {
                    const active = user.line_user_id === selectedId;
                    return (
                      <tr
                        key={user.line_user_id}
                        onClick={() => setSelectedId(user.line_user_id)}
                        className={`border-t border-line-soft cursor-pointer ${
                          active ? "bg-brand-soft" : "hover:bg-surface-soft/60"
                        }`}
                      >
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <Avatar user={user} active={active} />
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedId(user.line_user_id);
                                }}
                                className="font-medium text-left hover:underline"
                              >
                                {nameOf(user)}
                              </button>
                              <p className="font-mono text-[11px] text-muted truncate max-w-64">
                                {user.line_user_id}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-xs font-semibold ${
                              user.is_onboarded
                                ? "bg-green-50 text-green-800"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {user.is_onboarded ? "ตั้งค่าแล้ว" : "ยังไม่ตั้งค่า"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-muted whitespace-nowrap">
                          {formatDate(user.created_at)}
                        </td>
                        <td className="px-4 py-2.5 text-ink-soft">
                          {user.use_bypass_mode ? "เปิด" : "—"}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
            {isLoading && <EmptyRow>กำลังโหลด...</EmptyRow>}
            {!isLoading && users.length === 0 && <EmptyRow>ไม่พบผู้ใช้ตามเงื่อนไขที่ค้นหา</EmptyRow>}
          </div>
          <Pager
            from={from}
            to={to}
            total={total}
            unit="คน"
            onPrev={prevPage}
            onNext={nextPage}
            canPrev={offset > 0}
            canNext={offset + PAGE_SIZE < total}
          />
        </Card>

        <div className="flex-[1_1_320px] min-w-0">
          {selected ? (
            <UserDetail
              key={selected.line_user_id}
              user={selected}
              onToggleBypass={(user, enabled) => toggleBypassMode(user.line_user_id, enabled)}
              onSyncBudgets={(user) => syncBudgets(user.line_user_id)}
            />
          ) : (
            <Card className="p-5 text-muted">เลือกผู้ใช้จากตารางเพื่อดูรายละเอียด</Card>
          )}
        </div>
      </div>
    </div>
  );
};
