// คำทักทายตามช่วงเวลาของเครื่องผู้ใช้ — หัวหน้า "จด" (ไม่ส่งเป็นแจ้งเตือน ไม่รบกวน)
export const greeting = (date = new Date()) => {
  const h = date.getHours();
  if (h >= 5 && h < 12) return { text: "สวัสดีตอนเช้า", emoji: "☀️" };
  if (h >= 12 && h < 17) return { text: "สวัสดีตอนบ่าย", emoji: "🌤️" };
  if (h >= 17 && h < 21) return { text: "สวัสดีตอนเย็น", emoji: "🌇" };
  return { text: "ดึกแล้วนะ", emoji: "🌙" };
};
