import { create } from "zustand";
import api, { errorMessage } from "../../../common/lib/api";

const useCategoriesStore = create((set, get) => ({
  categories: [],
  isLoading: false,
  error: null,

  fetchCategories: async () => {
    set({ isLoading: true });
    try {
      const response = await api.get("/api/administrator/categories");
      set({ categories: response.data.data, isLoading: false, error: null });
    } catch {
      set({ error: "ไม่สามารถดึงข้อมูลได้", isLoading: false });
    }
  },

  createCategory: async (payload) => {
    try {
      const response = await api.post("/api/administrator/categories", payload);
      if (!response.data.success) {
        return { success: false, error: response.data.message ?? "สร้างไม่สำเร็จ" };
      }
      await get().fetchCategories();
      return { success: true };
    } catch (err) {
      return { success: false, error: errorMessage(err, "ไม่สำเร็จ") };
    }
  },

  updateCategory: async (id, payload) => {
    try {
      const response = await api.patch(`/api/administrator/categories/${id}`, payload);
      if (!response.data.success) {
        return { success: false, error: response.data.message ?? "แก้ไขไม่สำเร็จ" };
      }
      await get().fetchCategories();
      return { success: true };
    } catch (err) {
      return { success: false, error: errorMessage(err, "ไม่สำเร็จ") };
    }
  },

  // ordered_ids = หมวดพี่น้อง (หมวดแม่เดียวกัน) ครบทุกตัว เรียงตามลำดับใหม่
  reorderCategories: async (orderedIds) => {
    try {
      const response = await api.post("/api/administrator/categories/reorder", {
        ordered_ids: orderedIds,
      });
      if (!response.data.success) {
        return { success: false, error: response.data.message ?? "จัดลำดับไม่สำเร็จ" };
      }
      await get().fetchCategories();
      return { success: true };
    } catch (err) {
      return { success: false, error: errorMessage(err, "ไม่สำเร็จ") };
    }
  },

  deleteCategory: async (id) => {
    try {
      const response = await api.delete(`/api/administrator/categories/${id}`);
      if (!response.data.success) {
        return { success: false, error: response.data.message ?? "ลบไม่สำเร็จ" };
      }
      await get().fetchCategories();
      return { success: true };
    } catch (err) {
      return { success: false, error: errorMessage(err, "ไม่สำเร็จ") };
    }
  },
}));

export default useCategoriesStore;
