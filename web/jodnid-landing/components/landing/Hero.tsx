import React from "react";
import Button from "../ui/Button";

const Hero: React.FC = () => {
  return (
    <section className="relative pt-20 pb-16 px-6 overflow-hidden bg-linear-to-b from-primary/90 to-white">
      <div className="max-w-5xl mx-auto text-center relative z-10">
        <div className="inline-block px-4 py-1.5 mt-6 mb-6 rounded-full bg-primary-soft-strong text-primary-ink text-xs font-bold uppercase tracking-widest">
          The Smartest AI Bookkeeper
        </div>
        <h1 className="text-5xl md:text-8xl font-black mb-8 leading-[1.1] tracking-tight">
          จดบัญชีง่าย ๆ <br />
          <span className="text-transparent bg-clip-text bg-linear-to-r from-primary to-primary-ink">แค่พิมพ์หรือถ่ายสลิป</span>
        </h1>
        <p className="text-gray-500 text-lg md:text-xl mb-10 max-w-2xl mx-auto">
          AI อ่านสลิป แยกหมวด และตัดงบให้อัตโนมัติ
          เปิดบนเว็บแล้วเพิ่มลงหน้าจอโฮมได้เลย ไม่ต้องโหลดแอปจาก Store
        </p>
        <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
          <Button size="lg">เริ่มใช้งานฟรี</Button>
          <Button size="lg" variant="secondary" navigate="#how-it-works">วิธีใช้งาน</Button>
        </div>
      </div>
    </section>
  );
};

export default Hero;