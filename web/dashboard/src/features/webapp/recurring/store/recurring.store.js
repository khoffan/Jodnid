import { create } from "zustand";
import api from "../../../../common/lib/api";

const errorDetail = (error, fallback) => {
  const detail = error?.response?.data?.detail;
  return typeof detail === "string" ? detail : fallback;
};

export const useRecurringStore = create((set, get) => ({
  items: [],
  loading: false,
  error: null,

  // silent: ดึงใหม่ตอนกลับเข้าแอป — ไม่โชว์หน้าโหลด และถ้าพังให้คงรายการเดิมไว้
  fetchItems: async ({ silent = false } = {}) => {
    if (!silent) set({ loading: true, error: null });
    try {
      const res = await api.get("/api/web/recurring");
      set({ items: res.data.items, loading: false });
    } catch (error) {
      if (silent) return;
      set({ loading: false, error: errorDetail(error, "ไม่สามารถดึงข้อมูลได้") });
    }
  },

  addItem: async (data) => {
    try {
      const res = await api.post("/api/web/recurring", data);
      set({ items: [...get().items, res.data.item].sort((a, b) => a.day_of_month - b.day_of_month) });
      return { success: true };
    } catch (error) {
      return { success: false, error: errorDetail(error, "บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง") };
    }
  },

  removeItem: async (id) => {
    try {
      await api.delete(`/api/web/recurring/${id}`);
      set({ items: get().items.filter((i) => i.id !== id) });
      return { success: true };
    } catch (error) {
      return { success: false, error: errorDetail(error, "ลบไม่สำเร็จ") };
    }
  },
}));
