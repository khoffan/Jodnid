import React from "react";
import Link from "next/link";
import Image from "next/image";

const footerLinks = [
  { label: "ฟีเจอร์", href: "/#features" },
  { label: "วิธีใช้งาน", href: "/#how-it-works" },
  { label: "คำถามที่พบบ่อย", href: "/#faq" },
  { label: "นโยบายความเป็นส่วนตัว", href: "/privacy" },
];

const Footer: React.FC = () => {
  return (
    <footer className="border-t border-line px-5 py-8 md:px-8 md:py-10">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-5 text-sm text-ink-soft">
        <div className="flex items-center gap-2.5">
          <Image src="/logo-mark.png" alt="" width={28} height={28} className="h-7 w-7 rounded-lg" />
          <span className="font-semibold text-forest">JodNid</span>
          <span>© 2026</span>
        </div>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 md:gap-x-6">
          {footerLinks.map((link) => (
            <li key={link.label}>
              <Link href={link.href} className="inline-flex min-h-11 items-center transition-colors hover:text-primary-ink">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
};

export default Footer;
