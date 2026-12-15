// จัดรูปเงิน/วันที่ที่ทุกหน้าใช้ร่วมกัน — ใช้ Intl ของ browser (th-TH ให้ชื่อเดือนไทยและปี พ.ศ. มาเอง)

// ทศนิยม 2 ตำแหน่งเสมอ: ยอดรายการ / ใบเสร็จ
export const money = (n) =>
  Number(n || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// ทศนิยมเท่าที่มี ไม่เกิน 2: งบ / รายการประจำ
export const moneyShort = (n) => Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });
// บาทเต็ม มี ฿ นำหน้า: การ์ดสรุป
export const baht = (n) => `฿${Math.round(n).toLocaleString("th-TH")}`;

export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// YYYY-MM-DD ตามเวลาเครื่อง (toISOString เป็น UTC → ก่อน 07:00 จะได้วันที่ของเมื่อวาน)
export const localDate = (value = new Date()) => {
  const d = new Date(value);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// "ธันวาคม 2569"
export const thMonth = (d) => d.toLocaleDateString("th-TH", { month: "long", year: "numeric" });
// "15 ธ.ค. 2569" — รับ "YYYY-MM-DD" (ค่าจาก <input type="date">) หรือ Date
export const thDate = (value) =>
  (typeof value === "string" ? new Date(`${value}T00:00`) : value).toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
// "15 ธ.ค. 2569 08:48" — เวลาของรายการจาก API
export const thDateTime = (value) =>
  new Date(value).toLocaleString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
// "อ. 15 ธ.ค."
export const thDay = (d) => d.toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short" });

// ป้ายหัวกลุ่มวัน: "วันนี้ · 14 ธ.ค." / "เมื่อวาน · 13 ธ.ค." / "ศ. 11 ธ.ค."
export const dayLabel = (d) => {
  const key = localDate(d);
  const short = d.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
  if (key === localDate()) return `วันนี้ · ${short}`;
  if (key === localDate(addDays(new Date(), -1))) return `เมื่อวาน · ${short}`;
  return thDay(d);
};
