import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Camera, Loader2, Zap } from "lucide-react";
import api from "../../../../common/lib/api";
import { useWebTransaction } from "../store/web.transaction.store";
import { parseQuickLines } from "../quickEntry";
import { ScanReview } from "../components/ScanReview";
import { InstallHint } from "../components/InstallHint";
import { BusyStatus } from "../components/BusyStatus";
import { takeSharedImage } from "../../../../common/lib/pwa";

// วันที่แบบ YYYY-MM-DD ตามเวลาเครื่อง (toISOString เป็น UTC → ก่อน 07:00 จะได้วันที่ของเมื่อวาน)
const localDate = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// จอสัมผัสไม่มี Shift+Enter → ให้ Enter ขึ้นบรรทัดใหม่ แล้วกดปุ่มบันทึกแทน
const isTouch = window.matchMedia("(pointer: coarse)").matches;

const money = (value) => value.toLocaleString("th-TH", { minimumFractionDigits: 2 });

// ปุ่มเลือกแบบเม็ดยา (หมวด / วันที่) — สูง ≥ 44px ให้กดด้วยนิ้วได้
const chip = (active) =>
  `shrink-0 min-h-11 px-4 rounded-full text-sm font-semibold border transition ${
    active
      ? "bg-canvas-night text-white border-canvas-night"
      : "bg-white text-ink-secondary border-hairline hover:bg-canvas-soft"
  }`;

const toPayload = (item) => ({
  amount: item.amount.toFixed(2),
  category: item.category,
  type: item.type,
  note: item.note,
  date: item.date,
  is_actual_item: true,
  priority: false,
  source_type: item.source_type || "web",
  // backend ให้ AI จัดหมวดเบื้องหลังหลังบันทึก
  auto_category: item.auto_category || undefined,
});

export default function AddTransactionPage() {
  const navigate = useNavigate();
  const { createTransaction, parseQuickText, scanReceipt, undoTransaction, pendingCount } =
    useWebTransaction();
  const amountRef = useRef(null);
  const toastTimer = useRef(null);
  const [categories, setCategories] = useState([]);
  // ชื่อรายการ (ตัวเล็ก) → หมวดที่ใช้ล่าสุด จากประวัติเดือนนี้
  const [history, setHistory] = useState({});

  const [quickText, setQuickText] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [type, setType] = useState("expense");
  const [category, setCategory] = useState("");
  // true เมื่อผู้ใช้กดเลือกหมวดเอง → หยุดเดาหมวดจากชื่อ
  const [categoryPicked, setCategoryPicked] = useState(false);
  const [date, setDate] = useState(() => localDate(0));
  const [showMore, setShowMore] = useState(false);
  const [errors, setErrors] = useState({});
  // งานที่กำลังรอ: { source: "quick" | "form" | "scan" | "review", text, short, startedAt }
  // source บอกว่าปุ่มไหนแสดงสถานะ (ปุ่มอื่นแค่ถูกปิดไว้)
  const [busy, setBusy] = useState(null);
  const isLoading = busy !== null;
  const [pageError, setPageError] = useState("");
  const [toast, setToast] = useState(null); // { text, undoToken }
  const [scan, setScan] = useState(null); // ผลสแกนที่รอตรวจ
  const scanning = busy?.source === "scan";
  // เปลี่ยนขั้นแต่ไม่เริ่มนับเวลาใหม่ — ผู้ใช้รอทั้งหมดเท่านี้จริง
  const step = (source, text, short) =>
    setBusy((prev) => ({ source, text, short, startedAt: prev?.startedAt ?? Date.now() }));

  useEffect(() => {
    const load = async () => {
      try {
        const [catRes, txs] = await Promise.all([
          api.get(`/api/categories/parent`),
          // ประวัติใช้แค่เดาหมวด — ดึงไม่ได้ก็จดต่อได้
          // ข้ามเดือน: ต้นเดือนประวัติเดือนนี้ยังว่าง ชื่อที่จดประจำจะถูกส่งให้ AI จัดหมวดทั้งที่รู้อยู่แล้ว
          api
            .get(`/api/web/transactions`, { params: { limit: 200, all_time: true } })
            .then((res) => res.data.data.items)
            .catch(() => []),
        ]);
        const usage = {};
        const byName = {};
        for (const tx of txs) {
          usage[tx.category_name] = (usage[tx.category_name] || 0) + 1;
          // รายการเรียงใหม่ → เก่า จึงเก็บหมวดครั้งแรกที่เจอ (= ใช้ล่าสุด)
          // ข้าม "อื่นๆ" — อาจเป็นรายการที่ AI ยังจัดหมวดไม่เสร็จ ให้ถาม AI ใหม่ดีกว่าล็อกไว้ที่ "อื่นๆ"
          if (tx.category_name !== "อื่นๆ") byName[tx.item_name.toLowerCase()] ??= tx.category_name;
        }
        // หมวดที่ใช้บ่อยขึ้นก่อน
        const sorted = [...catRes.data].sort((a, b) => (usage[b.name] || 0) - (usage[a.name] || 0));
        setCategories(sorted);
        setCategory(sorted[0]?.name || "");
        setHistory(byName);
      } catch (e) {
        console.error("Error loading add page:", e);
        setPageError("ไม่สามารถดึงหมวดหมู่ได้ กรุณารีเฟรชหน้านี้");
      }
    };
    load();
    return () => clearTimeout(toastTimer.current);
  }, []);

  const guessCategory = (name) => history[name.trim().toLowerCase()];

  const handleScan = useCallback(async (file) => {
    if (!file) return;
    setPageError("");
    setScan(null);
    setToast(null);
    step("scan", "📤 กำลังส่งรูป...");
    const result = await scanReceipt(file, (progress) =>
      step(
        "scan",
        progress < 1
          ? `📤 กำลังส่งรูป ${Math.round(progress * 100)}%`
          : "🔍 กำลังอ่านรูปและแยกรายการ...",
      ),
    );
    setBusy(null);
    if (!result.success) setPageError(result.error);
    else if (result.scan.items.length === 0) setPageError("ไม่พบรายการในรูปนี้");
    else setScan(result.scan);
  }, [scanReceipt]);

  // รูปที่แชร์เข้าแอปจากแอปธนาคาร/แกลเลอรี (เก็บโดย sw.js)
  useEffect(() => {
    takeSharedImage().then(handleScan);
  }, [handleScan]);

  const handleScanSave = async (items, discounts) => {
    const saved = await save(
      items.map((i) => ({ ...i, source_type: "web_image" })),
      `${items.length} รายการจากรูป`,
      { attachment_id: scan.attachment_id, discounts },
      "review",
    );
    if (saved) setScan(null);
  };

  const save = async (items, label, extra = {}, source = "form") => {
    setPageError("");
    setToast(null);
    step(source, `💾 กำลังบันทึก ${label}...`, "บันทึก");
    const result = await createTransaction({
      // ฟิลด์บังคับของ API (backend ไม่ได้ใช้คำนวณ)
      total: items.reduce((sum, i) => sum + i.amount, 0).toFixed(2),
      items: items.map(toPayload),
      ...extra,
    });
    setBusy(null);
    if (!result.success) {
      setPageError(result.error);
      return false;
    }
    clearTimeout(toastTimer.current);
    if (result.queued) {
      setToast({ text: `📡 ออฟไลน์อยู่ เก็บ ${label} ไว้แล้ว จะส่งให้เองเมื่อต่อเน็ต` });
      toastTimer.current = setTimeout(() => setToast(null), 6000);
      return true;
    }
    const over = result.overBudget.length > 0 ? ` · ⚠️ งบเกินแล้ว! ${result.overBudget.join(", ")}` : "";
    const auto = items.some((i) => i.auto_category) ? " · 🤖 AI กำลังจัดหมวดให้" : "";
    setToast({ text: `✅ บันทึก ${label} แล้ว${over}${auto}`, undoToken: result.undoToken });
    toastTimer.current = setTimeout(() => setToast(null), 6000);
    return true;
  };

  const handleUndo = async () => {
    const { undoToken } = toast;
    setToast(null);
    const result = await undoTransaction(undoToken);
    setPageError(result.success ? "" : result.error);
    if (result.success) {
      setToast({ text: "↩️ เลิกทำแล้ว คืนงบให้เรียบร้อย" });
      toastTimer.current = setTimeout(() => setToast(null), 3000);
    }
  };

  const handleQuickSubmit = async (e) => {
    e?.preventDefault();
    if (isLoading) return;
    setPageError("");
    const lines = quickText.split("\n").map((l) => l.trim()).filter(Boolean);
    const expenseText = lines.filter((l) => !l.startsWith("+")).join("\n");
    const local = parseQuickLines(quickText);
    const withGuess = (i) => {
      const guessed = guessCategory(i.note);
      // รายจ่ายชื่อใหม่ → บันทึกเป็น "อื่นๆ" ไปก่อน แล้ว backend ให้ AI จัดหมวดเบื้องหลัง
      // (Typhoon ตอบช้า 6–28 วินาที ไม่ให้ผู้ใช้นั่งรอ) — รายรับ AI ไม่รู้จัก ไม่ส่ง
      return {
        ...i,
        category: guessed || "อื่นๆ",
        date: localDate(0),
        auto_category: !guessed && i.type === "expense",
      };
    };

    let items = null;
    // แยกในเครื่องได้ทุกบรรทัด → บันทึกเลย; มีบรรทัดอ่านไม่ออกค่อยรอ LLM แยกให้
    // LLM รู้จักแค่รายจ่าย → บรรทัด "+" (รายรับ) แยกในเครื่องเสมอ
    const allParsed = local.invalid.length === 0 && local.items.length > 0;
    if (expenseText && !allParsed) {
      setToast(null);
      step("quick", "🤖 กำลังแยกรายการและเลือกหมวด...", "วิเคราะห์");
      const ai = await parseQuickText(expenseText);
      const income = parseQuickLines(lines.filter((l) => l.startsWith("+")).join("\n"));
      if (ai.success && ai.items.length > 0 && income.invalid.length === 0) {
        items = [
          ...ai.items.map((i) => ({ ...i, type: "expense", date: localDate(0) })),
          ...income.items.map(withGuess),
        ];
      }
    }
    if (!items) {
      if (local.invalid.length > 0 || local.items.length === 0) {
        setPageError(
          local.invalid.length > 0
            ? `อ่านไม่ออก: "${local.invalid.join('", "')}" — พิมพ์แบบ "ค่าข้าว 60"`
            : 'พิมพ์แบบ "ค่าข้าว 60" ได้หลายบรรทัด',
        );
        setBusy(null);
        return;
      }
      items = local.items.map(withGuess);
    }
    const label = items.length === 1 ? `"${items[0].note}"` : `${items.length} รายการ`;
    if (await save(items, label, {}, "quick")) setQuickText("");
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {
      amount: !(parseFloat(amount) > 0),
      note: !note.trim(),
      category: !category,
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    const item = { amount: parseFloat(amount), note: note.trim(), type, category, date };
    if (await save([item], `"${item.note}" ฿${money(item.amount)}`)) {
      // คงหมวด/ประเภท/วันที่ไว้ให้รายการถัดไป ล้างแค่จำนวนกับชื่อ
      setAmount("");
      setNote("");
      setCategoryPicked(false);
      amountRef.current?.focus();
    }
  };

  const dateLabel =
    date === localDate(0) ? "วันนี้" : date === localDate(-1) ? "เมื่อวาน" : date;

  return (
    <div className="min-h-screen text-ink">
      <main className="px-4 sm:px-7 py-6 sm:py-7 pb-32 max-w-2xl">
        <h1 className="text-2xl font-bold tracking-tight mb-5">จดรายการ</h1>

        <InstallHint />

        {/* สแกนสลิป/ใบเสร็จ — ไม่ใส่ capture เพื่อให้เลือกได้ทั้งกล้องและแกลเลอรี */}
        <label
          className={`flex items-center justify-center gap-2 min-h-12 mb-4 rounded-card border-2 border-dashed border-primary-soft-strong bg-white text-primary-ink font-semibold text-sm cursor-pointer focus-within:ring-2 focus-within:ring-primary ${
            scanning ? "opacity-60 pointer-events-none" : ""
          }`}
        >
          {scanning ? (
            <>
              <Loader2 size={18} className="animate-spin" aria-hidden="true" /> กำลังอ่านรูป...
            </>
          ) : (
            <>
              <Camera size={18} aria-hidden="true" /> สแกนสลิป / ใบเสร็จ
            </>
          )}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={scanning}
            onChange={(e) => {
              handleScan(e.target.files[0]);
              e.target.value = ""; // เลือกรูปเดิมซ้ำได้
            }}
          />
        </label>
        {scan && (
          <ScanReview
            key={scan.attachment_id}
            scan={scan}
            categories={categories}
            today={localDate(0)}
            saving={busy?.source === "review"}
            error={pageError}
            onSave={handleScanSave}
            onCancel={() => setScan(null)}
          />
        )}
        {!scan && pageError && <p role="alert" className="text-sm text-red-600 mb-4">⚠️ {pageError}</p>}
        {pendingCount > 0 && (
          <p role="status" className="text-sm text-amber-800 bg-amber-50 rounded-xl px-3 py-2 mb-4">
            📡 รอส่ง {pendingCount} ชุด — จะส่งให้เองเมื่อต่อเน็ต
          </p>
        )}

        {/* พิมพ์เร็ว: พิมพ์หลายบรรทัดได้ */}
        <form onSubmit={handleQuickSubmit} className="bg-canvas-night text-white rounded-card p-4 mb-4">
          <label htmlFor="quick" className="flex items-center gap-2 text-sm font-semibold mb-2">
            <Zap size={16} className="text-primary" aria-hidden="true" /> พิมพ์เร็ว
          </label>
          <div className="flex gap-2 items-end">
            <textarea
              id="quick"
              rows={1}
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              onKeyDown={(e) => {
                // Enter = บันทึก, Shift+Enter = ขึ้นบรรทัดใหม่
                if (!isTouch && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleQuickSubmit();
                }
              }}
              placeholder="ค่าข้าว 60"
              enterKeyHint={isTouch ? "enter" : "send"}
              className="flex-1 min-h-11 px-3 py-2.5 rounded-control bg-white/10 text-base placeholder:text-ink-faint outline-none focus:ring-2 focus:ring-primary resize-none field-sizing-content max-h-40"
            />
            <button
              type="submit"
              disabled={isLoading || !quickText.trim()}
              className="min-h-11 px-4 rounded-control bg-primary text-on-primary font-bold text-sm disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              {busy?.source === "quick" ? (
                <>
                  <Loader2 className="animate-spin" size={16} aria-hidden="true" /> {busy.short}
                </>
              ) : (
                "บันทึก"
              )}
            </button>
          </div>
          <p className="text-xs text-ink-faint mt-2">
            หลายรายการ: พิมพ์ต่อกัน "ข้าว 60 น้ำ 15" หรือขึ้นบรรทัดใหม่{isTouch ? "" : " (Shift+Enter)"} · รายรับ: ขึ้นต้นด้วย + เช่น "+25000 เงินเดือน"
          </p>
        </form>

        {/* ฟอร์มปกติ: จำนวน → ชื่อ → บันทึก ที่เหลือเดา/ใช้ค่าเดิมให้ */}
        <form onSubmit={handleFormSubmit} className="bg-white p-5 sm:p-6 rounded-card space-y-5">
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
            {errors.amount && <p className="text-red-600 text-sm mt-1">กรุณาระบุจำนวนเงินที่มากกว่า 0</p>}
          </div>

          <div>
            <label htmlFor="note" className="block text-sm font-semibold text-ink-mute mb-2">
              ชื่อรายการ
            </label>
            <input
              id="note"
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                const guessed = !categoryPicked && guessCategory(e.target.value);
                if (guessed && categories.some((c) => c.name === guessed)) setCategory(guessed);
              }}
              placeholder="เช่น ค่าข้าวมื้อเที่ยง"
              enterKeyHint="done"
              autoComplete="off"
              className="w-full min-h-12 px-4 border border-hairline-strong rounded-control text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary-soft-strong"
            />
            {errors.note && <p className="text-red-600 text-sm mt-1">กรุณาระบุชื่อรายการ</p>}
          </div>

          <div>
            <p id="category-label" className="text-sm font-semibold text-ink-mute mb-2">
              หมวดหมู่ <span className="font-normal">(เดาจากชื่อที่เคยจด)</span>
            </p>
            {/* มือถือเลื่อนแนวนอน / จอคอมตัดบรรทัด */}
            <div
              role="group"
              aria-labelledby="category-label"
              className="flex gap-2 overflow-x-auto -mx-5 px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible"
            >
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={category === cat.name}
                  onClick={() => {
                    setCategory(cat.name);
                    setCategoryPicked(true);
                  }}
                  className={chip(category === cat.name)}
                >
                  {cat.icon} {cat.name}
                </button>
              ))}
            </div>
            {errors.category && <p className="text-red-600 text-sm mt-1">กรุณาเลือกหมวดหมู่</p>}
          </div>

          {/* ประเภท + วันที่ ซ่อนไว้ ใช้ค่าเดิมเป็นส่วนใหญ่ */}
          <div className="border-t border-hairline pt-4">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              className="w-full min-h-11 flex justify-between items-center text-sm"
            >
              <span>
                <span className={type === "income" ? "text-primary-ink font-semibold" : "font-semibold"}>
                  {type === "income" ? "รายรับ" : "รายจ่าย"}
                </span>{" "}
                · {dateLabel}
              </span>
              <span className="text-primary-ink font-semibold">{showMore ? "ซ่อน" : "เปลี่ยน"}</span>
            </button>
            {showMore && (
              <div className="space-y-3 pt-2">
                <div role="group" aria-label="ประเภทรายการ" className="flex gap-2">
                  <button type="button" aria-pressed={type === "expense"} onClick={() => setType("expense")} className={chip(type === "expense")}>
                    รายจ่าย
                  </button>
                  <button type="button" aria-pressed={type === "income"} onClick={() => setType("income")} className={chip(type === "income")}>
                    รายรับ
                  </button>
                </div>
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
                      max={localDate(0)}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full min-h-11 px-3 border border-hairline-strong rounded-full text-sm outline-none focus:border-primary"
                      required
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full min-h-12 bg-primary hover:bg-primary-deep text-on-primary rounded-card font-bold transition flex items-center justify-center text-base disabled:opacity-50"
          >
            {busy?.source === "form" ? (
              <>
                <Loader2 className="animate-spin mr-2" size={20} aria-hidden="true" /> กำลัง{busy.short}...
              </>
            ) : (
              "บันทึก"
            )}
          </button>
        </form>

        <button
          type="button"
          onClick={() => navigate("/")}
          className="mt-4 min-h-11 text-sm font-semibold text-primary-ink"
        >
          ดูรายการทั้งหมด →
        </button>
      </main>

      {busy && <BusyStatus text={busy.text} startedAt={busy.startedAt} />}
      {!busy && toast && (
        <div
          role="status"
          className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 bg-canvas-night text-white rounded-card pl-4 pr-2 py-2 flex items-center justify-between gap-3 shadow-overlay text-sm w-[calc(100%-2rem)] max-w-sm"
        >
          <span className="line-clamp-2">{toast.text}</span>
          {toast.undoToken && (
            <button
              type="button"
              onClick={handleUndo}
              className="shrink-0 min-h-10 px-3 rounded-control bg-primary text-on-primary font-bold"
            >
              เลิกทำ
            </button>
          )}
        </div>
      )}
    </div>
  );
}
