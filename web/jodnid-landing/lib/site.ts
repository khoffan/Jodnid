// URL ของ landing page — ใช้ร่วมกันใน metadata, robots, sitemap และ JSON-LD
export const SITE_URL = "https://jodnid-home.vercel.app";
export const SITE_NAME = "JodNid";

// ค่า openGraph ที่ทุกหน้าใช้ร่วม — Next รวม metadata แบบตื้น (shallow) หน้าที่ตั้ง openGraph เอง
// จะทับของ layout ทั้งก้อน ต้อง spread ตัวนี้ทุกครั้ง ไม่งั้นรูปแชร์ / siteName / locale หาย
export const BASE_OPEN_GRAPH = {
  type: "website" as const,
  locale: "th_TH",
  siteName: SITE_NAME,
  images: "/opengraph-image.png",
};

// TODO: ใส่อีเมลหรือช่องทางติดต่อจริงก่อน deploy — แสดงในหน้า /privacy ให้ผู้ใช้ขอลบข้อมูลตาม PDPA
export const CONTACT_EMAIL = "[อีเมลติดต่อ]";
