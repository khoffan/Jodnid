import { useState } from "react";
import { useNavigate } from "react-router";
import { Bell } from "lucide-react";
import { ICON_OPTIONS, budgetEntries, useOnboarding } from "../hooks/useOnboarding";

// ---------------------------------------------------------------------------
// หน้าตั้งค่าเริ่มต้นบนมือถือ: stepper ทีละขั้น + footer ติดล่างจอ (จอคอมใช้ WebOnboarding)
// logic ทั้งหมดอยู่ใน useOnboarding — ไฟล์นี้มีแต่หน้าจอ
// ---------------------------------------------------------------------------
const STEP = { BUDGET: 0, CATEGORIES: 1, REVIEW: 2 };
const STEP_LABELS = ["ตั้งงบประมาณ", "หมวดหมู่", "ตรวจสอบ"];
const STEP_ICONS = ["💰", "🏷️", "✅"];

export const MobileOnboarding = ({ userId }) => {
  const navigate = useNavigate();
  const onboarding = useOnboarding(userId);
  const {
    setupBudgetOnly,
    categories,
    budgets,
    loading,
    setBudget,
    hasBudget,
    newCategory,
    setNewCategory,
    addingCategory,
    addCategoryError,
    addCategorySuccess,
    addCategory,
    saveResults,
    saving,
    saved,
    confirmError,
    setConfirmError,
    confirm,
  } = onboarding;

  // "strict" = ต้องครบทุกขั้นตอนก่อนยืนยัน, "quick" = แค่ตั้งงบก็ยืนยันได้เลย
  const [mode, setMode] = useState("strict");
  const [step, setStep] = useState(STEP.BUDGET);
  const [visited, setVisited] = useState(new Set([STEP.BUDGET]));

  const activeStepLabels = setupBudgetOnly ? [STEP_LABELS[STEP.BUDGET]] : STEP_LABELS;
  const activeStepIcons = setupBudgetOnly ? [STEP_ICONS[STEP.BUDGET]] : STEP_ICONS;

  const canConfirm = setupBudgetOnly
    ? hasBudget
    : mode === "quick"
      ? hasBudget
      : hasBudget && visited.has(STEP.CATEGORIES) && visited.has(STEP.REVIEW);

  const isFinalStep = setupBudgetOnly || step === STEP.REVIEW;

  const goTo = (s) => {
    setStep(s);
    setVisited((prev) => new Set([...prev, s]));
  };

  return (
    <div className="w-full max-w-lg mx-auto px-4">
      {/* ผู้ใช้เก่าเข้ามาแก้งบจากแท็บ "เพิ่มเติม" — หน้านี้ไม่มีแถบเมนูล่าง ต้องมีทางออก */}
      {setupBudgetOnly && (
        <button
          type="button"
          onClick={() => navigate("/account")}
          className="-ml-2 mb-2 min-h-11 px-2 text-sm font-semibold text-gray-500"
        >
          ← กลับ
        </button>
      )}
      {/* ── Header & mode toggle ── */}
      <div className="flex items-start justify-between gap-3 mb-5 mt-2">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-ink">
            {setupBudgetOnly ? "ตั้งงบประมาณ" : "ตั้งค่าเริ่มต้น"}
          </h1>
          <p className="text-ink-mute text-sm mt-1">
            {setupBudgetOnly
              ? `งบรายเดือนของ${new Date().toLocaleDateString("th-TH", { month: "long" })} แก้แล้วกดบันทึก`
              : "ตั้งงบประมาณและหมวดหมู่ของคุณ"}
          </p>
        </div>
        {!setupBudgetOnly && (
          <div className="flex items-center bg-gray-100 rounded-full p-1 gap-1">
            <button
              onClick={() => setMode("quick")}
              className={`whitespace-nowrap min-h-9 px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                mode === "quick" ? "bg-white text-primary-ink shadow-sm" : "text-gray-500"
              }`}
            >
              ⚡ ด่วน
            </button>
            <button
              onClick={() => setMode("strict")}
              className={`whitespace-nowrap min-h-9 px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                mode === "strict" ? "bg-white text-ink shadow-sm" : "text-gray-500"
              }`}
            >
              📋 ครบถ้วน
            </button>
          </div>
        )}
      </div>

      {/* ── Mode hint ── */}
      {!setupBudgetOnly && (
        <div
          className={`mb-5 px-4 py-2.5 rounded-2xl text-xs font-medium flex items-center gap-2 ${
            mode === "strict" ? "bg-canvas-soft text-ink-secondary" : "bg-primary-soft text-primary-ink"
          }`}
        >
          {mode === "strict" ? (
            <>📋 โหมดครบถ้วน — ต้องทำครบทุกขั้นตอนก่อนกดยืนยัน</>
          ) : (
            <>⚡ โหมดด่วน — ตั้งงบเสร็จแล้วกดยืนยันได้เลย</>
          )}
        </div>
      )}

      {/* ── Stepper (ผู้ใช้เก่ามีขั้นเดียว ไม่ต้องแสดง) ── */}
      <div className={`${setupBudgetOnly ? "hidden" : "flex"} items-center mb-8`}>
        {activeStepLabels.map((label, i) => (
          <div key={i} className="flex items-center flex-1 last:flex-none">
            <button
              onClick={() => visited.has(i) && goTo(i)}
              className="flex flex-col items-center gap-1"
            >
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center text-lg font-bold transition-all ${
                  step === i
                    ? "bg-primary text-on-primary shadow-lg scale-110"
                    : visited.has(i)
                      ? "bg-primary-soft-strong text-primary-ink"
                      : "bg-gray-100 text-gray-400"
                }`}
              >
                {visited.has(i) && step !== i ? "✓" : activeStepIcons[i]}
              </div>
              <span
                className={`text-xs font-medium ${step === i ? "text-primary-ink" : "text-gray-400"}`}
              >
                {label}
              </span>
            </button>
            {i < activeStepLabels.length - 1 && (
              <div
                className={`flex-1 h-0.5 mx-2 mb-5 transition-colors ${
                  visited.has(i + 1) ? "bg-primary/40" : "bg-gray-200"
                }`}
              />
            )}
          </div>
        ))}
      </div>

      {/* ── Step content ── */}
      <div className="pb-32">
        {step === STEP.BUDGET && (
          <SetBudgetStep
            categories={categories}
            budgets={budgets}
            loading={loading}
            onInputChange={setBudget}
            showTitle={!setupBudgetOnly}
          />
        )}
        {!setupBudgetOnly && step === STEP.CATEGORIES && (
          <CategoriesStep
            categories={categories}
            newCatName={newCategory.name}
            newCatIcon={newCategory.icon}
            newCatParentId={newCategory.parentId}
            addingCat={addingCategory}
            addCatError={addCategoryError}
            addCatSuccess={addCategorySuccess}
            onNameChange={(name) => setNewCategory((c) => ({ ...c, name }))}
            onIconChange={(icon) => setNewCategory((c) => ({ ...c, icon }))}
            onParentChange={(parentId) => setNewCategory((c) => ({ ...c, parentId }))}
            onAdd={addCategory}
          />
        )}
        {!setupBudgetOnly && step === STEP.REVIEW && (
          <ReviewStep
            categories={categories}
            budgets={budgets}
            saveResults={saveResults}
            saved={saved}
          />
        )}
      </div>

      {/* ── Fixed footer nav ── */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] z-10">
        <div className="max-w-lg mx-auto space-y-2">
          {step === STEP.BUDGET && (
            <p className="flex justify-between text-sm">
              <span className="text-ink-mute">รวมงบต่อเดือน</span>
              <span className="font-bold text-ink">
                ฿{budgetEntries(budgets).reduce((sum, [, v]) => sum + parseFloat(v), 0).toLocaleString("th-TH")}
              </span>
            </p>
          )}
          {/* Quick-mode skip link */}
          {!setupBudgetOnly && mode === "quick" && step === STEP.BUDGET && hasBudget && (
            <div className="text-center">
              <button
                onClick={() => goTo(STEP.REVIEW)}
                className="text-sm text-primary-ink underline underline-offset-2"
              >
                ข้ามไปตรวจสอบ & ยืนยันเลย →
              </button>
            </div>
          )}

          <div className="flex gap-3">
            {!setupBudgetOnly && step > 0 && (
              <button
                onClick={() => goTo(step - 1)}
                className="flex-1 py-3.5 rounded-2xl font-medium border border-gray-200 text-gray-600 hover:bg-gray-50 transition-all"
              >
                ← ย้อนกลับ
              </button>
            )}

            {!isFinalStep ? (
              <button
                onClick={() => {
                  if (step === STEP.BUDGET && !hasBudget) {
                    setConfirmError("⚠️ กรุณาระบุงบประมาณอย่างน้อย 1 หมวดหมู่ก่อน");
                    return;
                  }
                  goTo(step + 1);
                }}
                className="flex-1 min-h-12 py-3 rounded-2xl font-bold bg-primary hover:bg-primary-deep text-on-primary transition-all active:scale-95"
              >
                ถัดไป →
              </button>
            ) : (
              <button
                onClick={confirm}
                disabled={!canConfirm || saving || saved}
                className={`flex-1 min-h-12 py-3 rounded-2xl font-bold transition-all text-lg ${
                  !canConfirm || saving || saved
                    ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                    : "bg-primary hover:bg-primary-deep text-on-primary active:scale-95"
                }`}
              >
                {saving
                  ? "กำลังบันทึก..."
                  : saved
                    ? "✅ บันทึกแล้ว!"
                    : setupBudgetOnly
                      ? "บันทึกงบ"
                      : "ยืนยัน & เริ่มเลย!"}
              </button>
            )}
          </div>

          {confirmError && (
            <p role="alert" className="text-sm text-center text-red-600">
              {confirmError}
            </p>
          )}

          {/* strict-mode checklist hint on review step */}
          {!setupBudgetOnly && mode === "strict" && step === STEP.REVIEW && !canConfirm && (
            <p className="text-xs text-center text-amber-600">
              {!hasBudget && "⚠️ ยังไม่ได้ตั้งงบ "}
              {!visited.has(STEP.CATEGORIES) && "⚠️ ยังไม่ได้เข้าขั้นตอนหมวดหมู่ "}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Step 1 — Set Budget
// ---------------------------------------------------------------------------
const SetBudgetStep = ({ categories, budgets, loading, onInputChange, showTitle }) => (
  <div>
    {showTitle && (
      <div className="mb-4">
        <h2 className="text-xl font-bold text-ink">ตั้งงบประมาณ</h2>
        <p className="text-sm text-ink-mute mt-1">
          ใส่งบต่อเดือนของหมวดที่ต้องการ หมวดที่ไม่ต้องการคุมงบปล่อยว่างได้
        </p>
      </div>
    )}

    {loading ? (
      <div className="space-y-2">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="animate-pulse h-16 bg-gray-100 rounded-card" />
        ))}
      </div>
    ) : (
      <div className="space-y-4">
        <ul className="bg-white border border-hairline rounded-panel divide-y divide-hairline">
          {categories.map((cat) => {
            const id = `budget-${cat.id}`;
            const filled = parseFloat(budgets[cat.id]) > 0;
            return (
              <li key={cat.id} className="flex items-center gap-3 px-3 py-2.5">
                <span
                  className="size-10 shrink-0 rounded-card bg-[#f5f5f5] flex items-center justify-center text-lg"
                  aria-hidden="true"
                >
                  {cat.icon}
                </span>
                <label htmlFor={id} className="flex-1 min-w-0 text-[15px] leading-snug font-semibold text-ink">
                  {cat.name}
                </label>
                <div
                  className={`flex items-center w-28 shrink-0 min-h-11 px-3 rounded-card border focus-within:ring-2 focus-within:ring-primary ${
                    filled ? "border-primary-soft-strong bg-primary-soft" : "border-hairline-strong bg-white"
                  }`}
                >
                  <span className="text-sm text-ink-mute" aria-hidden="true">
                    ฿
                  </span>
                  <input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={budgets[cat.id] ?? ""}
                    onChange={(e) => onInputChange(cat.id, e.target.value)}
                    placeholder="ไม่ตั้ง"
                    aria-label={`งบ${cat.name}ต่อเดือน (บาท)`}
                    className="w-full min-w-0 text-right text-base font-bold bg-transparent focus:outline-none placeholder:font-normal placeholder:text-ink-faint"
                  />
                </div>
              </li>
            );
          })}
        </ul>

        <div className="bg-primary-soft p-3.5 rounded-card flex items-start gap-3">
          <Bell size={18} className="mt-0.5 shrink-0 text-primary-ink" aria-hidden="true" />
          <p className="text-sm text-primary-ink">
            จดนิดจะแจ้งเตือนเมื่อใช้เงินในแต่ละหมวดใกล้ครบงบที่ตั้งไว้
          </p>
        </div>
      </div>
    )}
  </div>
);

// ---------------------------------------------------------------------------
// Step 2 — Categories
// ---------------------------------------------------------------------------
const CategoriesStep = ({
  categories,
  newCatName,
  newCatIcon,
  newCatParentId,
  addingCat,
  addCatError,
  addCatSuccess,
  onNameChange,
  onIconChange,
  onParentChange,
  onAdd,
}) => (
  <div>
    <div className="mb-5">
      <h2 className="text-xl font-bold text-gray-800">🏷️ จัดการหมวดหมู่</h2>
      <p className="text-sm text-gray-500 mt-1">
        ดูหมวดหมู่ที่มีอยู่ หรือเพิ่มหมวดหมู่ใหม่ของคุณเอง
      </p>
    </div>

    {/* Existing categories grid */}
    <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 mb-6">
      {categories.map((cat) => (
        <div key={cat.id} className="bg-gray-50 rounded-2xl p-3 flex flex-col items-center gap-1.5">
          <span className="text-2xl">{cat.icon}</span>
          <span className="text-xs font-medium text-gray-600 text-center leading-tight">
            {cat.name}
          </span>
        </div>
      ))}
    </div>

    {/* Add custom category */}
    <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-gray-700 mb-4">➕ เพิ่มหมวดหมู่ใหม่</h3>

      {/* Icon picker */}
      <p className="text-xs text-gray-400 mb-2">เลือกไอคอน</p>
      <div className="flex flex-wrap gap-2 mb-4">
        {ICON_OPTIONS.map((icon) => (
          <button
            key={icon}
            onClick={() => onIconChange(icon)}
            className={`w-9 h-9 rounded-xl text-xl flex items-center justify-center transition-all ${
              newCatIcon === icon
                ? "bg-primary-soft-strong ring-2 ring-primary"
                : "bg-gray-50 hover:bg-gray-100"
            }`}
          >
            {icon}
          </button>
        ))}
      </div>

      <input
        type="text"
        value={newCatName}
        onChange={(e) => onNameChange(e.target.value)}
        placeholder="ชื่อหมวดหมู่ เช่น ค่าเช่า"
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-primary/40"
      />

      <select
        value={newCatParentId ?? ""}
        onChange={(e) => onParentChange(e.target.value ? parseInt(e.target.value) : null)}
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-primary/40 bg-white"
      >
        <option value="">— หมวดหมู่หลัก (ไม่มีหมวดแม่) —</option>
        {categories.map((cat) => (
          <option key={cat.id} value={cat.id}>
            {cat.icon} {cat.name}
          </option>
        ))}
      </select>

      {addCatError && <p className="text-xs text-red-500 mb-3">{addCatError}</p>}
      {addCatSuccess && <p className="text-xs text-primary-ink mb-3">{addCatSuccess}</p>}

      <button
        onClick={onAdd}
        disabled={addingCat}
        className="w-full py-2.5 rounded-xl bg-primary hover:bg-primary-deep text-on-primary font-medium text-sm transition-all active:scale-95 disabled:bg-gray-300"
      >
        {addingCat ? "กำลังเพิ่ม..." : `${newCatIcon} เพิ่มหมวดหมู่`}
      </button>
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Step 3 — Review & Confirm
// ---------------------------------------------------------------------------
const ReviewStep = ({ categories, budgets, saveResults, saved }) => {
  const entries = budgetEntries(budgets);
  const catMap = Object.fromEntries(categories.map((c) => [String(c.id), c]));
  const total = entries.reduce((sum, [, v]) => sum + parseFloat(v), 0);

  return (
    <div>
      <div className="mb-5">
        <h2 className="text-xl font-bold text-gray-800">✅ ตรวจสอบก่อนยืนยัน</h2>
        <p className="text-sm text-gray-500 mt-1">สรุปงบประมาณที่คุณตั้งไว้</p>
      </div>

      {entries.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <span className="text-5xl block mb-3">😅</span>
          <p className="text-sm">ยังไม่ได้ตั้งงบประมาณ</p>
          <p className="text-xs mt-1">กลับไปขั้นตอนแรกแล้วใส่ตัวเลขก่อนนะ</p>
        </div>
      ) : (
        <>
          <div className="space-y-3 mb-5">
            {entries.map(([catId, amount]) => {
              const cat = catMap[catId];
              const result = saveResults[catId];
              return (
                <div
                  key={catId}
                  className="flex items-center justify-between bg-gray-50 rounded-2xl px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{cat?.icon ?? "📦"}</span>
                    <div>
                      <p className="font-semibold text-gray-800 text-sm">{cat?.name ?? catId}</p>
                      <p className="text-xs text-gray-400">
                        {parseFloat(amount).toLocaleString("th-TH")} บาท / เดือน
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    {result ? (
                      result.success ? (
                        <span className="text-primary-ink font-bold">✅</span>
                      ) : (
                        <span className="text-red-400 text-xs">❌ {result.message}</span>
                      )
                    ) : (
                      <span className="text-gray-300 text-sm">—</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Total */}
          <div className="bg-primary-soft rounded-2xl px-4 py-3.5 flex justify-between items-center mb-4">
            <span className="font-semibold text-gray-700">รวมงบทั้งหมด</span>
            <span className="text-xl font-bold text-primary-ink">
              {total.toLocaleString("th-TH")} บาท
            </span>
          </div>

          {!saved && (
            <div className="bg-amber-50 rounded-2xl p-4 flex items-start gap-3">
              <span className="text-xl">⚠️</span>
              <p className="text-sm text-amber-700">
                กด &ldquo;ยืนยัน & เริ่มเลย!&rdquo; ด้านล่างเพื่อบันทึกงบประมาณ
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
};
