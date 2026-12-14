import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans_Thai } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { BASE_OPEN_GRAPH, SITE_NAME, SITE_URL } from "@/lib/site";

// IBM Plex ไม่ใช่ variable font → ต้องระบุ weight เอง
const plexThai = IBM_Plex_Sans_Thai({
  weight: ["400", "500", "600", "700"],
  subsets: ["thai", "latin"],
  variable: "--font-plex-thai",
  display: "swap",
});

// ตัวเลขเงินในภาพจำลองใบเสร็จ
const plexMono = IBM_Plex_Mono({
  weight: ["500", "600"],
  subsets: ["latin"],
  variable: "--font-plex-mono",
  display: "swap",
});

const DESCRIPTION =
  "จดรายรับ-รายจ่ายง่ายๆ พิมพ์ “ค่าข้าว 60” หรือถ่ายรูปสลิป AI แยกยอด แยกหมวด และตัดงบให้ ใช้ฟรีบนเว็บ ไม่ต้องโหลดแอป เข้าสู่ระบบด้วย LINE";

// รูป Open Graph / Twitter มาจาก app/opengraph-image.png และ app/twitter-image.png (file convention)
// หน้าลูกที่ตั้ง openGraph / twitter เองต้อง spread BASE_OPEN_GRAPH (ดู lib/site.ts)
// title.template ใช้กับหน้าลูก เช่น /privacy → "นโยบายความเป็นส่วนตัว | JodNid"
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "JodNid (จดนิด) — จดรายจ่ายด้วย AI แค่พิมพ์หรือถ่ายสลิป",
    template: `%s | ${SITE_NAME}`,
  },
  description: DESCRIPTION,
  applicationName: SITE_NAME,
  alternates: { canonical: "/" },
  openGraph: {
    ...BASE_OPEN_GRAPH,
    url: "/",
    title: "JodNid (จดนิด) — จดรายจ่าย นิดเดียวจบ",
    description: DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "JodNid (จดนิด) — จดรายจ่าย นิดเดียวจบ",
    description: DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: "#f3f8f5",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="th" className={`${plexThai.variable} ${plexMono.variable}`}>
      <body className="bg-white text-forest antialiased">
        <Navbar />
        {children}
        <Footer />
      </body>
    </html>
  );
}