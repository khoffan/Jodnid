import { create } from "zustand";
import api from "../../../common/lib/api";

export const useOverviewStore = create((set) => ({
    // 1. ปรับโครงสร้างเริ่มต้นให้สอดคล้องกับ API Response
    overviewStat: {
        monthlyTotal: 0,
        dailyTotal: 0,
        dailyAverage: 0,
        budgetLimit: 0,
        categories: [], // เปลี่ยนจาก {} เป็น [] เพื่อรองรับข้อมูลชุดใหม่
    },
    // เริ่มเป็น true เพื่อไม่ให้หน้าแสดง ฿0 ก่อนเริ่มโหลดจริง
    loading: true,
    error: null,
    forecast: null,

    // ดึงไม่ได้ก็แค่ไม่แสดงการ์ด หน้าภาพรวมยังใช้ได้
    // silent: ดึงใหม่ตอนกลับเข้าแอป — พังก็คงการ์ดเดิมไว้ ไม่ให้หายไปเฉยๆ
    fetchForecast: async ({ silent = false } = {}) => {
        try {
            const res = await api.get("/api/forecast");
            set({ forecast: res.data });
        } catch (e) {
            console.error("Fetch forecast error:", e);
            if (silent) return;
            set({ forecast: null });
        }
    },

    // 2. ปรับฟังก์ชัน Fetch ข้อมูล
    // silent: ดึงใหม่ตอนกลับเข้าแอป — ไม่โชว์ skeleton และถ้าพังให้คงข้อมูลเดิมไว้
    fetchOverviewStat: async (userId, day, month, year, { silent = false } = {}) => {
        if (!silent) set({ loading: true, error: null });
        try {
            // ส่ง parameter วัน/เดือน/ปี ไปด้วยเพื่อให้ Backend filter ข้อมูลได้แม่นยำ
            const res = await api.post(`/api/overview/stats`, {
                user_id: userId,
                day: day,
                month: month,
                year: year
            });

            if (res.data.success) {
                set({ 
                    overviewStat: res.data.data, 
                    loading: false 
                });
            } else if (!silent) {
                set({ error: "ไม่สามารถดึงข้อมูลได้", loading: false });
            }
        } catch (e) {
            console.error("Fetch overview stats error:", e);
            if (silent) return;
            set({ 
                error: e.response?.data?.detail || "เกิดข้อผิดพลาดในการเชื่อมต่อ", 
                loading: false 
            });
        }
    },
}));