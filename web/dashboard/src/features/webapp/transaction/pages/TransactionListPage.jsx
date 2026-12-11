import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { ChevronLeft, ChevronRight, Download, Pencil, Search, Trash2, X } from "lucide-react";
import api from "../../../../common/lib/api";
import { useWebTransaction, WEB_PAGE_SIZE } from "../store/web.transaction.store";

const MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];

const money = (value) =>
  Number(value || 0).toLocaleString("th-TH", { minimumFractionDigits: 2 });

// วันที่แบบ YYYY-MM-DD ตามเวลาเครื่อง (toISOString เป็น UTC → ก่อน 07:00 จะได้เมื่อวาน)
const toLocalDate = (value) => {
  const d = new Date(value);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const formatDate = (value) =>
  new Date(value).toLocaleDateString("th-TH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const EditTransactionModal = ({ tx, categories, onClose, onSaved }) => {
  const { updateTransaction } = useWebTransaction();
  const [form, setForm] = useState({
    item_name: tx.item_name,
    amount: String(tx.amount),
    category_id: tx.category_id ?? "",
    type: tx.transaction_type,
    date: toLocalDate(tx.transaction_date),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const result = await updateTransaction(tx.id, {
      ...form,
      amount: parseFloat(form.amount),
      category_id: form.category_id === "" ? undefined : Number(form.category_id),
    });
    setSaving(false);
    if (result.success) {
      onSaved();
    } else {
      setError(result.error);
    }
  };

  const input =
    "w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary";

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <form
        onSubmit={handleSave}
        className="bg-white h-full w-full max-w-sm p-6 space-y-4 shadow-overlay overflow-y-auto"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">แก้ไขรายการ</h2>
          <button type="button" onClick={onClose} aria-label="ปิด" className="p-1 text-gray-400">
            <X size={20} />
          </button>
        </div>

        <input
          className={input}
          value={form.item_name}
          onChange={(e) => setForm({ ...form, item_name: e.target.value })}
          placeholder="ชื่อรายการ"
          required
        />
        <div className="flex gap-2">
          <input
            className={input}
            inputMode="decimal"
            value={form.amount}
            onChange={(e) => {
              if (/^[0-9]*\.?[0-9]*$/.test(e.target.value)) {
                setForm({ ...form, amount: e.target.value });
              }
            }}
            placeholder="จำนวนเงิน"
            required
          />
          <select
            className={input}
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
          >
            <option value="expense">รายจ่าย</option>
            <option value="income">รายรับ</option>
          </select>
        </div>
        <div className="flex gap-2">
          <select
            className={input}
            value={form.category_id}
            onChange={(e) => setForm({ ...form, category_id: e.target.value })}
          >
            {form.category_id === "" && <option value="">ไม่มีหมวดหมู่</option>}
            {/* หมวดเดิมของรายการอาจเป็นหมวดลูกที่ไม่อยู่ในรายการหมวดหลัก — ต้องแสดงให้ตรงกับที่บันทึกไว้ */}
            {tx.category_id != null && !categories.some((cat) => cat.id === tx.category_id) && (
              <option value={tx.category_id}>
                {tx.category_icon} {tx.category_name}
              </option>
            )}
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.icon} {cat.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            className={input}
            value={form.date}
            max={toLocalDate(new Date())}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
          />
        </div>

        {error && <p className="text-sm text-red-600">⚠️ {error}</p>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 rounded-xl hover:bg-gray-100"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-on-primary bg-primary rounded-xl hover:bg-primary-deep disabled:opacity-50"
          >
            {saving ? "กำลังบันทึก..." : "บันทึก"}
          </button>
        </div>
      </form>
    </div>
  );
};

export default function TransactionListPage() {
  const navigate = useNavigate();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [categoryId, setCategoryId] = useState("");
  const [offset, setOffset] = useState(0);
  const [categories, setCategories] = useState([]);
  const [editing, setEditing] = useState(null);
  const [actionError, setActionError] = useState("");
  // ค่าที่พิมพ์ในฟอร์ม กับค่าที่ค้นจริง (กดค้นหาแล้วค่อยยิง ไม่ยิงทุกตัวอักษร)
  const [draft, setDraft] = useState({ q: "", min: "", max: "", allTime: false });
  const [search, setSearch] = useState(draft);
  const searching = !!(search.q || search.min || search.max);

  const { items, total, totals, loading, error, fetchTransactions, deleteTransaction, exportCsv } =
    useWebTransaction();

  useEffect(() => {
    api
      .get("/api/categories/parent")
      .then((res) => setCategories(res.data || []))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    fetchTransactions({ month, year, categoryId, offset, search });
  }, [month, year, categoryId, offset, search, fetchTransactions]);

  const reload = () => fetchTransactions({ month, year, categoryId, offset, search });

  const submitSearch = (e) => {
    e.preventDefault();
    setSearch({ ...draft, q: draft.q.trim() });
    setOffset(0);
  };

  const clearSearch = () => {
    const empty = { q: "", min: "", max: "", allTime: false };
    setDraft(empty);
    setSearch(empty);
    setOffset(0);
  };

  // เปลี่ยนตัวกรองแล้วกลับไปหน้าแรกเสมอ
  const changeFilter = (setter) => (value) => {
    setter(value);
    setOffset(0);
  };

  const handleDelete = async (tx) => {
    if (!window.confirm(`ลบ "${tx.item_name}" ฿${money(tx.amount)} ใช่ไหม? ยอดงบจะถูกคืนด้วย`)) {
      return;
    }
    setActionError("");
    const result = await deleteTransaction(tx.id);
    if (result.success) {
      if (items.length === 1 && offset > 0) {
        setOffset(Math.max(0, offset - WEB_PAGE_SIZE)); // effect โหลดหน้าก่อนหน้าให้เอง
      } else {
        reload();
      }
    } else {
      setActionError(result.error);
    }
  };

  const handleExport = async () => {
    setActionError("");
    const result = await exportCsv({ month, year, categoryId });
    if (!result.success) setActionError(result.error);
  };

  const netBalance = totals.income - totals.expense;
  const years = [0, 1, 2, 3, 4].map((offsetYear) => now.getFullYear() - offsetYear);
  const select =
    "px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary";

  return (
    <>
      <main className="px-4 sm:px-7 py-7">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-ink tracking-tight">รายการของฉัน</h1>
            <p className="text-sm text-ink-mute mt-1">
              {searching && search.allTime
                ? "ผลค้นหาจากทุกเดือน"
                : `สรุปรายรับ-รายจ่ายประจำเดือน ${MONTHS[month - 1]} ${year + 543}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              className={select}
              value={month}
              onChange={(e) => changeFilter(setMonth)(Number(e.target.value))}
            >
              {MONTHS.map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </select>
            <select
              className={select}
              value={year}
              onChange={(e) => changeFilter(setYear)(Number(e.target.value))}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  พ.ศ. {y + 543}
                </option>
              ))}
            </select>
            <select
              className={select}
              value={categoryId}
              onChange={(e) => changeFilter(setCategoryId)(e.target.value)}
            >
              <option value="">ทุกหมวดหมู่</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.icon} {cat.name}
                </option>
              ))}
            </select>
            <button
              onClick={handleExport}
              className="px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-semibold text-gray-700 hover:bg-gray-50 flex items-center gap-1.5"
            >
              <Download size={16} /> ดาวน์โหลด CSV
            </button>
          </div>
        </div>

        <form
          role="search"
          onSubmit={submitSearch}
          className="bg-white rounded-card p-3 mb-6 flex flex-wrap items-center gap-2"
        >
          <label className="flex-1 min-w-[180px] flex items-center gap-2 px-3 py-2 border border-gray-200 rounded-xl focus-within:ring-2 focus-within:ring-primary">
            <Search size={16} aria-hidden="true" className="text-gray-400" />
            <span className="sr-only">ค้นหาชื่อรายการหรือหมวด</span>
            <input
              type="search"
              value={draft.q}
              maxLength={100}
              onChange={(e) => setDraft({ ...draft, q: e.target.value })}
              placeholder="ค้นหาชื่อรายการ / หมวด"
              className="w-full min-w-0 text-sm bg-transparent focus:outline-none"
            />
          </label>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            aria-label="ยอดตั้งแต่"
            placeholder="ยอดตั้งแต่"
            value={draft.min}
            onChange={(e) => setDraft({ ...draft, min: e.target.value })}
            className={`${select} w-28`}
          />
          <input
            type="number"
            inputMode="decimal"
            min="0"
            aria-label="ยอดไม่เกิน"
            placeholder="ไม่เกิน"
            value={draft.max}
            onChange={(e) => setDraft({ ...draft, max: e.target.value })}
            className={`${select} w-28`}
          />
          <label className="flex items-center gap-1.5 text-sm text-ink-mute min-h-11">
            <input
              type="checkbox"
              checked={draft.allTime}
              onChange={(e) => setDraft({ ...draft, allTime: e.target.checked })}
            />
            ทุกเดือน
          </label>
          <button
            type="submit"
            className="px-4 py-2 bg-ink text-white rounded-xl text-sm font-semibold min-h-11"
          >
            ค้นหา
          </button>
          {searching && (
            <button
              type="button"
              onClick={clearSearch}
              className="px-3 py-2 text-sm text-ink-mute underline min-h-11"
            >
              ล้าง
            </button>
          )}
        </form>

        {/* การ์ดสรุปยอดของเดือน (ทั้งเดือน ไม่ใช่แค่หน้าที่แสดง) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
          <div className="bg-white p-4 rounded-card">
            <span className="text-sm text-ink-mute">รายรับ</span>
            <p className="text-2xl font-bold text-primary-ink mt-1 tracking-tight">
              +฿{money(totals.income)}
            </p>
          </div>
          <div className="bg-white p-4 rounded-card">
            <span className="text-sm text-ink-mute">รายจ่าย</span>
            <p className="text-2xl font-bold text-ink mt-1 tracking-tight">
              -฿{money(totals.expense)}
            </p>
          </div>
          <div className="bg-canvas-night p-4 rounded-card text-white">
            <p className="text-sm text-ink-faint">
              {searching
                ? "คงเหลือสุทธิ (ผลค้นหา)"
                : categoryId
                  ? "คงเหลือสุทธิ (หมวดที่เลือก)"
                  : "คงเหลือสุทธิเดือนนี้"}
            </p>
            <h2
              className={`text-2xl font-bold mt-1 tracking-tight ${netBalance < 0 ? "text-red-400" : "text-primary"}`}
            >
              {netBalance < 0 ? "-" : ""}฿{money(Math.abs(netBalance))}
            </h2>
          </div>
        </div>

        {actionError && (
          <div className="mb-4 p-3 bg-red-50 border border-red-100 rounded-xl text-sm text-red-600">
            ⚠️ {actionError}
          </div>
        )}

        <div className="bg-white rounded-card p-4">
          <div className="flex justify-between items-center mb-2">
            <h3 className="text-base font-bold text-ink tracking-tight">รายการ</h3>
            <span className="text-sm text-ink-mute">ทั้งหมด {total} รายการ</span>
          </div>

          {loading ? (
            <div className="text-center py-16 text-gray-400 text-sm">กำลังโหลด...</div>
          ) : error ? (
            <div className="text-center py-16 text-red-600 text-sm">⚠️ {error}</div>
          ) : items.length === 0 ? (
            <div className="text-center py-16 text-gray-400 text-sm space-y-3">
              <p>{searching ? "ไม่พบรายการที่ค้นหา" : "ยังไม่มีรายการในเดือนนี้"}</p>
              <button
                onClick={() => navigate("/add")}
                className="px-4 py-2 bg-primary text-on-primary rounded-xl text-sm font-semibold"
              >
                + เพิ่มรายการ
              </button>
            </div>
          ) : (
            // ตารางแบบแน่น: จอแคบเลื่อนแนวนอนในกล่อง ไม่ล้นทั้งหน้า
            <div className="overflow-x-auto -mx-4">
              <div className="min-w-[640px] px-4">
                <div className="grid grid-cols-[150px_minmax(0,1fr)_200px_120px_80px] items-center h-10 text-xs font-semibold text-ink-mute border-b border-hairline">
                  <span>วันที่</span>
                  <span>รายการ</span>
                  <span>หมวด</span>
                  <span className="text-right">จำนวน</span>
                  <span />
                </div>
              {items.map((tx) => (
                <div
                  key={tx.id}
                  className="grid grid-cols-[150px_minmax(0,1fr)_200px_120px_80px] items-center min-h-12 text-sm border-b border-gray-100 hover:bg-canvas-soft"
                >
                  <span className="text-ink-mute text-[13px]">{formatDate(tx.transaction_date)}</span>
                  <span className="font-semibold text-ink truncate pr-3">{tx.item_name}</span>
                  <span className="truncate pr-3">
                    {tx.category_icon} {tx.category_name}
                  </span>
                  <span
                    className={`text-right font-semibold ${
                      tx.transaction_type === "income" ? "text-primary-ink" : "text-ink"
                    }`}
                  >
                    {tx.transaction_type === "income" ? "+" : "-"}
                    {money(tx.amount)}
                  </span>

                  <div className="flex justify-end">
                    <button
                      onClick={() => setEditing(tx)}
                      aria-label="แก้ไข"
                      className="p-2 text-ink-mute hover:text-ink rounded-lg hover:bg-gray-100"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      onClick={() => handleDelete(tx)}
                      aria-label="ลบ"
                      className="p-2 text-ink-mute hover:text-red-600 rounded-lg hover:bg-red-50"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
              </div>
            </div>
          )}

          {total > WEB_PAGE_SIZE && (
            <div className="flex items-center justify-between pt-4 mt-4 border-t border-gray-50 text-sm text-gray-500">
              <span>
                แสดง {offset + 1}-{Math.min(offset + WEB_PAGE_SIZE, total)} จาก {total}
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setOffset(Math.max(0, offset - WEB_PAGE_SIZE))}
                  disabled={offset === 0}
                  aria-label="หน้าก่อน"
                  className="p-2 rounded-lg border border-gray-200 disabled:opacity-40"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  onClick={() => setOffset(offset + WEB_PAGE_SIZE)}
                  disabled={offset + WEB_PAGE_SIZE >= total}
                  aria-label="หน้าถัดไป"
                  className="p-2 rounded-lg border border-gray-200 disabled:opacity-40"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {editing && (
        <EditTransactionModal
          tx={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}

      <footer className="border-t border-gray-100 bg-white py-6 mt-12 text-center text-xs text-gray-400">
        จดนิด JodNid &copy; 2026
      </footer>
    </>
  );
}
