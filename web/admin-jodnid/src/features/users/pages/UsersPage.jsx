import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { RefreshCw, Search } from "lucide-react";
import useUsersStore, { PAGE_SIZE } from "../store/users.store";
import { Alert, Card, EmptyRow, PageHeader, Pager } from "../../../common/components/ui";
import { btn } from "../../../common/lib/classes";
import { num, shortDay, shortId, shortTime, thDate } from "../../../common/lib/format";

const SEGMENTS = [
  { value: "", label: "ทั้งหมด", count: "all" },
  { value: "not_onboarded", label: "ยังไม่ตั้งค่า", count: "not_onboarded" },
  { value: "no_push", label: "ไม่เปิดแจ้งเตือน", count: "no_push" },
  { value: "inactive", label: "ไม่ใช้งาน 14 วัน", count: "inactive" },
];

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

const OnboardChip = ({ done }) => (
  <span
    className={`px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap ${
      done ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"
    }`}
  >
    {done ? "ตั้งค่าแล้ว" : "ยังไม่ตั้งค่า"}
  </span>
);

// แผงรายละเอียดของผู้ใช้ที่เลือก — ยืนยันผลในแผงแทน alert()
const UserDetail = ({ user, onSyncBudgets, fetchActivity }) => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [activity, setActivity] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchActivity(user.line_user_id).then((items) => alive && setActivity(items));
    return () => {
      alive = false;
    };
  }, [user.line_user_id, fetchActivity]);

  const sync = async () => {
    setBusy(true);
    setResult(null);
    const res = await onSyncBudgets(user.line_user_id);
    setResult(
      res.success
        ? { tone: "success", text: `ซ่อมยอดงบเดือนนี้แล้ว (แก้ ${res.updated} หมวด)` }
        : { tone: "error", text: `ซ่อมยอดงบไม่สำเร็จ: ${res.error}` },
    );
    setBusy(false);
  };

  return (
    <Card aria-labelledby="h-user" className="p-5 flex flex-col gap-[18px] sticky top-0">
      <div className="flex gap-3 items-center">
        <Avatar user={user} size="w-12 h-12" active />
        <div className="min-w-0">
          <h2 id="h-user" className="text-[17px] font-semibold truncate">
            {nameOf(user)}
          </h2>
          <p className="font-mono text-xs text-muted truncate" title={user.line_user_id}>
            {user.line_user_id}
          </p>
          <p className="text-xs text-muted">
            สมัคร {thDate(user.created_at, true)} · {user.is_onboarded ? "ตั้งค่าแล้ว" : "ยังไม่ตั้งค่า"}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-2.5">
        <div className="bg-surface-soft rounded-[10px] px-3 py-2.5">
          <dt className="text-xs text-muted">รายการเดือนนี้</dt>
          <dd className="text-lg font-semibold tabular-nums">{num(user.tx_this_month)}</dd>
        </div>
        <div className="bg-surface-soft rounded-[10px] px-3 py-2.5">
          <dt className="text-xs text-muted">แจ้งเตือน</dt>
          <dd className="text-lg font-semibold">{user.push_devices ? `${user.push_devices} เครื่อง` : "ปิด"}</dd>
        </div>
        <div className="bg-surface-soft rounded-[10px] px-3 py-2.5">
          <dt className="text-xs text-muted">จดล่าสุด</dt>
          <dd className="text-lg font-semibold truncate">{shortDay(user.last_active)}</dd>
        </div>
      </dl>

      {result && (
        <Alert tone={result.tone} onClose={() => setResult(null)}>
          {result.text}
        </Alert>
      )}

      <div className="flex flex-col gap-2.5 pt-4 border-t border-line-soft">
        <p className="font-semibold">ซ่อมยอดงบเดือนนี้</p>
        <p className="text-[13px] text-muted leading-relaxed">
          คำนวณ current_spent ใหม่จากรายการจริง ใช้เมื่อผู้ใช้แจ้งว่ายอดงบไม่ตรง
        </p>
        <button type="button" disabled={busy} onClick={sync} className={`${btn.primary} h-10`}>
          <RefreshCw size={16} className={busy ? "animate-spin" : ""} />
          Sync budgets
        </button>
      </div>

      <div className="flex flex-col gap-2 pt-4 border-t border-line-soft">
        <p className="font-semibold">กิจกรรมล่าสุด</p>
        {activity === null && <p className="text-[13px] text-muted">กำลังโหลด...</p>}
        {activity?.length === 0 && <p className="text-[13px] text-muted">ยังไม่มี log ของผู้ใช้นี้</p>}
        {activity?.length > 0 && (
          <ul className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-2.5 gap-y-1.5 text-[13px]">
            {activity.map((log) => (
              <li key={log.id} className="contents">
                <span className="font-mono text-xs text-muted whitespace-nowrap">{shortTime(log.timestamp)}</span>
                <span className={`truncate ${log.level === "ERROR" ? "text-red-800" : ""}`} title={log.message}>
                  {log.message}
                </span>
              </li>
            ))}
          </ul>
        )}
        <Link
          to={`/logs?user=${encodeURIComponent(user.line_user_id)}`}
          className="text-[13px] font-medium text-brand hover:text-brand-hover"
        >
          ดู log ทั้งหมดในหน้า Logs →
        </Link>
      </div>
    </Card>
  );
};

export const UsersPage = () => {
  const {
    users,
    total,
    offset,
    counts,
    segment,
    isLoading,
    error,
    setSearch,
    openWithSearch,
    setSegment,
    syncBudgets,
    fetchActivity,
    nextPage,
    prevPage,
  } = useUsersStore();
  const [params] = useSearchParams();
  const urlSearch = params.get("search") ?? "";
  const [searchDraft, setSearchDraft] = useState(urlSearch);
  const [selectedId, setSelectedId] = useState(null);

  // ค้นหาจากแถบบน (?search=) — ช่องค้นหาในหน้าตามค่าใหม่ทันที (ปรับ state ระหว่าง render ไม่ต้องรอ effect)
  const [lastUrlSearch, setLastUrlSearch] = useState(urlSearch);
  if (lastUrlSearch !== urlSearch) {
    setLastUrlSearch(urlSearch);
    setSearchDraft(urlSearch);
  }
  useEffect(() => {
    openWithSearch(urlSearch);
  }, [urlSearch, openWithSearch]);

  const selected = users.find((user) => user.line_user_id === selectedId) ?? null;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE_SIZE, total);

  return (
    <div className="page">
      <PageHeader title="Users" subtitle={`ผู้ใช้ทั้งหมด ${num(counts?.all ?? total)} คน · เลือกแถวเพื่อดูรายละเอียดและซ่อมยอดงบ`}>
        <form
          className="w-[360px]"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchDraft.trim());
          }}
        >
          <label className="flex items-center gap-2 h-10 px-3 border border-field bg-white rounded-[10px] text-muted focus-within:border-brand">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="ชื่อ, LINE user id หรืออีเมล…"
              aria-label="ค้นหาผู้ใช้"
              className="flex-1 min-w-0 bg-transparent outline-none text-ink"
            />
          </label>
        </form>
      </PageHeader>

      <div role="group" aria-label="ตัวกรอง" className="flex gap-2 -mt-1">
        {SEGMENTS.map((item) => {
          const on = segment === item.value;
          return (
            <button
              key={item.value || "all"}
              type="button"
              aria-pressed={on}
              onClick={() => setSegment(item.value)}
              className={`h-[34px] px-3.5 rounded-full border text-[13px] transition-colors ${
                on ? "bg-ink border-ink text-white font-semibold" : "bg-white border-field text-ink-soft hover:bg-surface-soft"
              }`}
            >
              {item.label}
              {counts && ` · ${num(counts[item.count])}`}
            </button>
          );
        })}
      </div>

      {error && <Alert title="ดึงรายชื่อผู้ใช้ไม่สำเร็จ">{error}</Alert>}

      <div className={`grid gap-4 items-start ${selected ? "grid-cols-[minmax(0,1fr)_380px]" : "grid-cols-1"}`}>
        <Card aria-label="รายชื่อผู้ใช้" className="overflow-hidden">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col" style={{ width: "30%" }}>ผู้ใช้</th>
                <th scope="col" style={{ width: "14%" }}>สถานะ</th>
                <th scope="col" style={{ width: "11%", textAlign: "right" }}>แจ้งเตือน</th>
                <th scope="col" style={{ width: "13%", textAlign: "right", whiteSpace: "nowrap" }}>รายการ/เดือน</th>
                <th scope="col" style={{ width: "15%" }}>จดล่าสุด</th>
                <th scope="col" style={{ width: "17%" }}>สมัครเมื่อ</th>
              </tr>
            </thead>
            <tbody>
              {!isLoading &&
                users.map((user) => {
                  const active = user.line_user_id === selectedId;
                  return (
                    <tr
                      key={user.line_user_id}
                      onClick={() => setSelectedId(active ? null : user.line_user_id)}
                      className={`cursor-pointer ${active ? "[&>*]:bg-brand-soft" : "hover:[&>*]:bg-surface-soft"}`}
                    >
                      <th scope="row" className="text-left font-normal">
                        <div className="flex items-center gap-2.5">
                          <Avatar user={user} active={active} />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedId(active ? null : user.line_user_id);
                              }}
                              aria-expanded={active}
                              className="font-medium text-left hover:underline"
                            >
                              {nameOf(user)}
                            </button>
                            <p className="font-mono text-[11px] text-muted">{shortId(user.line_user_id)}</p>
                          </div>
                        </div>
                      </th>
                      <td>
                        <OnboardChip done={user.is_onboarded} />
                      </td>
                      <td className="text-right tabular-nums">{user.push_devices || "—"}</td>
                      <td className="text-right tabular-nums">{num(user.tx_this_month)}</td>
                      <td className="text-muted whitespace-nowrap">{shortDay(user.last_active)}</td>
                      <td className="text-muted whitespace-nowrap">{thDate(user.created_at, true)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
          {isLoading && <EmptyRow>กำลังโหลด...</EmptyRow>}
          {!isLoading && users.length === 0 && <EmptyRow>ไม่พบผู้ใช้ตามเงื่อนไขที่ค้นหา</EmptyRow>}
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
        {selected && <UserDetail user={selected} onSyncBudgets={syncBudgets} fetchActivity={fetchActivity} />}
      </div>
    </div>
  );
};
