import React from "react";
import Link from "next/link";
import Image from "next/image";
import Button from "../ui/Button";
import { NavItem } from "@/types/landing";

const navLinks: NavItem[] = [
  // ขึ้นต้นด้วย "/" ให้ใช้ได้จากหน้าอื่นด้วย (เช่น /privacy)
  { label: "ฟีเจอร์", href: "/#features" },
  { label: "วิธีใช้งาน", href: "/#how-it-works" },
  { label: "คำถามที่พบบ่อย", href: "/#faq" },
];

const Navbar: React.FC = () => {
  return (
    <nav className="sticky top-0 z-50 w-full border-b border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-5 md:h-[72px] md:px-8">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2.5 text-forest">
          <Image
            src="/logo-mark.png"
            alt="JodNid"
            width={36}
            height={36}
            priority
            className="h-9 w-9 rounded-[10px]"
          />
          <span className="text-[19px] font-bold md:text-xl">
            JodNid <span className="font-medium text-ink-soft">จดนิด</span>
          </span>
        </Link>

        <div className="flex items-center gap-8">
          {/* ลิงก์ในหน้า — ซ่อนบนมือถือ เหลือแค่ปุ่มเข้าใช้งาน */}
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="hidden text-[15px] font-medium text-forest-line transition-colors hover:text-primary-ink md:inline"
            >
              {link.label}
            </Link>
          ))}
          <Button size="sm" variant="dark">
            เข้าใช้งาน
          </Button>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
