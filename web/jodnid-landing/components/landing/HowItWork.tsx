import React from "react";
import { StepItem } from "@/types/landing";

const steps: StepItem[] = [
  {
    number: "01",
    title: "เข้าสู่ระบบด้วย LINE",
    desc: "ไม่ต้องสมัครสมาชิกใหม่ ตั้งงบรายเดือนไม่กี่ขั้นตอนก็เริ่มได้",
  },
  {
    number: "02",
    title: "พิมพ์หรือถ่ายสลิป",
    desc: "AI แยกยอด แยกหมวด แสดงให้ตรวจก่อน ไม่มีอะไรถูกบันทึกจนกว่าคุณจะกด",
  },
  {
    number: "03",
    title: "ดูสรุปและงบที่เหลือ",
    desc: "เห็นงบแต่ละหมวดทันที กดเลิกทำได้ถ้าจดผิด แก้ย้อนหลังได้ทุกรายการ",
  },
];

const HowItWorks: React.FC = () => {
  return (
    <section id="how-it-works" className="bg-forest px-5 py-16 text-white md:px-8 md:py-[104px]">
      <div className="mx-auto max-w-[1200px]">
        <h2 className="mb-8 text-[32px] leading-[1.3] font-bold md:mb-14 md:text-[clamp(34px,3.6vw,48px)]">
          เริ่มได้ใน 3 ขั้นตอน
        </h2>
        <ol className="grid gap-8 md:grid-cols-3 md:gap-10">
          {steps.map((step, idx) => (
            <li
              key={step.number}
              className={`border-t-2 pt-5 md:pt-6 ${idx === 0 ? "border-primary" : "border-forest-line"}`}
            >
              <p className="mb-4 font-mono text-sm text-primary">{step.number}</p>
              <h3 className="mb-2.5 text-[22px] font-semibold">{step.title}</h3>
              <p className="text-base leading-[1.65] text-forest-mute">{step.desc}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
};

export default HowItWorks;
