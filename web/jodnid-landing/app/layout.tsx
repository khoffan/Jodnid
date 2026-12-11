import type { Metadata } from "next";
import { Inter, Noto_Sans_Thai } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const notoThai = Noto_Sans_Thai({
  subsets: ["thai"],
  variable: "--font-noto-thai",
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
    <html lang="th" className={`${inter.variable} ${notoThai.variable}`}>
      <body className="bg-white text-slate-900 antialiased">
        <Navbar />
        {children}
        <Footer />
      </body>
    </html>
  );
}