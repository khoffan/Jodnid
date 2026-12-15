import { FAQCategory } from "@/types/landing";
import React from "react";
import Button from "../ui/Button";

interface FAQSectionProps {
  faqData: FAQCategory[];
}

export const FAQSection: React.FC<FAQSectionProps> = ({ faqData }) => {
  return (
    <section id="faq" className="bg-white px-5 py-16 md:px-8 md:py-28">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-8 lg:flex-row lg:gap-16">
        <div className="lg:w-[380px] lg:shrink-0">
          <h2 className="mb-3 text-[32px] leading-[1.3] font-bold md:mb-4 md:text-[clamp(34px,3.6vw,48px)]">
            คำถามที่พบบ่อย
          </h2>
          <p className="mb-5 text-base leading-[1.65] text-ink-soft md:mb-7 md:text-[17px]">
            ไม่เจอคำตอบที่หา ลองเข้าไปใช้ดูได้เลย ใช้ฟรี
          </p>
          <Button variant="dark">เปิด JodNid</Button>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-7 md:gap-9">
          {faqData.map((category, catIndex) => (
            <div key={category.id}>
              <h3 className="mb-1 text-[13px] font-semibold tracking-[0.04em] text-primary-ink">{category.title}</h3>
              {category.items.map((item, itemIndex) => {
                const key = `${catIndex}-${itemIndex}`;

                // <details name> ของ browser: เปิดได้ทีละข้อในกลุ่ม ไม่ต้องใช้ JS — ข้อแรกเปิดไว้
                return (
                  <details key={key} name="faq" open={key === "0-0"} className="group border-b border-line">
                    <summary className="flex min-h-14 w-full cursor-pointer list-none items-center justify-between gap-4 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink [&::-webkit-details-marker]:hidden">
                      <span className="text-base leading-normal font-medium md:text-[17px]">{item.question}</span>
                      {/* + หมุนเป็น × ตอนเปิด */}
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-mint text-primary-ink transition-all duration-200 group-open:rotate-45 group-open:bg-forest group-open:text-white"
                      >
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 5v14M5 12h14" />
                        </svg>
                      </span>
                    </summary>
                    <p className="pb-[18px] text-sm leading-[1.7] text-ink-soft md:pr-11 md:pb-5 md:text-[15px]">
                      {item.answer}
                    </p>
                  </details>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
