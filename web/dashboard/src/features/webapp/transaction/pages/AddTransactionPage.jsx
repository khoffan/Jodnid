import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Camera, ChevronDown, ImageIcon, Loader2, ScanLine, Share2, Zap } from "lucide-react";
import api from "../../../../common/lib/api";
import { useWebTransaction } from "../store/web.transaction.store";
import { isIncomeLine, isIncomeName, parseQuickLines } from "../quickEntry";
import { ScanReview } from "../components/ScanReview";
import { InstallBanner } from "../../install/components/InstallBanner";
import { BusyStatus } from "../components/BusyStatus";
import { ScanJobs } from "../components/ScanJobs";
import { takeSharedImage } from "../../../../common/lib/pwa";
import { addDays, localDate, money } from "../../../../common/lib/format";
import { DateField } from "../../../../common/components/DateField";
import { greeting } from "../../../../common/lib/greeting";
import { useWebAuthStore } from "../../auth/store/web_auth.store";
import { useRefreshOnResume } from "../../../../common/lib/useRefreshOnResume";

// ถาม backend ว่า AI จัดหมวดเสร็จหรือยัง ทุก 3 วินาที ไม่เกิน 60 วินาที แล้วโชว์ผลเด่นไว้ 4 วินาที
const AI_POLL_MS = 3000;
const AI_GIVE_UP_MS = 60000;
const AI_FRESH_MS = 4000;

// จอสัมผัสไม่มี Shift+Enter → ให้ Enter ขึ้นบรรทัดใหม่ แล้วกดปุ่มบันทึกแทน
const isTouch = window.matchMedia("(pointer: coarse)").matches;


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
  const {
    createTransaction,
    parseQuickText,
    startScanJob,
    getScanJob,
    fetchScanJobs,
    deleteScanJob,
    scanJobs,
    undoTransaction,
    pendingCount,
  } = useWebTransaction();
  const [searchParams, setSearchParams] = useSearchParams();
  const amountRef = useRef(null);
  const toastTimer = useRef(null);
  const [categories, setCategories] = useState([]);
  // ชื่อรายการ (ตัวเล็ก) → หมวดที่ใช้ล่าสุด จากประวัติเดือนนี้
  const [history, setHistory] = useState({});
  // ชิปจดซ้ำ: ชื่อที่จดล่าสุดไม่ซ้ำกัน พร้อมยอด/หมวดครั้งล่าสุด
  const [recent, setRecent] = useState([]);
  // รายการที่จดในหน้านี้ (ใหม่ → เก่า) — batch = undo_token ใช้ลบออกตอนเลิกทำ
  const [justSaved, setJustSaved] = useState([]);
  const [showForm, setShowForm] = useState(false);

  const [quickText, setQuickText] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [type, setType] = useState("expense");
  const [category, setCategory] = useState("");
  // true เมื่อผู้ใช้กดเลือกหมวดเอง → หยุดเดาหมวดจากชื่อ
  const [categoryPicked, setCategoryPicked] = useState(false);
  const [date, setDate] = useState(() => localDate());
  const [showMore, setShowMore] = useState(false);
  const [errors, setErrors] = useState({});
  // งานที่กำลังรอ: { source: "quick" | "form" | "scan" | "review", text, short, startedAt }
  // source บอกว่าปุ่มไหนแสดงสถานะ (ปุ่มอื่นแค่ถูกปิดไว้)
  const [busy, setBusy] = useState(null);
  // งานสแกนที่หน้านี้กำลังรอผล — ระหว่างรอ จดอย่างอื่นต่อได้ (อ่านอยู่ที่ server ไม่ได้ผูกกับหน้านี้)
  const [waitingJobId, setWaitingJobId] = useState(null);
  const isLoading = busy !== null && !(busy.source === "scan" && waitingJobId);
  const [pageError, setPageError] = useState("");
  const [toast, setToast] = useState(null); // { text, undoToken }
  const [scan, setScan] = useState(null); // ผลสแกนที่กำลังตรวจ (+ jobId ของงานเบื้องหลัง)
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
        const latest = new Map();
        for (const tx of txs) {
          usage[tx.category_name] = (usage[tx.category_name] || 0) + 1;
          const key = tx.item_name.toLowerCase();
          if (latest.size < 4 && !latest.has(key)) latest.set(key, tx);
          // รายการเรียงใหม่ → เก่า จึงเก็บหมวดครั้งแรกที่เจอ (= ใช้ล่าสุด)
          // ข้าม "อื่นๆ" — อาจเป็นรายการที่ AI ยังจัดหมวดไม่เสร็จ ให้ถาม AI ใหม่ดีกว่าล็อกไว้ที่ "อื่นๆ"
          if (tx.category_name !== "อื่นๆ") byName[tx.item_name.toLowerCase()] ??= tx.category_name;
        }
        // หมวดที่ใช้บ่อยขึ้นก่อน
        const sorted = [...catRes.data].sort((a, b) => (usage[b.name] || 0) - (usage[a.name] || 0));
        setCategories(sorted);
        setCategory(sorted[0]?.name || "");
        setHistory(byName);
        setRecent(
          [...latest.values()].map((tx) => ({
            note: tx.item_name,
            amount: tx.amount,
            type: tx.transaction_type,
            category: tx.category_name,
          })),
        );
      } catch (e) {
        console.error("Error loading add page:", e);
        setPageError("ไม่สามารถดึงหมวดหมู่ได้ กรุณารีเฟรชหน้านี้");
      }
    };
    load();
    return () => clearTimeout(toastTimer.current);
  }, []);

  // ชุดที่ยังรอ AI — เป็น string ให้ effect เริ่มใหม่เฉพาะตอนชุดเปลี่ยน ไม่ใช่ทุก render
  const pendingBatches = [
    ...new Set(justSaved.filter((i) => i.ai === "pending").map((i) => i.batch)),
  ].join(",");

  useEffect(() => {
    if (!pendingBatches) return;
    const poll = async () => {
      const results = await Promise.all(
        pendingBatches.split(",").map((batch) =>
          api
            .get(`/api/web/transaction/batch`, { params: { undo_token: batch } })
            .then((res) => ({ batch, items: res.data.items }))
            .catch(() => ({ batch, items: [] })), // เน็ตสะดุดรอบเดียว ถามใหม่รอบหน้า
        ),
      );
      const now = Date.now();
      setJustSaved((prev) =>
        prev.map((i) => {
          if (i.ai !== "pending") return i;
          const found = results
            .find((r) => r.batch === i.batch)
            ?.items.find((t) => t.item_name === i.note && t.category_name !== "อื่นๆ");
          if (found) return { ...i, ai: "fresh", category: found.category_name };
          return now - i.savedAt > AI_GIVE_UP_MS ? { ...i, ai: "failed" } : i;
        }),
      );
    };
    const timer = setInterval(poll, AI_POLL_MS);
    return () => clearInterval(timer);
  }, [pendingBatches]);

  // แยก effect: ถ้าผูกกับ poll ตัวจับเวลาจะถูกล้างตอนชุดสุดท้ายจัดเสร็จ แล้วแถวเขียวค้าง
  const hasFresh = justSaved.some((i) => i.ai === "fresh");
  useEffect(() => {
    if (!hasFresh) return;
    const t = setTimeout(
      () => setJustSaved((prev) => prev.map((i) => (i.ai === "fresh" ? { ...i, ai: undefined } : i))),
      AI_FRESH_MS,
    );
    return () => clearTimeout(t);
  }, [hasFresh]);

  const guessCategory = (name) => history[name.trim().toLowerCase()];
  // ฟอร์มละเอียด: เลือกหมวดรายรับ (เช่น "เงินเดือน") → เปลี่ยนเป็นรายรับ, เลือกออกจากหมวดนั้น → กลับเป็นรายจ่าย
  const pickCategory = (name) => {
    if (isIncomeName(name)) setType("income");
    else if (isIncomeName(category)) setType("expense");
    setCategory(name);
  };

  // เปิดผลของงานที่อ่านเสร็จแล้ว: ไม่มีรายการ / อ่านไม่ได้ = แจ้งแล้วทิ้งงาน, มีรายการ = เปิดหน้าตรวจ
  const openScanJob = useCallback(
    (job) => {
      if (job.status === "failed") {
        setPageError(job.error || "อ่านรูปไม่สำเร็จ กรุณาลองใหม่");
        deleteScanJob(job.id);
      } else if (!job.result?.items?.length) {
        setPageError("ไม่พบรายการในรูปนี้");
        deleteScanJob(job.id);
      } else {
        setPageError("");
        setScan({ ...job.result, jobId: job.id });
      }
    },
    [deleteScanJob],
  );

  // ถามผลทุก 2.5 วิ เฉพาะตอนหน้านี้เปิดอยู่ (ปิดแอป/สลับแอป = หยุดถาม แล้วไปดูผลที่กล่องสลิปรอตรวจทีหลัง)
  useEffect(() => {
    if (!waitingJobId) return undefined;
    let alive = true;
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const job = await getScanJob(waitingJobId);
      if (!alive || !job || job.status === "processing") return;
      setWaitingJobId(null);
      setBusy(null);
      if (job.status === "gone") fetchScanJobs();
      else openScanJob(job);
    }, 2500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [waitingJobId, getScanJob, fetchScanJobs, openScanJob]);

  const handleScan = useCallback(async (file) => {
    if (!file) return;
    setPageError("");
    setScan(null);
    setToast(null);
    step("scan", "📤 กำลังส่งรูป...");
    const result = await startScanJob(file, (progress) =>
      step("scan", progress < 1 ? `📤 กำลังส่งรูป ${Math.round(progress * 100)}%` : "📤 ส่งรูปแล้ว"),
    );
    if (!result.success) {
      setBusy(null);
      setPageError(result.error);
      return;
    }
    // รูปถึง server แล้ว — จากนี้ปิดแอปได้ ผลจะรออยู่ในกล่องสลิปรอตรวจ (+ แจ้งเตือน ถ้าเปิดไว้)
    step("scan", "🔍 กำลังอ่านรูปและแยกรายการ...");
    setWaitingJobId(result.jobId);
  }, [startScanJob]);

  // งานสแกนที่ค้าง (อ่านเสร็จระหว่างปิดแอป) + เปิดจากแจ้งเตือน /add?scan=<id>
  const openFromLink = searchParams.get("scan");
  useEffect(() => {
    fetchScanJobs();
  }, [fetchScanJobs]);
  useRefreshOnResume(() => fetchScanJobs());
  // มีงานที่ยังอ่านอยู่ในกล่อง (ส่งจากหน้าที่ปิดไปแล้ว / อีกแท็บ) — ถามรายการใหม่เป็นระยะจนอ่านเสร็จ
  const otherProcessing = scanJobs.some((job) => job.status === "processing" && job.id !== waitingJobId);
  useEffect(() => {
    if (!otherProcessing) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") fetchScanJobs();
    }, 5000);
    return () => clearInterval(timer);
  }, [otherProcessing, fetchScanJobs]);
  useEffect(() => {
    if (!openFromLink) return;
    let alive = true;
    getScanJob(openFromLink).then((job) => {
      if (!alive || !job) return;
      setSearchParams({}, { replace: true });
      if (job.status === "processing") {
        step("scan", "🔍 กำลังอ่านรูปและแยกรายการ...");
        setWaitingJobId(job.id);
      } else if (job.status !== "gone") openScanJob(job);
    });
    return () => {
      alive = false;
    };
  }, [openFromLink, getScanJob, openScanJob, setSearchParams]);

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
    if (saved) {
      if (scan.jobId) deleteScanJob(scan.jobId);
      setScan(null);
    }
  };

  // ยกเลิกในหน้าตรวจ = ทิ้งสลิปนี้ (เหมือนเดิมก่อนมีงานเบื้องหลัง)
  const cancelScan = () => {
    if (scan?.jobId) deleteScanJob(scan.jobId);
    setScan(null);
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
    setJustSaved((prev) =>
      [
        ...items.map((i) => ({
          ...i,
          batch: result.undoToken,
          // ai: "pending" → "fresh" (เพิ่งจัดเสร็จ) → undefined (ปกติ) / "failed" (เกินเวลายังเป็น อื่นๆ)
          ai: i.auto_category ? "pending" : undefined,
          savedAt: Date.now(),
        })),
        ...prev,
      ].slice(0, 5),
    );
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
    if (result.success) setJustSaved((prev) => prev.filter((i) => i.batch !== undoToken));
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
    const expenseText = lines.filter((l) => !isIncomeLine(l)).join("\n");
    const local = parseQuickLines(quickText);
    const withGuess = (i) => {
      let guessed = guessCategory(i.note);
      // รายรับไม่มี AI จัดหมวดให้ → ชื่อรายการมีชื่อหมวด (เช่น "เงินเดือน") ใช้หมวดนั้น แทน "อื่นๆ"
      if (i.type === "income" && (!guessed || guessed === "อื่นๆ")) {
        guessed = categories.find((c) => c.name !== "อื่นๆ" && i.note.includes(c.name))?.name || guessed;
      }
      // รายจ่ายชื่อใหม่ → บันทึกเป็น "อื่นๆ" ไปก่อน แล้ว backend ให้ AI จัดหมวดเบื้องหลัง
      // (Typhoon ตอบช้า 6–28 วินาที ไม่ให้ผู้ใช้นั่งรอ) — รายรับ AI ไม่รู้จัก ไม่ส่ง
      return {
        ...i,
        category: guessed || "อื่นๆ",
        date: localDate(),
        auto_category: !guessed && i.type === "expense",
      };
    };

    let items = null;
    // แยกในเครื่องได้ทุกบรรทัด → บันทึกเลย; มีบรรทัดอ่านไม่ออกค่อยรอ LLM แยกให้
    // LLM รู้จักแค่รายจ่าย → บรรทัดรายรับ ("+" หรือ "เงินเดือน") แยกในเครื่องเสมอ
    const allParsed = local.invalid.length === 0 && local.items.length > 0;
    if (expenseText && !allParsed) {
      setToast(null);
      step("quick", "🤖 กำลังแยกรายการและเลือกหมวด...", "วิเคราะห์");
      const ai = await parseQuickText(expenseText);
      const income = parseQuickLines(lines.filter(isIncomeLine).join("\n"));
      if (ai.success && ai.items.length > 0 && income.invalid.length === 0) {
        items = [
          ...ai.items.map((i) => ({ ...i, type: "expense", date: localDate() })),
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

  const handleRepeat = (r) => {
    if (isLoading) return;
    save(
      [{ amount: r.amount, note: r.note, type: r.type, category: r.category, date: localDate() }],
      `"${r.note}"`,
      {},
      "quick",
    );
  };

  const iconOf = (name) => categories.find((c) => c.name === name)?.icon || "🏷️";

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
    date === localDate() ? "วันนี้" : date === localDate(addDays(new Date(), -1)) ? "เมื่อวาน" : date;

  // ชื่อจาก LINE — ทักทายที่หัวหน้า ไม่มีชื่อ (เช่น ออฟไลน์ครั้งแรก) ก็ทักแบบไม่มีชื่อ
  const userName = useWebAuthStore((s) => s.user?.name?.trim());
  const hello = greeting();

  return (
    <div className="min-h-screen text-ink">
      <main className="px-4 sm:px-7 py-6 sm:py-7 pb-32 max-w-2xl">
        <p className="text-sm text-ink-mute mb-1 truncate">
          {hello.text}
          {userName && ` คุณ${userName}`} <span aria-hidden="true">{hello.emoji}</span>
        </p>
        <div className="flex justify-between items-baseline mb-5">
          <h1 className="text-2xl font-extrabold tracking-tight">จดรายการ</h1>
          <span className="text-sm text-ink-mute">
            วันนี้ · {new Date().toLocaleDateString("th-TH", { day: "numeric", month: "short" })}
          </span>
        </div>

        <InstallBanner />

        <ScanJobs
          jobs={scanJobs.filter((job) => job.id !== waitingJobId && job.id !== scan?.jobId)}
          onOpen={openScanJob}
          onDiscard={deleteScanJob}
        />

        {/* สแกนสลิป/ใบเสร็จ — ปุ่มกล้อง (capture) แยกจากปุ่มเลือกรูป; จดไปแล้วย่อเหลือแค่ปุ่ม */}
        <section
          aria-labelledby="scan-h"
          className={`mb-4 ${scanning ? "opacity-60 pointer-events-none" : ""} ${
            justSaved.length > 0 ? "" : "bg-canvas-night text-white rounded-panel p-5 space-y-4"
          }`}
        >
          {justSaved.length === 0 && (
            <div className="flex gap-3.5 items-center">
              <div className="size-14 shrink-0 rounded-panel bg-primary text-on-primary flex items-center justify-center">
                <ScanLine size={28} aria-hidden="true" />
              </div>
              <div>
                <h2 id="scan-h" className="text-xl font-extrabold">สแกนสลิป / ใบเสร็จ</h2>
                <p className="text-sm text-hairline-strong mt-1 leading-relaxed">
                  ถ่ายหรือเลือกรูป AI แยกรายการ ยอด และหมวดให้ ตรวจก่อนบันทึก
                </p>
              </div>
            </div>
          )}
          {justSaved.length > 0 && <h2 id="scan-h" className="sr-only">สแกนสลิป / ใบเสร็จ</h2>}
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { label: scanning ? "กำลังอ่านรูป..." : "ถ่ายรูป", capture: "environment" },
              { label: "เลือกจากรูป" },
            ].map((b, idx) => (
              <label
                key={b.label}
                className={`min-h-13 rounded-card font-bold text-[15px] flex items-center justify-center gap-2 cursor-pointer focus-within:ring-2 focus-within:ring-primary ${
                  idx === 0
                    ? justSaved.length > 0
                      ? "bg-canvas-night text-white"
                      : "bg-primary text-on-primary"
                    : justSaved.length > 0
                      ? "bg-white border border-hairline text-ink"
                      : "border border-ink-mute text-white"
                }`}
              >
                {idx === 0 && scanning ? (
                  <Loader2 size={20} className="animate-spin" aria-hidden="true" />
                ) : idx === 0 ? (
                  <Camera size={20} aria-hidden="true" className={justSaved.length > 0 ? "text-primary" : ""} />
                ) : (
                  <ImageIcon size={20} aria-hidden="true" />
                )}
                {b.label}
                <input
                  type="file"
                  accept="image/*"
                  capture={b.capture}
                  className="sr-only"
                  disabled={scanning}
                  onChange={(e) => {
                    handleScan(e.target.files[0]);
                    e.target.value = ""; // เลือกรูปเดิมซ้ำได้
                  }}
                />
              </label>
            ))}
          </div>
          {justSaved.length === 0 && (
            <p className="text-xs text-ink-faint flex items-center gap-1.5">
              <Share2 size={14} aria-hidden="true" /> แชร์สลิปจากแอปธนาคารเข้า JodNid ได้เลย
            </p>
          )}
        </section>
        {scan && (
          <ScanReview
            key={scan.attachment_id}
            scan={scan}
            categories={categories}
            today={localDate()}
            saving={busy?.source === "review"}
            error={pageError}
            onSave={handleScanSave}
            onCancel={cancelScan}
          />
        )}
        {!scan && pageError && <p role="alert" className="text-sm text-red-600 mb-4">⚠️ {pageError}</p>}
        {pendingCount > 0 && (
          <p role="status" className="text-sm text-amber-800 bg-amber-50 rounded-xl px-3 py-2 mb-4">
            📡 รอส่ง {pendingCount} ชุด — จะส่งให้เองเมื่อต่อเน็ต
          </p>
        )}

        {/* พิมพ์เร็ว: พิมพ์หลายบรรทัดได้ */}
        <form
          onSubmit={handleQuickSubmit}
          className="bg-white border border-hairline rounded-panel p-5 mb-4 space-y-3"
        >
          <label htmlFor="quick" className="flex items-center gap-2 font-extrabold">
            <Zap size={18} className="text-primary-ink" aria-hidden="true" /> พิมพ์เร็ว
          </label>
          <div className="border-2 border-primary rounded-card overflow-hidden">
            <textarea
              id="quick"
              rows={justSaved.length > 0 ? 1 : 2}
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              onKeyDown={(e) => {
                // Enter = บันทึก, Shift+Enter = ขึ้นบรรทัดใหม่
                if (!isTouch && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleQuickSubmit();
                }
              }}
              placeholder={justSaved.length > 0 ? "จดรายการถัดไป..." : "ค่าข้าว 60"}
              enterKeyHint={isTouch ? "enter" : "send"}
              className="block w-full px-3.5 py-3 text-xl font-semibold placeholder:text-ink-faint outline-none resize-none field-sizing-content min-h-14 max-h-40"
            />
            <div className="flex justify-between items-center gap-2 pl-3.5 pr-2 py-2 bg-primary-soft">
              <span className="text-xs text-ink-mute">
                {isTouch ? "กดบันทึกได้เลย" : "Enter บันทึกทันที · Shift+Enter ขึ้นบรรทัดใหม่"}
              </span>
              <button
                type="submit"
                disabled={isLoading || !quickText.trim()}
                className="min-h-11 px-5 rounded-control bg-primary text-on-primary font-bold text-[15px] disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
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
          </div>
          {recent.length > 0 && justSaved.length === 0 && (
            <>
              <p id="repeat-label" className="text-xs font-semibold text-ink-mute">แตะเพื่อจดซ้ำ</p>
              <div role="group" aria-labelledby="repeat-label" className="flex flex-wrap gap-2">
                {recent.map((r) => (
                  <button
                    key={r.note}
                    type="button"
                    disabled={isLoading}
                    onClick={() => handleRepeat(r)}
                    className="min-h-11 px-3.5 rounded-full border border-hairline bg-canvas-soft text-sm text-ink-secondary hover:bg-primary-soft disabled:opacity-50"
                  >
                    {r.type === "income" ? "+" : ""}
                    {r.note} {r.amount.toLocaleString("th-TH")}
                  </button>
                ))}
              </div>
            </>
          )}
          {justSaved.length === 0 && (
            <p className="text-xs text-ink-mute leading-relaxed">
              หลายรายการ: "ข้าว 60 น้ำ 15" หรือขึ้นบรรทัดใหม่ · รายรับขึ้นต้นด้วย + เช่น "+25000 เงินเดือน"
            </p>
          )}
        </form>

        {justSaved.length > 0 && (
          <section aria-labelledby="recent-h" className="mb-4">
            <h2 id="recent-h" className="text-sm font-bold text-ink-mute mb-2">เพิ่งจด</h2>
            <ul className="bg-white border border-hairline rounded-panel px-4 divide-y divide-hairline">
              {justSaved.map((i, idx) => (
                <li
                  key={`${i.batch}-${idx}`}
                  className={`flex items-center gap-3 py-3.5 transition-colors ${
                    i.ai === "fresh" ? "bg-primary-soft -mx-4 px-4" : ""
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold truncate">{i.note}</p>
                    {i.ai === "pending" ? (
                      <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 rounded-full px-2.5 py-0.5">
                        <span className="size-1.5 rounded-full bg-amber-600 animate-pulse" aria-hidden="true" />
                        🤖 AI กำลังจัดหมวด...
                      </p>
                    ) : i.ai === "fresh" ? (
                      <p
                        role="status"
                        className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-primary-ink bg-white border border-primary-soft-strong rounded-full px-2.5 py-0.5"
                      >
                        ✨ AI จัดเป็น {iconOf(i.category)} {i.category}
                      </p>
                    ) : i.ai === "failed" ? (
                      <p className="text-xs text-ink-mute mt-0.5">
                        🏷️ อื่นๆ · AI ไม่แน่ใจ{" "}
                        <button
                          type="button"
                          onClick={() => navigate("/")}
                          className="min-h-11 -my-3 px-1 font-bold text-primary-ink"
                        >
                          แก้หมวด
                        </button>
                      </p>
                    ) : (
                      <p className="text-xs text-ink-mute mt-0.5">
                        {iconOf(i.category)} {i.category}
                      </p>
                    )}
                  </div>
                  <span className={`font-bold ${i.type === "income" ? "text-primary-ink" : ""}`}>
                    {i.type === "income" ? "+" : ""}
                    {money(i.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ฟอร์มละเอียด: พับไว้ — ทางหลักคือสแกนกับพิมพ์เร็ว */}
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          aria-expanded={showForm}
          aria-controls="detail-form"
          className="w-full min-h-11 px-1 flex justify-between items-center text-sm font-semibold text-ink-secondary border-b border-hairline"
        >
          กรอกเองแบบละเอียด (เลือกหมวด / วันที่)
          <ChevronDown
            size={18}
            aria-hidden="true"
            className={`text-ink-mute transition ${showForm ? "rotate-180" : ""}`}
          />
        </button>
        {showForm && (
        <form id="detail-form" onSubmit={handleFormSubmit} className="bg-white p-5 sm:p-6 rounded-card space-y-5 mt-3">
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
                if (guessed && categories.some((c) => c.name === guessed)) pickCategory(guessed);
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
                    pickCategory(cat.name);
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
                  <button type="button" onClick={() => setDate(localDate())} className={chip(date === localDate())}>
                    วันนี้
                  </button>
                  <button type="button" onClick={() => setDate(localDate(addDays(new Date(), -1)))} className={chip(date === localDate(addDays(new Date(), -1)))}>
                    เมื่อวาน
                  </button>
                  <DateField
                    value={date}
                    max={localDate()}
                    onChange={setDate}
                    className="flex-1 min-w-40 min-h-11 px-3 border border-hairline-strong rounded-full text-sm"
                    aria-label="เลือกวันที่อื่น"
                    required
                  />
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
        )}

        <button
          type="button"
          onClick={() => navigate("/")}
          className="mt-4 min-h-11 text-sm font-semibold text-primary-ink"
        >
          ดูรายการทั้งหมด →
        </button>
      </main>

      {busy && (
        <BusyStatus
          text={busy.text}
          startedAt={busy.startedAt}
          hint={
            busy.source === "scan" && waitingJobId
              ? "ปิดแอปหรือไปหน้าอื่นได้ อ่านเสร็จแล้วผลจะรออยู่ที่หน้านี้ (และแจ้งเตือน ถ้าเปิดไว้)"
              : null
          }
        />
      )}
      {!busy && toast && (
        <div
          role="status"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-5 left-1/2 -translate-x-1/2 z-30 bg-canvas-night text-white rounded-card pl-4 pr-2 py-2 flex items-center justify-between gap-3 shadow-overlay text-sm w-[calc(100%-2rem)] max-w-sm"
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
