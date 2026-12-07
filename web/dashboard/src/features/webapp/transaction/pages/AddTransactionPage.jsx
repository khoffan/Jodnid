import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Loader2, Plus, X } from "lucide-react";
import api from "../../../../common/lib/api";
import { useWebTransaction } from "../store/web.transaction.store";

// วันที่แบบ YYYY-MM-DD ตามเวลาเครื่อง (toISOString เป็น UTC → ก่อน 07:00 จะได้วันที่ของเมื่อวาน)
const localDate = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const todayLocal = () => localDate(0);

const money = (value) => value.toLocaleString("th-TH", { minimumFractionDigits: 2 });

// ปุ่มเลือกแบบเม็ดยา (ประเภท / หมวด / วันที่) — สูง ≥ 44px ให้กดด้วยนิ้วได้
const chip = (active) =>
  `shrink-0 min-h-11 px-4 rounded-full text-sm font-semibold border transition ${
    active
      ? "bg-canvas-night text-white border-canvas-night"
      : "bg-white text-ink-secondary border-hairline hover:bg-canvas-soft"
  }`;

const ItemList = ({ items, onRemove }) =>
  items.length === 0 ? (
    <p className="text-center py-8 text-ink-mute text-sm">
      ยังไม่มีรายการ กรอกแล้วกด "เพิ่มลงลิสต์" ได้หลายรายการก่อนบันทึก
    </p>
  ) : (
    <ul className="divide-y divide-gray-100">
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-3 py-3">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-ink truncate">{item.note}</p>
            <p className="text-xs text-ink-mute">
              {item.category} • {item.date}
            </p>
          </div>
          <span
            className={`text-sm font-bold ${item.type === "income" ? "text-primary-ink" : "text-ink"}`}
          >
            {item.type === "income" ? "+" : "-"}฿{money(item.amount)}
          </span>
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            className="w-10 h-10 flex items-center justify-center rounded-lg text-ink-mute hover:text-red-600 hover:bg-red-50"
            aria-label={`ลบ ${item.note}`}
          >
            <X size={18} />
          </button>
        </li>
      ))}
    </ul>
  );

export default function AddTransactionPage() {
  const navigate = useNavigate();
  const { createTransaction } = useWebTransaction();
  const amountRef = useRef(null);
  // State สำหรับเก็บรายการที่เพิ่มเข้ามา
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);

  // State สำหรับฟอร์มกรอกรายการย่อย
  const [amount, setAmount] = useState("");
  const [type, setType] = useState("expense");
  const [category, setCategory] = useState("");
  const [date, setDate] = useState(todayLocal);
  const [note, setNote] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [pageError, setPageError] = useState("");
  const [validate, setValidate] = useState({
    amount: true,
    category: true,
    date: true,
    note: true,
    is_actual_item: false,
    priority: false,
  });

  // คำนวณสรุปยอดรวมของรายการที่กำลังจะบันทึก
  const totalIncome = items
    .filter((i) => i.type === "income")
    .reduce((sum, i) => sum + i.amount, 0);

  const totalExpense = items
    .filter((i) => i.type === "expense")
    .reduce((sum, i) => sum + i.amount, 0);

  const netBalance = totalIncome - totalExpense;

  useEffect(() => {
    const fetchCatogories = async () => {
      try {
        const res = await api.get(`/api/categories/parent`);
        setCategories(res.data);
        setCategory(res.data[0]?.name || "");
      } catch (e) {
        console.error("Error fetching categories:", e);
        setPageError("ไม่สามารถดึงหมวดหมู่ได้ กรุณารีเฟรชหน้านี้");
      }
    };
    fetchCatogories();
  }, []);

  // เพิ่มรายการลงในลิสต์ชั่วคราว
  const handleAddItem = (e) => {
    e.preventDefault();

    if (!amount || parseFloat(amount) <= 0) {
      setValidate({ ...validate, amount: false });
      return;
    }

    if (!category) {
      setValidate({ ...validate, category: false });
      return;
    }
    if (!date) {
      setValidate({ ...validate, date: false });
      return;
    }
    if (!note) {
      setValidate({ ...validate, note: false });
      return;
    }
    const newItem = {
      id: Date.now(), // ใช้ timestamp เป็น ID ชั่วคราว
      amount: parseFloat(amount),
      type,
      category,
      date,
      note: note,
      is_actual_item: true, // กำหนดเป็นรายการจริงที่จะบันทึก
      priority: false,
    };

    setItems([...items, newItem]);

    // รีเซ็ตเฉพาะช่องจำนวนเงินและหมายเหตุ เพื่อให้กรอกรายการถัดไปได้ง่าย
    setAmount("");
    setNote("");
    setValidate({
      amount: true,
      category: true,
      date: true,
      note: true,
      is_actual_item: false,
      priority: false,
    });
    // กลับไปช่องจำนวนเงิน — บนมือถือคีย์บอร์ดตัวเลขขึ้นต่อทันที
    amountRef.current?.focus();
  };

  // ลบรายการออกจากลิสต์
  const handleRemoveItem = (id) => {
    setItems(items.filter((i) => i.id !== id));
  };

  // บันทึกรายการทั้งหมด
  const handleSubmitAll = async (e) => {
    e.preventDefault();
    if (items.length === 0) {
      setPageError("กรุณาเพิ่มรายการอย่างน้อย 1 รายการก่อนบันทึก");
      return;
    }
    setPageError("");
    setIsLoading(true);
    const newItems = items.map((i) => ({
      amount: i.amount.toFixed(2),
      category: i.category,
      type: i.type,
      note: i.note,
      date: i.date,
      is_actual_item: i.is_actual_item,
      priority: false,
    }));
    const result = await createTransaction({
      total: Math.abs(netBalance).toFixed(2),
      items: newItems,
    });

    setIsLoading(false);
    if (result.success) {
      navigate("/");
    } else {
      setPageError(result.error);
    }
  };

  const saveLabel = isLoading ? (
    <Loader2 className="animate-spin" size={20} aria-label="กำลังบันทึก" />
  ) : (
    `บันทึกทั้งหมด (${items.length} รายการ)`
  );
  const saveButton = `w-full min-h-12 bg-primary hover:bg-primary-deep text-on-primary rounded-card font-bold transition flex items-center justify-center text-sm disabled:opacity-50 disabled:cursor-not-allowed`;

  return (
    <div className="min-h-screen text-ink">
      {/* pb-40 บนมือถือ: เว้นที่ให้แถบบันทึกที่ติดขอบล่าง */}
      <main className="px-4 sm:px-7 py-6 sm:py-7 pb-40 lg:pb-7">
        <div className="mb-5">
          <h1 className="text-2xl font-bold tracking-tight">จดรายการใหม่</h1>
          <p className="text-sm text-ink-mute mt-1">
            เพิ่มได้หลายรายการ แล้วบันทึกในครั้งเดียว
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* ฟอร์มกรอกรายการ */}
          <form
            onSubmit={handleAddItem}
            className="lg:col-span-2 bg-white p-5 sm:p-7 rounded-card space-y-5 h-fit"
          >
            <div role="group" aria-label="ประเภทรายการ" className="grid grid-cols-2 p-1 bg-canvas-soft border border-hairline rounded-card">
              <button
                type="button"
                aria-pressed={type === "expense"}
                onClick={() => setType("expense")}
                className={`min-h-11 rounded-control text-sm font-semibold transition ${
                  type === "expense" ? "bg-canvas-night text-white" : "text-ink-mute"
                }`}
              >
                รายจ่าย
              </button>
              <button
                type="button"
                aria-pressed={type === "income"}
                onClick={() => setType("income")}
                className={`min-h-11 rounded-control text-sm font-semibold transition ${
                  type === "income" ? "bg-primary text-on-primary" : "text-ink-mute"
                }`}
              >
                รายรับ
              </button>
            </div>

            {/* จำนวนเงินตัวใหญ่ — สิ่งแรกที่กรอก, คีย์บอร์ดตัวเลขบนมือถือ */}
            <div>
              <label htmlFor="amount" className="block text-sm font-semibold text-ink-mute mb-1">
                จำนวนเงิน (บาท)
              </label>
              <div className="flex items-baseline gap-2 border-b-2 border-hairline focus-within:border-primary transition">
                <span className="text-3xl font-bold text-ink-mute">฿</span>
                <input
                  id="amount"
                  ref={amountRef}
                  inputMode="decimal"
                  enterKeyHint="next"
                  autoComplete="off"
                  value={amount}
                  onChange={(e) => {
                    if (/^[0-9]*\.?[0-9]{0,2}$/.test(e.target.value)) setAmount(e.target.value);
                  }}
                  placeholder="0.00"
                  className="w-full py-2 text-4xl font-extrabold tracking-tight outline-none bg-transparent placeholder:text-ink-faint"
                />
              </div>
              {validate.amount === false && (
                <p className="text-red-600 text-sm mt-1">กรุณาระบุจำนวนเงินที่มากกว่า 0</p>
              )}
            </div>

            <div>
              <label htmlFor="note" className="block text-sm font-semibold text-ink-mute mb-2">
                ชื่อรายการ
              </label>
              <input
                id="note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="เช่น ค่าข้าวมื้อเที่ยง"
                enterKeyHint="done"
                className="w-full min-h-12 px-4 border border-hairline-strong rounded-control text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary-soft-strong"
              />
              {validate.note === false && (
                <p className="text-red-600 text-sm mt-1">กรุณาระบุชื่อรายการ</p>
              )}
            </div>

            <div>
              <p id="category-label" className="text-sm font-semibold text-ink-mute mb-2">
                หมวดหมู่
              </p>
              {/* มือถือเลื่อนแนวนอน / จอคอมตัดบรรทัด */}
              <div
                role="group"
                aria-labelledby="category-label"
                className="flex gap-2 overflow-x-auto -mx-5 px-5 pb-1 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible"
              >
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={category === cat.name}
                    onClick={() => setCategory(cat.name)}
                    className={chip(category === cat.name)}
                  >
                    {cat.icon} {cat.name}
                  </button>
                ))}
              </div>
              {validate.category === false && (
                <p className="text-red-600 text-sm mt-1">กรุณาเลือกหมวดหมู่</p>
              )}
            </div>

            <div>
              <p className="text-sm font-semibold text-ink-mute mb-2">วันที่</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setDate(localDate(0))} className={chip(date === localDate(0))}>
                  วันนี้
                </button>
                <button type="button" onClick={() => setDate(localDate(-1))} className={chip(date === localDate(-1))}>
                  เมื่อวาน
                </button>
                <label className="flex-1 min-w-40">
                  <span className="sr-only">เลือกวันที่อื่น</span>
                  <input
                    type="date"
                    value={date}
                    max={todayLocal()}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-11 px-3 border border-hairline-strong rounded-full text-sm outline-none focus:border-primary"
                    required
                  />
                </label>
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-12 border-2 border-canvas-night text-ink hover:bg-canvas-soft font-bold rounded-card transition flex items-center justify-center gap-2"
            >
              <Plus size={18} aria-hidden="true" /> เพิ่มลงลิสต์
            </button>
          </form>

          {/* มือถือ: ลิสต์อยู่ใต้ฟอร์ม */}
          <section aria-label="รายการที่กำลังเพิ่ม" className="lg:hidden bg-white px-5 py-4 rounded-card">
            <h2 className="text-sm font-bold mb-1">รายการที่กำลังเพิ่ม ({items.length})</h2>
            <ItemList items={items} onRemove={handleRemoveItem} />
          </section>

          {/* จอคอม: สรุป + ลิสต์ฝั่งขวา */}
          <div className="hidden lg:flex flex-col gap-5">
            <div className="bg-white p-6 rounded-card">
              <h2 className="text-base font-bold mb-4">สรุปยอดในลิสต์</h2>
              <div className="space-y-3 border-b border-hairline pb-4 mb-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-ink-mute">รายการทั้งหมด</span>
                  <span className="font-bold">{items.length} รายการ</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-mute">รวมรายรับ</span>
                  <span className="font-bold text-primary-ink">+฿{money(totalIncome)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-mute">รวมรายจ่าย</span>
                  <span className="font-bold">-฿{money(totalExpense)}</span>
                </div>
              </div>
              <div className="flex justify-between items-center mb-5">
                <span className="text-sm font-semibold">คงเหลือสุทธิ</span>
                <span
                  className={`text-xl font-extrabold tracking-tight ${
                    netBalance >= 0 ? "text-primary-ink" : "text-red-600"
                  }`}
                >
                  {netBalance < 0 ? "-" : ""}฿{money(Math.abs(netBalance))}
                </span>
              </div>
              {pageError && <p className="text-sm text-red-600 mb-3">⚠️ {pageError}</p>}
              <button
                onClick={handleSubmitAll}
                disabled={isLoading || items.length === 0}
                className={saveButton}
              >
                {saveLabel}
              </button>
            </div>

            <div className="bg-white p-6 rounded-card max-h-[400px] overflow-y-auto">
              <h3 className="text-sm font-bold mb-1">รายการที่กำลังเพิ่ม</h3>
              <ItemList items={items} onRemove={handleRemoveItem} />
            </div>
          </div>
        </div>
      </main>

      {/* มือถือ: แถบบันทึกติดขอบล่าง กดได้ด้วยนิ้วโป้ง */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-20 bg-white border-t border-hairline px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2">
        {pageError && <p className="text-sm text-red-600">⚠️ {pageError}</p>}
        <div className="flex justify-between text-sm">
          <span className="text-ink-mute">คงเหลือสุทธิในลิสต์</span>
          <span className={`font-bold ${netBalance >= 0 ? "text-primary-ink" : "text-red-600"}`}>
            {netBalance < 0 ? "-" : ""}฿{money(Math.abs(netBalance))}
          </span>
        </div>
        <button
          onClick={handleSubmitAll}
          disabled={isLoading || items.length === 0}
          className={saveButton}
        >
          {saveLabel}
        </button>
      </div>
    </div>
  );
}
