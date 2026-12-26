import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// แทน public/robots.txt ที่ next-sitemap เคยสร้าง — ไม่มีหน้าไหนต้องซ่อนจาก search engine
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
