import React from "react";
import Button from "../ui/Button";
import HeroMockup from "./HeroMockup";

const CheckIcon = () => (
  <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

const trustPoints = ["ไม่ต้องผูกบัญชีธนาคาร", "ใช้ได้ทั้งมือถือและคอม", "เพิ่มลงหน้าจอโฮมได้"];

const Hero: React.FC = () => {
  return (
    <section id="top" className="bg-mint px-5 pt-10 pb-14 md:px-8 md:pt-[88px] md:pb-24">
      <div className="mx-auto flex max-w-[1200px] flex-col items-center gap-10 lg:flex-row lg:gap-16">
        <div className="w-full min-w-0 flex-1">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-mint-line bg-white px-3 py-1.5 text-sm font-medium text-primary-ink">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-primary" />
            ใช้ฟรี · ไม่ต้องโหลดแอป
          </div>
          <h1 className="mb-6 text-[46px] leading-[1.2] font-bold tracking-[-0.01em] md:text-[clamp(48px,5.6vw,76px)]">
            จดรายจ่าย
            <br />
            <span className="text-primary-ink">นิดเดียวจบ</span>
          </h1>
          <p className="mb-7 max-w-[520px] text-[17px] leading-[1.65] text-[#44544c] md:mb-9 md:text-xl">
            พิมพ์ “ค่าข้าว 60” หรือถ่ายรูปสลิป AI แยกยอด แยกหมวด และตัดงบให้ คุณแค่ตรวจแล้วกดบันทึก
          </p>
          <div className="mb-6 flex flex-col gap-3 sm:flex-row md:mb-8">
            <Button size="lg">
              เริ่มใช้งานฟรีด้วย LINE
              <svg aria-hidden="true" className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Button>
            <Button size="lg" variant="outline" navigate="#how-it-works">
              ดูวิธีใช้งาน
            </Button>
          </div>
          <ul className="flex flex-col gap-2 text-sm text-ink-soft sm:flex-row sm:flex-wrap sm:gap-x-6">
            {trustPoints.map((point) => (
              <li key={point} className="inline-flex items-center gap-1.5">
                <span className="text-primary-ink">
                  <CheckIcon />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex w-full min-w-0 flex-1 justify-center">
          <HeroMockup />
        </div>
      </div>
    </section>
  );
};

export default Hero;
