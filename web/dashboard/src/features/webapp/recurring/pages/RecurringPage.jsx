import { useEffect, useState } from "react";
import { useRefreshOnResume } from "../../../../common/lib/useRefreshOnResume";
import { Trash2 } from "lucide-react";
import api from "../../../../common/lib/api";
import { useRecurringStore } from "../store/recurring.store";

const money = (n) => Number(n).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const field =
  "w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm min-h-11 focus:outline-none focus:ring-2 focus:ring-primary";
const EMPTY = { item_name: "", amount: "", category: "", type: "expense", day_of_month: 1 };

// รายการประจำ: ค่าเช่า ค่ามือถือ ฯลฯ — cron จดให้ทุกเดือนในวันที่ตั้งไว้
export const RecurringPage = () => {
  const { items, loading, error, fetchItems, addItem, removeItem } = useRecurringStore();
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const today = new Date().getDate();

  useEffect(() => {
    fetchItems();
    api
      .get("/api/categories/parent")
      .then((res) => setCategories(res.data || []))
      .catch(() => setCategories([]));
  }, [fetchItems]);
  useRefreshOnResume(() => fetchItems({ silent: true }));

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    const result = await addItem({
      ...form,
      amount: Number(form.amount),
      day_of_month: Number(form.day_of_month),
      category: form.type === "income" ? "อื่นๆ" : form.category || "อื่นๆ",
    });
    setSaving(false);
    if (result.success) {
      const day = Number(form.day_of_month);
      setMessage(
        `✅ บันทึกแล้ว จะเริ่มจดวันที่ ${day} ${day < today ? "ของเดือนหน้า" : "ของเดือนนี้"}`,
      );
      setForm(EMPTY);
    } else {
      setMessage(`⚠️ ${result.error}`);
    }
  };

  const remove = async (item) => {
    if (!window.confirm(`เลิกจด "${item.item_name}" อัตโนมัติใช่ไหม? รายการที่จดไปแล้วยังอยู่`)) return;
    const result = await removeItem(item.id);
    if (!result.success) setMessage(`⚠️ ${result.error}`);
  };

  return (
    <main className="px-4 sm:px-7 py-7 max-w-2xl">
      <h1 className="text-2xl font-bold text-ink tracking-tight">รายการประจำ</h1>
      <p className="text-sm text-ink-mute mt-1 mb-6">
        ค่าเช่า ค่ามือถือ ค่าเน็ต ฯลฯ ระบบจดให้อัตโนมัติทุกเดือนในวันที่ตั้งไว้ และตัดงบให้ด้วย
      </p>

      <form onSubmit={submit} className="bg-white rounded-card p-4 grid gap-3 sm:grid-cols-2 mb-6">
        <label className="text-sm text-ink-mute sm:col-span-2">
          ชื่อรายการ
          <input
            required
            maxLength={100}
            value={form.item_name}
            onChange={set("item_name")}
            placeholder="เช่น ค่าเช่าห้อง"
            className={`${field} mt-1`}
          />
        </label>
        <label className="text-sm text-ink-mute">
          จำนวนเงิน (บาท)
          <input
            required
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={form.amount}
            onChange={set("amount")}
            className={`${field} mt-1`}
          />
        </label>
        <label className="text-sm text-ink-mute">
          ทุกวันที่
          <select value={form.day_of_month} onChange={set("day_of_month")} className={`${field} mt-1`}>
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-ink-mute">
          ประเภท
          <select value={form.type} onChange={set("type")} className={`${field} mt-1`}>
            <option value="expense">รายจ่าย</option>
            <option value="income">รายรับ</option>
          </select>
        </label>
        {form.type === "expense" && (
          <label className="text-sm text-ink-mute">
            หมวดหมู่
            <select required value={form.category} onChange={set("category")} className={`${field} mt-1`}>
              <option value="">เลือกหมวด</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.icon} {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="submit"
          disabled={saving}
          className="sm:col-span-2 min-h-11 bg-primary-ink text-white rounded-xl font-semibold disabled:opacity-60"
        >
          {saving ? "กำลังบันทึก..." : "เพิ่มรายการประจำ"}
        </button>
        {message && (
          <p role="status" className="sm:col-span-2 text-sm">
            {message}
          </p>
        )}
      </form>

      <section className="bg-white rounded-card p-4">
        <h2 className="text-base font-bold text-ink mb-2">ที่ตั้งไว้</h2>
        {loading ? (
          <p className="text-sm text-gray-400 py-6 text-center">กำลังโหลด...</p>
        ) : error ? (
          <p className="text-sm text-red-600 py-6 text-center">⚠️ {error}</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">ยังไม่มีรายการประจำ</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <span className="w-12 shrink-0 text-center text-xs text-ink-mute">
                  ทุกวันที่
                  <b className="block text-lg text-ink">{item.day_of_month}</b>
                </span>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-ink truncate">{item.item_name}</p>
                  <p className="text-xs text-ink-mute">{item.category}</p>
                </div>
                <span
                  className={`font-bold ${item.transaction_type === "income" ? "text-primary-ink" : "text-ink"}`}
                >
                  {item.transaction_type === "income" ? "+" : "-"}฿{money(item.amount)}
                </span>
                <button
                  type="button"
                  onClick={() => remove(item)}
                  aria-label={`ลบ ${item.item_name}`}
                  className="p-2 min-h-11 min-w-11 flex items-center justify-center text-gray-400 hover:text-red-600"
                >
                  <Trash2 size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
};
