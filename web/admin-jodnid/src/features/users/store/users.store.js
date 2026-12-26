import { create } from "zustand";
import api, { errorMessage } from "../../../common/lib/api";

const PAGE_SIZE = 50;

const useUsersStore = create((set, get) => ({
  users: [],
  total: 0,
  offset: 0,
  search: "",
  // ตัวกรองด่วน: "" | not_onboarded | no_push | inactive — counts มาจาก backend ไว้ทำป้ายตัวเลข
  segment: "",
  counts: null,
  isLoading: false,
  error: null,

  fetchUsers: async (offset = 0) => {
    set({ isLoading: true });
    try {
      const response = await api.get("/api/administrator/users", {
        params: {
          search: get().search || undefined,
          segment: get().segment || undefined,
          limit: PAGE_SIZE,
          offset,
        },
      });
      const { items, total, counts } = response.data.data;
      set({ users: items, total, counts, offset, isLoading: false, error: null });
    } catch {
      set({ error: "ไม่สามารถดึงข้อมูลได้", isLoading: false });
    }
  },

  setSearch: (search) => {
    set({ search });
    get().fetchUsers(0);
  },

  // ค้นหาจากแถบบน / เปิดหน้า Users ใหม่ — ล้างตัวกรองด่วนด้วย ไม่งั้นหาคนที่ไม่ตรงตัวกรองเดิมไม่เจอ
  openWithSearch: (search) => {
    set({ search, segment: "" });
    get().fetchUsers(0);
  },

  setSegment: (segment) => {
    set({ segment });
    get().fetchUsers(0);
  },

  // กิจกรรมล่าสุดของผู้ใช้ (จาก SystemLog) สำหรับแผงรายละเอียด
  fetchActivity: async (lineUserId) => {
    try {
      const response = await api.get("/api/administrator/logs", {
        params: { line_user_id: lineUserId, limit: 5 },
      });
      return response.data.data.items;
    } catch {
      return null;
    }
  },

  // ซ่อม UserBudget.current_spent เดือนนี้ของผู้ใช้ให้ตรงกับรายการจริง
  syncBudgets: async (lineUserId) => {
    try {
      const response = await api.post("/api/administrator/users/sync-budgets", {
        line_user_id: lineUserId,
      });
      if (!response.data.success) {
        return { success: false, error: response.data.message ?? "ไม่สำเร็จ" };
      }
      return { success: true, updated: response.data.data.updated };
    } catch (err) {
      return { success: false, error: errorMessage(err, "ไม่สำเร็จ") };
    }
  },

  nextPage: () => {
    const { offset, total } = get();
    if (offset + PAGE_SIZE < total) get().fetchUsers(offset + PAGE_SIZE);
  },

  prevPage: () => {
    const { offset } = get();
    if (offset > 0) get().fetchUsers(Math.max(0, offset - PAGE_SIZE));
  },
}));

export { PAGE_SIZE };
export default useUsersStore;
