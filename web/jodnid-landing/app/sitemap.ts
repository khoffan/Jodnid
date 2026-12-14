import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// วันที่แก้เนื้อหาล่าสุดของแต่ละหน้า — แก้หน้าไหนให้เลื่อนวันของหน้านั้น
// (ไม่ใช้ new Date() เพราะจะบอก Google ว่าเปลี่ยนทุกครั้งที่ deploy ทั้งที่เนื้อหาเหมือนเดิม)
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      lastModified: new Date("2026-12-14"),
      changeFrequency: "monthly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/privacy`,
      lastModified: new Date("2026-12-14"),
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}
