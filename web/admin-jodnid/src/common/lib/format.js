// จัดรูปเวลา/ตัวเลขที่ทุกหน้าของ admin ใช้ร่วมกัน — เวลาไทยของเครื่องที่เปิด console

// SystemLog.timestamp / transaction_date เก็บเป็นเวลาของ server (ไทย, ไม่มี timezone)
// ส่วน created_at / updated_at ของบางตารางเป็น utcnow → ส่ง utc=true ให้บวก Z ก่อนแปลง
export const toDate = (value, utc = false) => {
  if (!value) return null;
  const date = new Date(utc && !/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? `${value}Z` : value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const sameDay = (a, b) => a.toDateString() === b.toDateString();

// "16:21" วันนี้ / "เมื่อวาน 20:24" / "22 ธ.ค. 20:24"
export const shortTime = (value, utc = false) => {
  const date = toDate(value, utc);
  if (!date) return "—";
  const now = new Date();
  const time = date.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
  if (sameDay(date, now)) return time;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(date, yesterday)) return `เมื่อวาน ${time}`;
  return `${date.toLocaleDateString("th-TH", { day: "numeric", month: "short" })} ${time}`;
};

// "16:21" วันนี้ / "เมื่อวาน" / "20 ธ.ค." — ไว้ในตารางที่ต้องสั้น
export const shortDay = (value, utc = false) => {
  const date = toDate(value, utc);
  if (!date) return "—";
  const now = new Date();
  if (sameDay(date, now)) return `วันนี้ ${date.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(date, yesterday)) return "เมื่อวาน";
  return date.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
};

// "23 ธ.ค. 2569"
export const thDate = (value, utc = false) => {
  const date = toDate(value, utc);
  return date ? date.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" }) : "—";
};

// "23 ธ.ค. 2569 14:02:10"
export const fullTime = (value, utc = false) => {
  const date = toDate(value, utc);
  return date ? date.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "medium" }) : "—";
};

export const num = (n) => Number(n ?? 0).toLocaleString("th-TH");

// U3b2e…a07 — LINE user id ยาว 33 ตัว
export const shortId = (id) => (id && id.length > 12 ? `${id.slice(0, 5)}…${id.slice(-3)}` : id || "—");
