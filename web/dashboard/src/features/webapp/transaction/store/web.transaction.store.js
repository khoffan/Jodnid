import { create } from "zustand";
import api from "../../../../common/lib/api";

export const WEB_PAGE_SIZE = 20;

// คิวรายการที่จดตอนออฟไลน์ (ข้อมูลรายการเท่านั้น ไม่มี token) — ล้างตอน logout
const QUEUE_KEY = "jodnid_offline_queue";
const readQueue = () => {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY)) || [];
  } catch {
    return [];
  }
};
const writeQueue = (queue) =>
  queue.length ? localStorage.setItem(QUEUE_KEY, JSON.stringify(queue)) : localStorage.removeItem(QUEUE_KEY);
export const clearOfflineQueue = () => localStorage.removeItem(QUEUE_KEY);
let flushing = false;

// เลขลำดับ request ล่าสุด — ผลของ request เก่าที่กลับมาทีหลังต้องไม่ทับผลของตัวกรองปัจจุบัน
let latestFetch = 0;

const errorDetail = (error, fallback) => {
  const detail = error?.response?.data?.detail;
  return typeof detail === "string" ? detail : fallback;
};

const initialState = {
  items: [],
  total: 0,
  totals: { income: 0, expense: 0 },
  loading: false,
  error: null,
};

export const useWebTransaction = create((set) => ({
  ...initialState,
  pendingCount: readQueue().length,

  // ประวัติรายการของเดือนที่เลือก (backend คืนยอดรับ/จ่ายของทั้งเดือน ไม่ใช่แค่หน้าที่แสดง)
  // search: { q, min, max, allTime } — ค้นหาข้ามเดือนได้เมื่อ allTime
  // silent: ดึงใหม่ตอนกลับเข้าแอป — ไม่โชว์ "กำลังโหลด..." และถ้าพังให้คงรายการเดิมไว้
  fetchTransactions: async ({ month, year, categoryId, offset = 0, search = {}, silent = false }) => {
    const fetchId = ++latestFetch;
    if (!silent) set({ loading: true, error: null });
    try {
      const res = await api.get("/api/web/transactions", {
        params: {
          month,
          year,
          category_id: categoryId || undefined,
          limit: WEB_PAGE_SIZE,
          offset,
          q: search.q || undefined,
          min_amount: search.min || undefined,
          max_amount: search.max || undefined,
          all_time: search.allTime || undefined,
        },
      });
      if (fetchId !== latestFetch) return;
      const { items, total, totals } = res.data.data;
      set({ items, total, totals, loading: false });
    } catch (error) {
      if (fetchId !== latestFetch) return;
      console.error("Error fetching transactions:", error);
      if (silent) return;
      set({ ...initialState, error: errorDetail(error, "ไม่สามารถดึงข้อมูลได้") });
    }
  },

  createTransaction: async (transaction) => {
    try {
      const res = await api.post("/api/web/transaction/add", transaction);
      return {
        success: !!res.data.success,
        undoToken: res.data.undo_token,
        overBudget: res.data.over_budget || [],
      };
    } catch (error) {
      // ไม่มี response = เน็ตหลุด → เก็บไว้ส่งทีหลัง (ไม่มีรูปแนบ เพราะสแกนต้องใช้เน็ตอยู่แล้ว)
      // shortcut: ถ้า server ได้รับแล้วแต่ response หาย จะถูกส่งซ้ำ — ถ้าเจอจริงให้เพิ่ม client id กันซ้ำฝั่ง backend
      if (!error.response && !transaction.attachment_id) {
        const queue = [...readQueue(), transaction];
        writeQueue(queue);
        set({ pendingCount: queue.length });
        return { success: true, queued: true, overBudget: [] };
      }
      console.error("Error creating transaction:", error);
      return { success: false, error: errorDetail(error, "บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง") };
    }
  },

  // ให้ LLM ฝั่ง backend แยกรายการ + เลือกหมวด (ยังไม่บันทึก)
  parseQuickText: async (text) => {
    try {
      const res = await api.post("/api/web/transaction/parse", { text });
      return { success: true, items: res.data.items };
    } catch (error) {
      return { success: false, error: errorDetail(error, "วิเคราะห์รายการไม่สำเร็จ") };
    }
  },

  // อ่านสลิป/ใบเสร็จจากรูป (ยังไม่บันทึกรายการ) — onUploadProgress(0..1) ให้หน้าเว็บบอกสถานะการส่งรูป
  scanReceipt: async (file, onUploadProgress) => {
    const form = new FormData();
    form.append("file", file);
    try {
      // instance ตั้ง Content-Type เป็น JSON ไว้ ต้อง override ไม่งั้น axios แปลง FormData เป็น JSON
      const res = await api.post("/api/web/transaction/scan", form, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (e) => onUploadProgress?.(e.total ? e.loaded / e.total : 0),
      });
      return { success: true, scan: res.data };
    } catch (error) {
      return { success: false, error: errorDetail(error, "อ่านรูปไม่สำเร็จ กรุณาลองใหม่") };
    }
  },

  // --- สแกนแบบงานเบื้องหลัง: ส่งรูปแล้วได้ job id ทันที — อ่านเสร็จแล้วผลรออยู่ที่ server (ปิดแอปได้) ---
  // scanJobs = งานที่ยังไม่ได้ตรวจ (processing | done | failed) ไว้แสดงกล่อง "สลิปรอตรวจ" ในหน้า จด
  scanJobs: [],

  startScanJob: async (file, onUploadProgress) => {
    const form = new FormData();
    form.append("file", file);
    try {
      // instance ตั้ง Content-Type เป็น JSON ไว้ ต้อง override ไม่งั้น axios แปลง FormData เป็น JSON
      const res = await api.post("/api/web/scan-jobs", form, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (e) => onUploadProgress?.(e.total ? e.loaded / e.total : 0),
      });
      return { success: true, jobId: res.data.id };
    } catch (error) {
      return { success: false, error: errorDetail(error, "ส่งรูปไม่สำเร็จ กรุณาลองใหม่") };
    }
  },

  getScanJob: async (jobId) => {
    try {
      const res = await api.get(`/api/web/scan-jobs/${jobId}`);
      return res.data;
    } catch (error) {
      // 404 = บันทึก/ทิ้งไปแล้ว (เช่น จากอีกเครื่อง); อื่นๆ = เน็ตหลุด ลองถามใหม่รอบหน้า
      return error.response?.status === 404 ? { status: "gone" } : null;
    }
  },

  fetchScanJobs: async () => {
    try {
      const res = await api.get("/api/web/scan-jobs");
      set({ scanJobs: res.data.items });
    } catch {
      // ดึงไม่ได้ก็คงรายการเดิมไว้ — ไม่ใช่เหตุให้หน้า จด พัง
    }
  },

  // บันทึกแล้ว / กดทิ้ง — เอาออกจากรายการทันที ไม่ต้องรอ server
  deleteScanJob: async (jobId) => {
    set((state) => ({ scanJobs: state.scanJobs.filter((job) => job.id !== jobId) }));
    await api.delete(`/api/web/scan-jobs/${jobId}`).catch(() => {});
  },

  undoTransaction: async (undoToken) => {
    try {
      await api.post("/api/web/transaction/undo", { undo_token: undoToken });
      return { success: true };
    } catch (error) {
      return { success: false, error: errorDetail(error, "เลิกทำไม่สำเร็จ กรุณาลบจากหน้ารายการ") };
    }
  },

  updateTransaction: async (id, changes) => {
    try {
      await api.patch(`/api/web/transactions/${id}`, changes);
      return { success: true };
    } catch (error) {
      return { success: false, error: errorDetail(error, "แก้ไขไม่สำเร็จ กรุณาลองใหม่อีกครั้ง") };
    }
  },

  deleteTransaction: async (id) => {
    try {
      await api.delete(`/api/web/transactions/${id}`);
      return { success: true };
    } catch (error) {
      return { success: false, error: errorDetail(error, "ลบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง") };
    }
  },

  // ดาวน์โหลด CSV ผ่าน axios instance เดิม (ต้องแนบ token) แล้วสร้างลิงก์ดาวน์โหลดในหน้า
  exportCsv: async ({ month, year, categoryId }) => {
    try {
      const res = await api.get("/api/web/transactions/export", {
        params: { month, year, category_id: categoryId || undefined },
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `jodnid-${year}-${String(month).padStart(2, "0")}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // บางเบราว์เซอร์ยกเลิกการดาวน์โหลดถ้า revoke ทันที
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { success: true };
    } catch (error) {
      console.error("Error exporting transactions:", error);
      return { success: false, error: "ดาวน์โหลดไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" };
    }
  },

  // ล้างข้อมูลเมื่อ logout ไม่ให้ค้างในหน่วยความจำให้คนถัดไปเห็น
  // ส่งคิวออฟไลน์ (เรียกตอนเปิดแอปและเมื่อเน็ตกลับมา) คืนจำนวนที่ส่งสำเร็จ
  flushOfflineQueue: async () => {
    if (flushing) return 0;
    flushing = true;
    let sent = 0;
    const rest = [];
    try {
      for (const tx of readQueue()) {
        try {
          await api.post("/api/web/transaction/add", tx, { skipAuthRedirect: true });
          sent += 1;
        } catch (error) {
          // ยังออฟไลน์ / session หลุด → เก็บไว้ก่อน; server ปฏิเสธข้อมูล (4xx อื่น) → ทิ้ง ส่งซ้ำก็ไม่ผ่าน
          if (!error.response || error.response.status === 401 || error.response.status >= 500) {
            rest.push(tx);
          }
        }
      }
      writeQueue(rest);
      set({ pendingCount: rest.length });
    } finally {
      flushing = false;
    }
    return sent;
  },

  reset: () => set({ ...initialState, pendingCount: 0, scanJobs: [] }),
}));
