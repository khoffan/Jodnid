import { Bell, ChevronDown, Plus } from "lucide-react";
import { ICON_OPTIONS, budgetEntries, useOnboarding } from "../hooks/useOnboarding";

// ---------------------------------------------------------------------------
// หน้าตั้งค่าเริ่มต้น / ตั้งงบ สาย web (จอคอม): เห็นทุกอย่างในหน้าเดียว ไม่มี stepper
// ซ้าย = รายการกรอกงบ (หน้าตาเดียวกับ MobileOnboarding) + พับ "เพิ่มหมวดหมู่ใหม่" ไว้ใต้รายการ
// ขวา = สรุปยอด + ปุ่มบันทึก (ติดขอบบนเวลาเลื่อน)
// logic ทั้งหมดอยู่ใน useOnboarding — ไฟล์นี้มีแต่หน้าจอ
// ---------------------------------------------------------------------------
const money = (value) => Number(value || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });

const card = "bg-white rounded-panel border border-hairline";
const field =
  "w-full min-h-11 px-3 bg-white border border-hairline-strong rounded-card text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary";

const BudgetList = ({ onboarding }) => {
  const { categories, budgets, loading, setBudget } = onboarding;

  if (loading) {
    return (
      <div className={`${card} p-3 space-y-2`}>
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="animate-pulse h-14 bg-gray-100 rounded-card" />
        ))}
      </div>
    );
  }

  return (
    <ul className={`${card} divide-y divide-hairline`}>
      {categories.map((cat) => {
        const id = `budget-${cat.id}`;
        const filled = parseFloat(budgets[cat.id]) > 0;
        return (
          <li key={cat.id} className="flex items-center gap-4 px-5 py-3">
            <span
              className="size-10 shrink-0 rounded-card bg-[#f5f5f5] flex items-center justify-center text-lg"
              aria-hidden="true"
            >
              {cat.icon}
            </span>
            <label htmlFor={id} className="flex-1 min-w-0 text-[15px] font-semibold text-ink">
              {cat.name}
            </label>
            <div
              className={`flex items-center w-40 shrink-0 min-h-11 px-3 rounded-card border focus-within:ring-2 focus-within:ring-primary ${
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
                onChange={(e) => setBudget(cat.id, e.target.value)}
                placeholder="ไม่ตั้ง"
                aria-label={`งบ${cat.name}ต่อเดือน (บาท)`}
                className="w-full min-w-0 text-right text-base font-bold bg-transparent text-ink focus:outline-none placeholder:font-normal placeholder:text-ink-faint"
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
};

const AddCategory = ({ onboarding }) => {
  const {
    categories,
    newCategory,
    setNewCategory,
    addingCategory,
    addCategoryError,
    addCategorySuccess,
    addCategory,
    setupBudgetOnly,
  } = onboarding;

  return (
    // ผู้ใช้ใหม่เปิดไว้ให้เห็นเลย ผู้ใช้เก่าที่มาแก้งบพับไว้ — ส่วนใหญ่แค่ปรับตัวเลข
    <details open={!setupBudgetOnly} className={`${card} group`}>
      <summary className="flex items-center justify-between gap-3 px-5 min-h-14 cursor-pointer list-none select-none">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Plus size={18} className="text-primary-ink" aria-hidden="true" />
          เพิ่มหมวดหมู่ใหม่
        </span>
        <ChevronDown
          size={18}
          className="text-ink-mute transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>

      <div className="border-t border-hairline px-5 py-4 space-y-3">
        <div className="grid grid-cols-8 sm:grid-cols-16 gap-1.5" role="group" aria-label="ไอคอน">
          {ICON_OPTIONS.map((icon) => (
            <button
              key={icon}
              type="button"
              aria-label={`เลือกไอคอน ${icon}`}
              aria-pressed={newCategory.icon === icon}
              onClick={() => setNewCategory((c) => ({ ...c, icon }))}
              className={`aspect-square rounded-card text-lg flex items-center justify-center transition ${
                newCategory.icon === icon
                  ? "bg-primary-soft ring-2 ring-primary"
                  : "bg-[#f5f5f5] hover:bg-gray-100"
              }`}
            >
              {icon}
            </button>
          ))}
        </div>
        <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2">
          <input
            className={field}
            aria-label="ชื่อหมวดหมู่ใหม่"
            value={newCategory.name}
            onChange={(e) => setNewCategory((c) => ({ ...c, name: e.target.value }))}
            placeholder="ชื่อหมวดหมู่ เช่น ค่าเช่า"
          />
          <select
            className={field}
            aria-label="หมวดแม่ของหมวดใหม่"
            value={newCategory.parentId ?? ""}
            onChange={(e) =>
              setNewCategory((c) => ({
                ...c,
                parentId: e.target.value ? parseInt(e.target.value) : null,
              }))
            }
          >
            <option value="">หมวดหมู่หลัก (ไม่มีหมวดแม่)</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                อยู่ใต้ {cat.icon} {cat.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={addCategory}
            disabled={addingCategory}
            className="min-h-11 px-4 whitespace-nowrap rounded-card border border-primary text-primary-ink font-semibold text-sm hover:bg-primary-soft transition disabled:opacity-50"
          >
            {addingCategory ? "กำลังเพิ่ม..." : `${newCategory.icon} เพิ่ม`}
          </button>
        </div>
        {addCategoryError && (
          <p role="alert" className="text-sm text-red-600">
            ⚠️ {addCategoryError}
          </p>
        )}
        {addCategorySuccess && <p className="text-sm text-primary-ink">✅ {addCategorySuccess}</p>}
      </div>
    </details>
  );
};

const SummaryPanel = ({ onboarding }) => {
  const {
    categories,
    budgets,
    hasBudget,
    saveResults,
    saving,
    saved,
    confirmError,
    confirm,
    setupBudgetOnly,
  } = onboarding;
  const entries = budgetEntries(budgets);
  const catMap = Object.fromEntries(categories.map((c) => [String(c.id), c]));
  const total = entries.reduce((sum, [, value]) => sum + parseFloat(value), 0);

  return (
    <aside className="space-y-4">
      <div className={`${card} p-5`}>
        <p className="text-sm text-ink-mute">รวมงบต่อเดือน</p>
        <p className="text-3xl font-bold text-ink tracking-tight mt-1">฿{money(total)}</p>
        <p className="text-sm text-ink-mute mt-1">
          {entries.length > 0 ? `ตั้งงบ ${entries.length} หมวด` : "ยังไม่ได้ตั้งงบหมวดไหน"}
        </p>

        {entries.length > 0 && (
          <ul className="mt-4 pt-4 border-t border-hairline space-y-2 max-h-72 overflow-y-auto">
            {entries.map(([categoryId, amount]) => {
              const cat = catMap[categoryId];
              const result = saveResults[categoryId];
              return (
                <li key={categoryId} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-ink truncate">
                    {cat?.icon} {cat?.name ?? categoryId}
                  </span>
                  <span className="font-semibold text-ink whitespace-nowrap">
                    ฿{money(amount)}
                    {result && (result.success ? " ✅" : " ❌")}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {confirmError && (
          <p role="alert" className="text-sm text-red-600 mt-4">
            {confirmError}
          </p>
        )}

        <button
          type="button"
          onClick={confirm}
          disabled={!hasBudget || saving || saved}
          className="w-full min-h-12 mt-5 rounded-card font-bold text-on-primary bg-primary hover:bg-primary-deep transition disabled:bg-gray-200 disabled:text-gray-400"
        >
          {saving
            ? "กำลังบันทึก..."
            : saved
              ? "✅ บันทึกแล้ว"
              : setupBudgetOnly
                ? "บันทึกงบ"
                : "ยืนยัน & เริ่มใช้งาน"}
        </button>
      </div>

      <div className="bg-primary-soft p-4 rounded-card flex items-start gap-3">
        <Bell size={18} className="mt-0.5 shrink-0 text-primary-ink" aria-hidden="true" />
        <p className="text-sm text-primary-ink">
          จดนิดจะแจ้งเตือนเมื่อใช้เงินในแต่ละหมวดใกล้ครบงบที่ตั้งไว้
        </p>
      </div>
    </aside>
  );
};

export const WebOnboarding = ({ userId }) => {
  const onboarding = useOnboarding(userId);
  const month = new Date().toLocaleDateString("th-TH", { month: "long" });

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-ink tracking-tight">
          {onboarding.setupBudgetOnly ? "ตั้งงบประมาณ" : "ตั้งค่าเริ่มต้น"}
        </h1>
        <p className="text-sm text-ink-mute mt-1">
          {onboarding.setupBudgetOnly
            ? `งบรายเดือนของ${month} แก้ตัวเลขแล้วกดบันทึก หมวดที่ไม่ต้องการคุมงบปล่อยว่างได้`
            : "ใส่งบต่อเดือนของหมวดที่ต้องการคุม หมวดที่ไม่ต้องการปล่อยว่างได้ แล้วกดยืนยันเพื่อเริ่มจด"}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          <BudgetList onboarding={onboarding} />
          <AddCategory onboarding={onboarding} />
        </div>
        {/* sticky ต้องอยู่ที่ grid item เอง (items-start ทำให้ความสูงเท่าเนื้อหา) — top-24 พ้น navbar h-16 */}
        <div className="lg:col-span-4 lg:sticky lg:top-24">
          <SummaryPanel onboarding={onboarding} />
        </div>
      </div>
    </main>
  );
};
