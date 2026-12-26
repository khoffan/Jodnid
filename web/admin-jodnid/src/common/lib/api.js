import axios from "axios";
import { config } from "../config/config";

const api = axios.create({
  // ดึงค่าจาก .env หรือใส่ URL ตรงๆ (แนะนำให้ใช้ .env)
  baseURL: config.api.baseUrl,
  timeout: 10000, // ถ้าเกิน 10 วินาทีให้ตัด (Timeout)
  // ส่ง cookie session (jodnid_admin_session, HttpOnly) — หน้าเว็บไม่ถือ token เอง
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

// admin ที่ถูกปิดใช้งาน / session ใช้ไม่ได้แล้ว ระหว่างเปิด console อยู่ → พาออกจากระบบ ไม่ให้ค้างหน้าเดิม
// ที่ทุก call ได้ 401/403 จน reload — ตัวจัดการลงทะเบียนจาก auth.store (import ตรงไม่ได้ จะวนกัน)
// 403 อื่น (เช่น viewer กดปุ่มแก้ไข "ต้องมีสิทธิ์ admin") ไม่ใช่การหลุดสิทธิ์ ห้ามพาออก
const DISABLED_DETAIL = "บัญชีผู้ดูแลนี้ถูกปิดใช้งาน"; // ตรงกับ middleware/auth.py
let onAuthLost = null;
export const setOnAuthLost = (handler) => {
  onAuthLost = handler;
};

api.interceptors.response.use(undefined, (error) => {
  const status = error?.response?.status;
  const lost = status === 401 || (status === 403 && error.response.data?.detail === DISABLED_DETAIL);
  // /me กับ /auth/line จัดการเองใน auth.store (ตอนเปิดแอป / login)
  const url = error.config?.url ?? "";
  if (lost && !url.endsWith("/me") && !url.endsWith("/auth/line")) {
    onAuthLost?.(errorMessage(error, "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่"));
  }
  return Promise.reject(error);
});

// ข้อความ error ที่แสดงให้ admin เห็น: ใช้ detail/message ภาษาไทยจาก backend ก่อน
// ไม่ใช่ "Request failed with status code 403" ของ axios
export const errorMessage = (error, fallback = "เกิดข้อผิดพลาดในการเชื่อมต่อ") => {
  const data = error?.response?.data;
  if (typeof data?.detail === "string") return data.detail;
  if (typeof data?.message === "string") return data.message;
  return fallback;
};

export default api;
