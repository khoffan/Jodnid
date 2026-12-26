import { create } from "zustand";
import api from "../../../common/lib/api";

// ข้อมูลของกรอบหน้า (แถบข้าง / แถบบน) ที่ทุกหน้าใช้ร่วมกัน
// health: commit + เวลา server จาก /api/health (ไม่ต้อง login), errors24h: ป้ายตัวเลขที่เมนู Logs
const useShellStore = create((set) => ({
  health: null,
  errors24h: 0,

  fetchHealth: async () => {
    try {
      const { data } = await api.get("/api/health");
      set({ health: data });
    } catch {
      set({ health: null });
    }
  },

  fetchErrorCount: async () => {
    try {
      const { data } = await api.get("/api/administrator/logs", {
        params: { level: "ERROR", days: 1, limit: 1 },
      });
      set({ errors24h: data.data.total });
    } catch {
      set({ errors24h: 0 });
    }
  },
}));

export default useShellStore;
