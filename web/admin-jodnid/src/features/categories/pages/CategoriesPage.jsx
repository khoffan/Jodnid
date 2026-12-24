import { useEffect, useState } from "react";
import { Info, Pencil, Trash2 } from "lucide-react";
import useCategoriesStore from "../store/categories.store";
import { Alert, Card, EmptyRow, PageHeader } from "../../../common/components/ui";
import { btn, field, labelText } from "../../../common/lib/classes";

const EMPTY_FORM = { name: "", icon: "📁", parent_id: "" };

// เรียงเป็นต้นไม้: หมวดแม่ ตามด้วยหมวดย่อยของมัน — หมวดย่อยที่หาแม่ไม่เจอไปต่อท้าย
const toTree = (categories) => {
  const parents = categories.filter((category) => !category.parent_id);
  const parentIds = new Set(parents.map((category) => category.id));
  const rows = [];
  parents.forEach((parent) => {
    const children = categories.filter((category) => category.parent_id === parent.id);
    rows.push({ category: parent, child: false, kids: children.length });
    children.forEach((child) => rows.push({ category: child, child: true, kids: 0 }));
  });
  categories
    .filter((category) => category.parent_id && !parentIds.has(category.parent_id))
    .forEach((orphan) => rows.push({ category: orphan, child: true, kids: 0 }));
  return rows;
};

export const CategoriesPage = () => {
  const { categories, isLoading, error, fetchCategories, createCategory, updateCategory, deleteCategory } =
    useCategoriesStore();
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  // ผลของการกระทำล่าสุด แสดงในหน้าแทน alert()
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const parents = categories.filter((category) => !category.parent_id);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setNotice(null);
    const result = editingId
      ? await updateCategory(editingId, { name: form.name, icon: form.icon })
      : await createCategory({
          name: form.name,
          icon: form.icon,
          parent_id: form.parent_id ? Number(form.parent_id) : null,
        });

    if (!result.success) {
      setNotice({ tone: "error", title: editingId ? "บันทึกไม่สำเร็จ" : "เพิ่มหมวดหมู่ไม่สำเร็จ", text: result.error });
      return;
    }
    setNotice({ tone: "success", title: editingId ? "บันทึกการแก้ไขแล้ว" : `เพิ่ม "${form.name}" แล้ว` });
    resetForm();
  };

  const handleEdit = (category) => {
    setDeletingId(null);
    setEditingId(category.id);
    setForm({ name: category.name, icon: category.icon ?? "📁", parent_id: "" });
  };

  const handleDelete = async (category) => {
    setDeletingId(null);
    setNotice(null);
    const result = await deleteCategory(category.id);
    setNotice(
      result.success
        ? { tone: "success", title: `ลบ "${category.name}" แล้ว` }
        : { tone: "error", title: `ลบ "${category.name}" ไม่สำเร็จ`, text: result.error },
    );
    if (result.success && editingId === category.id) resetForm();
  };

  const rows = toTree(categories);

  return (
    <div className="page">
      <PageHeader
        title="Categories"
        subtitle="หมวดหมู่ส่วนกลางที่ผู้ใช้ทุกคนเห็น · AI ดึงไปใช้ใน prompt อัตโนมัติ · งบตัดที่หมวดแม่"
      />

      {notice && (
        <Alert tone={notice.tone} title={notice.title} onClose={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}
      {error && <Alert title="ดึงหมวดหมู่ไม่สำเร็จ">{error}</Alert>}

      <div className="grid grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
        <Card aria-labelledby="category-tree" className="overflow-hidden">
          <div className="flex items-center gap-3 px-5 py-3.5 border-b border-line-soft">
            <h2 id="category-tree" className="text-[15px] font-semibold">
              Global categories <span className="text-muted font-medium">· {categories.length}</span>
            </h2>
            <span className="ml-auto text-xs text-muted">จำนวนรายการ = 30 วันล่าสุด ทุกผู้ใช้</span>
          </div>

          {isLoading && <EmptyRow>กำลังโหลด...</EmptyRow>}
          {!isLoading && categories.length === 0 && <EmptyRow>ยังไม่มีหมวดหมู่ส่วนกลาง</EmptyRow>}

          <ul>
            {!isLoading &&
              rows.map(({ category, child, kids }) => (
                <li
                  key={category.id}
                  className={`border-t border-line-soft first:border-t-0 ${
                    editingId === category.id ? "bg-brand-soft" : ""
                  }`}
                >
                  <div className={`flex items-center gap-3 py-2.5 pr-5 ${child ? "pl-14" : "pl-5"}`}>
                    <span
                      className={`rounded-lg bg-canvas flex items-center justify-center shrink-0 ${
                        child ? "w-7 h-7 text-[15px]" : "w-9 h-9 text-lg"
                      }`}
                    >
                      {category.icon ?? "📁"}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className={child ? "" : "font-semibold"}>{category.name}</p>
                      {kids > 0 && <p className="text-xs text-muted">{kids} หมวดย่อย</p>}
                      {child && !parents.some((p) => p.id === category.parent_id) && category.parent_name && (
                        <p className="text-xs text-muted">อยู่ใต้ {category.parent_name}</p>
                      )}
                    </div>
                    <span className="w-28 text-right text-xs text-muted tabular-nums">
                      ใช้ {(category.uses_30d ?? 0).toLocaleString("th-TH")} รายการ
                    </span>
                    <button
                      type="button"
                      onClick={() => handleEdit(category)}
                      aria-label={`Edit ${category.name}`}
                      className={btn.icon}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingId(deletingId === category.id ? null : category.id)}
                      aria-label={`Delete ${category.name}`}
                      className={`${btn.icon} text-red-700`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  {deletingId === category.id && (
                    <div className={`flex flex-wrap items-center justify-between gap-2 pb-3 pr-5 ${child ? "pl-14" : "pl-5"}`}>
                      <p className="text-red-800">ลบหมวดหมู่ "{category.name}"?</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setDeletingId(null)}
                          className="h-9 px-3 rounded-lg border border-field bg-white hover:bg-surface-soft"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(category)}
                          className="h-9 px-3 rounded-lg bg-red-700 text-white font-semibold hover:bg-red-800"
                        >
                          ลบ
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
          </ul>
        </Card>

        <div className="flex flex-col gap-4">
        <Card aria-labelledby="category-form" className="p-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex justify-between items-center gap-2">
              <h2 id="category-form" className="text-base font-semibold">
                {editingId ? "แก้ไขหมวดหมู่" : "เพิ่มหมวดหมู่ใหม่"}
              </h2>
              {editingId && (
                <button type="button" onClick={resetForm} className="text-[13px] text-muted underline">
                  ยกเลิก
                </button>
              )}
            </div>

            <div className="flex gap-3">
              <label className="w-[76px] space-y-1.5">
                <span className={labelText}>ไอคอน</span>
                <input
                  value={form.icon}
                  onChange={(e) => setForm({ ...form, icon: e.target.value })}
                  className={`${field} text-center text-xl px-1`}
                  maxLength={4}
                />
              </label>
              <label className="flex-1 min-w-0 space-y-1.5">
                <span className={labelText}>ชื่อหมวดหมู่</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="เช่น สุขภาพและความงาม"
                  className={field}
                  required
                />
              </label>
            </div>

            {!editingId && (
              <label className="block space-y-1.5">
                <span className={labelText}>อยู่ใต้หมวดหมู่</span>
                <select
                  value={form.parent_id}
                  onChange={(e) => setForm({ ...form, parent_id: e.target.value })}
                  className={field}
                >
                  <option value="">— เป็นหมวดหมู่หลัก —</option>
                  {parents.map((parent) => (
                    <option key={parent.id} value={parent.id}>
                      {parent.icon} {parent.name}
                    </option>
                  ))}
                </select>
                <span className="block text-xs text-muted leading-relaxed">
                  หมวดย่อยรวมยอดขึ้นหมวดแม่เวลาตัดงบ — เปลี่ยนหมวดแม่ทีหลังไม่ได้
                </span>
              </label>
            )}

            <div className="flex gap-2.5 bg-surface-soft rounded-[10px] px-3 py-2.5 text-[13px] text-ink-soft leading-relaxed">
              <Info size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>ชื่อนี้ไปอยู่ใน system prompt ทันที ใช้คำที่ผู้ใช้พิมพ์จริง เช่น "ค่าเดินทาง"</span>
            </div>

            <button type="submit" className={`${btn.primary} w-full`}>
              {editingId ? "บันทึกการแก้ไข" : "เพิ่มหมวดหมู่"}
            </button>
          </form>
        </Card>

        {/* ชื่อหมวดเข้า system prompt ตรงๆ (generate_system_prompt_categories) — ดูก่อนว่า AI เห็นอะไร */}
        <Card aria-labelledby="ai-preview" className="px-5 py-4 flex flex-col gap-2.5">
          <h2 id="ai-preview" className="text-[15px] font-semibold">
            AI เห็นหมวดแบบนี้
          </h2>
          <p className="text-[13px] text-muted">
            รูปแบบเดียวกับ generate_system_prompt_categories() — หมวดที่ผู้ใช้สร้างเองต่อท้ายรายการนี้
          </p>
          <pre className="m-0 p-3 bg-surface-soft border border-line-soft rounded-[10px] font-mono text-xs leading-relaxed whitespace-pre-wrap max-h-72 overflow-y-auto">
            {categories.map((category) => `- ${category.icon || "📁"} ${category.name}`).join("\n") || "—"}
          </pre>
        </Card>
        </div>
      </div>
    </div>
  );
};
