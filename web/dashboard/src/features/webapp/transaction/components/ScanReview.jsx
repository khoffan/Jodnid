import { useState } from "react";
import { Trash2 } from "lucide-react";
import { money, thDate } from "../../../../common/lib/format";
import { DateField } from "../../../../common/components/DateField";

// backend เทียบชื่อหมวดจากคำสุดท้าย ("🍔 อาหาร" → "อาหาร")
const cleanCategory = (name) => String(name || "อื่นๆ").trim().split(" ").pop();

const field =
  "min-h-11 px-3 border border-hairline-strong rounded-control text-base outline-none focus:border-primary bg-white";

// ตรวจ/แก้ผลสแกนก่อนบันทึก — ส่วนลดแยกจากรายการเสมอ ให้ backend กระจายตอนบันทึก
export const ScanReview = ({ scan, categories, today, saving, error, onSave, onCancel }) => {
  const [items, setItems] = useState(() =>
    scan.items.map((i, key) => ({
      key,
      note: i.item || "",
      amount: String(i.amount),
      category: cleanCategory(i.category),
    })),
  );
  const [discounts, setDiscounts] = useState(scan.discounts);
  const [date, setDate] = useState(today);

  const update = (key, changes) =>
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...changes } : i)));

  const total =
    items.reduce((sum, i) => sum + (parseFloat(i.amount) || 0), 0) -
    discounts.reduce((sum, d) => sum + Number(d.amount), 0);
  const mismatch = scan.grand_total != null && Math.abs(total - scan.grand_total) > 1;
  const valid =
    items.length > 0 && items.every((i) => i.note.trim() && parseFloat(i.amount) > 0);

  return (
    <section aria-label="ตรวจรายการจากรูป" className="bg-white rounded-card p-4 space-y-3 mb-4">
      <h2 className="font-bold">ตรวจก่อนบันทึก ({items.length} รายการ)</h2>
      {scan.possible_duplicate && (
        <p role="alert" className="text-sm bg-amber-50 border border-amber-300 rounded-control p-3">
          ⚠️ สลิปนี้อาจเคยจดแล้ว: {scan.possible_duplicate.item_name}
          {scan.possible_duplicate.count > 1 && ` และอีก ${scan.possible_duplicate.count - 1} รายการ`} ฿
          {money(scan.possible_duplicate.total)} เมื่อ {thDate(new Date(scan.possible_duplicate.date))}
          {" "}— ตรวจก่อนกดบันทึก
        </p>
      )}
      {mismatch && (
        <p role="alert" className="text-sm bg-amber-50 border border-amber-300 rounded-control p-3">
          ⚠️ ยอดรวมไม่ตรงกับใบเสร็จ (บนใบ ฿{money(scan.grand_total)}) กรุณาตรวจรายการ
        </p>
      )}

      {items.map((i, index) => {
        const names = categories.map((c) => c.name);
        return (
          <fieldset key={i.key} className="min-w-0 border border-hairline rounded-card p-3 space-y-2">
            <legend className="sr-only">รายการที่ {index + 1}</legend>
            <div className="flex gap-2">
              <input
                aria-label="ชื่อรายการ"
                value={i.note}
                onChange={(e) => update(i.key, { note: e.target.value })}
                className={`${field} flex-1 min-w-0`}
              />
              <button
                type="button"
                aria-label={`ลบ ${i.note}`}
                onClick={() => setItems((prev) => prev.filter((x) => x.key !== i.key))}
                className="min-h-11 min-w-11 flex items-center justify-center text-ink-mute"
              >
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="flex gap-2">
              <input
                aria-label="จำนวนเงิน"
                inputMode="decimal"
                value={i.amount}
                onChange={(e) => update(i.key, { amount: e.target.value })}
                className={`${field} w-28`}
              />
              <select
                aria-label="หมวดหมู่"
                value={i.category}
                onChange={(e) => update(i.key, { category: e.target.value })}
                className={`${field} flex-1 min-w-0`}
              >
                {/* หมวดย่อยที่ LLM เลือกมาอาจไม่อยู่ในรายการหมวดหลัก */}
                {!names.includes(i.category) && <option value={i.category}>{i.category}</option>}
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.icon} {c.name}
                  </option>
                ))}
              </select>
            </div>
          </fieldset>
        );
      })}

      {discounts.map((d, index) => (
        <div key={index} className="flex justify-between items-center text-sm text-primary-ink">
          <span className="min-w-0 truncate">{d.item}</span>
          <span className="flex items-center gap-1">
            -฿{money(Number(d.amount))}
            <button
              type="button"
              aria-label={`ลบ ${d.item}`}
              onClick={() => setDiscounts((prev) => prev.filter((_, x) => x !== index))}
              className="min-h-11 min-w-11 flex items-center justify-center text-ink-mute"
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </span>
        </div>
      ))}

      <div className="flex items-center justify-between gap-3 text-sm font-semibold text-ink-mute">
        วันที่
        <DateField
          value={date}
          max={today}
          onChange={(v) => setDate(v || today)}
          className={`${field} text-ink`}
          aria-label="วันที่"
        />
      </div>
      <p className="flex justify-between font-bold text-lg border-t border-hairline pt-3">
        <span>รวม</span>
        <span>฿{money(total)}</span>
      </p>
      {error && <p className="text-sm text-red-600">⚠️ {error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 px-5 rounded-card border border-hairline font-semibold text-sm"
        >
          ยกเลิก
        </button>
        <button
          type="button"
          disabled={!valid || saving}
          onClick={() =>
            onSave(
              items.map((i) => ({
                note: i.note.trim(),
                amount: parseFloat(i.amount),
                category: i.category,
                type: "expense",
                date,
              })),
              discounts,
            )
          }
          className="flex-1 min-h-12 rounded-card bg-primary text-on-primary font-bold disabled:opacity-50"
        >
          {saving ? "กำลังบันทึก..." : "บันทึก"}
        </button>
      </div>
    </section>
  );
};
