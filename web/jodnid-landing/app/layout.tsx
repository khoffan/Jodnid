import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans_Thai } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";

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

export const metadata: Metadata = {
  title: "JodNid - จดบันทึกรายจ่ายง่ายๆ ด้วย AI",
  description: "สแกนสลิป แยก VAT และทำสรุปบัญชีอัตโนมัติด้วยพลัง AI",
  openGraph: {
    title: "JodNid - จดง่าย นิดเดียว",
    description: "จดรายจ่ายด้วยข้อความหรือรูปสลิป ไม่ต้องโหลดแอปเพิ่ม",
    images: [{ url: "/og-image.png", width: 1200, height: 630 }],
  },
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