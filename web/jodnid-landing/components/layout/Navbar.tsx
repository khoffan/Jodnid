"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import Button from "../ui/Button";
import { NavItem } from "@/types/landing";

const navLinks: NavItem[] = [
  { label: "ฟีเจอร์", href: "#features" },
  { label: "วิธีใช้งาน", href: "#how-it-works" },
];

const Navbar: React.FC = () => {
  return (
    <nav className="fixed top-0 w-full z-50 bg-white backdrop-blur-lg border-b border-gray-100">
      <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 group">
          <Image
            src="/logo-mark.png"
            alt="JodNid"
            width={40}
            height={40}
            priority
            className="w-10 h-10 rounded-2xl shadow-lg shadow-primary-soft-strong group-hover:rotate-6 transition-transform"
          />
          <span className="font-black text-2xl tracking-tighter text-slate-900">JodNid</span>
        </Link>

        {/* Desktop Links */}
        <div className="hidden md:flex items-center gap-10">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-sm font-bold text-slate-500 hover:text-primary-ink transition-colors"
            >
              {link.label}
            </Link>
          ))}
          <Button size="sm" variant="line">เพิ่มเพื่อน</Button>
          <Button size="sm" variant="web" navigate="https://jodnid.vercel.app" imageSrc="/internet.png" >เริ่มเลย</Button>
        </div>

        {/* Mobile Button (Simple Version) */}
        <div className="md:hidden">
          <Button size="sm" variant="line">เริ่มเลย</Button>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;