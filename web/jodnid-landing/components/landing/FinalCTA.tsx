import React from "react";
import Button from "../ui/Button";

const FinalCTA: React.FC = () => {
  return (
    <section className="px-5 pb-14 md:px-8 md:pb-24">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-8 rounded-[20px] bg-primary px-6 py-8 md:rounded-3xl md:px-14 md:py-16">
        <div className="max-w-[640px]">
          <h2 className="mb-2.5 text-[26px] leading-[1.35] font-bold text-forest md:text-[clamp(30px,3vw,40px)] md:leading-[1.3]">
            เริ่มจดตั้งแต่วันนี้ ใช้เวลาไม่ถึงนาที
          </h2>
          <p className="text-[17px] text-[#1f3b2b]">เข้าสู่ระบบด้วย LINE แล้วพิมพ์รายการแรกได้เลย</p>
        </div>
        <Button size="lg" variant="dark" className="w-full md:w-auto">
          เริ่มใช้งานฟรี
        </Button>
      </div>
    </section>
  );
};

export default FinalCTA;
