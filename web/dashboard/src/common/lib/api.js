import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL;

//setup core axios export api
const api = axios.create({
  baseURL: API_URL,
  // ส่ง cookie session ของเว็บ (HttpOnly) ไปด้วย — ใช้ได้เมื่อหน้าเว็บกับ API อยู่ site เดียวกัน
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem("id_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// token หมดอายุ → ให้ web_auth.store เป็นคนจัดการ (LIFF SDK เรียกได้ที่ store นั้นที่เดียว)
let onUnauthorized = null;
export const setUnauthorizedHandler = (handler) => {
  onUnauthorized = handler;
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // skipAuthRedirect: ตอนเช็ค session ครั้งแรก 401 แปลว่ายังไม่ login ไม่ใช่ session หลุด
    if (error.response?.status === 401 && onUnauthorized && !error.config?.skipAuthRedirect) {
      onUnauthorized();
    }
    return Promise.reject(error);
  },
);

export default api;
