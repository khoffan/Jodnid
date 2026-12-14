import React from "react";

// ภาพจำลอง flow: ใบเสร็จ → ตรวจรายการก่อนบันทึก → งบที่เหลือ
// ตัวเลขเป็นตัวอย่าง แต่คำนวณให้ตรงกัน: 85 − ส่วนลด 5 = 80 กระจายตามสัดส่วน (47.65 + 32.35)
// มือถือ: เรียงบนลงล่าง / จอใหญ่: วางเยื้องกันในกล่อง 540×470
const HeroMockup: React.FC = () => {
  return (
    <div aria-hidden="true" className="relative h-[640px] w-[350px] max-w-full lg:h-[470px] lg:w-[540px]">
      {/* ใบเสร็จ */}
      <div className="absolute top-0 left-0 w-[200px] -rotate-4 rounded-md border border-line bg-white px-4 pt-[18px] pb-[22px] shadow-[0_12px_32px_rgba(19,32,26,0.10)] lg:top-6 lg:w-[230px] lg:px-5 lg:pt-[22px] lg:pb-[26px]">
        <p className="mb-0.5 text-center text-[13px] font-semibold">ใบเสร็จรับเงิน</p>
        <p className="mb-3.5 text-center font-mono text-[11px] text-[#6b7b73]">14/12/69 12:31</p>
        <div className="flex flex-col gap-1.5 border-y border-dashed border-[#bcc7c1] py-2.5 font-mono text-[11px] lg:text-xs">
          <div className="flex justify-between"><span>ข้าวมันไก่</span><span>50.00</span></div>
          <div className="flex justify-between"><span>ชาเย็น</span><span>35.00</span></div>
          <div className="flex justify-between text-[#6b7b73]"><span>ส่วนลด</span><span>-5.00</span></div>
          <div className="flex justify-between text-[#6b7b73]"><span>VAT 7% (รวมแล้ว)</span><span>5.23</span></div>
        </div>
        <div className="flex justify-between pt-2.5 font-mono text-sm font-semibold"><span>รวม</span><span>80.00</span></div>
      </div>

      {/* ตรวจก่อนบันทึก */}
      <div className="absolute top-[225px] right-0 flex w-[280px] flex-col gap-3.5 rounded-2xl bg-white p-[18px] shadow-[0_24px_48px_rgba(19,32,26,0.16)] lg:top-0 lg:w-[300px] lg:p-5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[15px] font-semibold">ตรวจก่อนบันทึก</span>
          <span className="rounded-md bg-primary-soft px-2 py-0.5 text-xs font-medium text-[#046b2d]">ยอดตรงกับใบเสร็จ</span>
        </div>
        <div className="flex flex-col gap-2.5">
          {[
            { name: "ข้าวมันไก่", amount: "47.65" },
            { name: "ชาเย็น", amount: "32.35" },
          ].map((row) => (
            <div key={row.name} className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#fff4e5] text-warn">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 11h16M5 11a7 7 0 0 0 14 0M9 4v3M12 3v4M15 4v3" />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{row.name}</p>
                <p className="text-xs text-[#6b7b73]">อาหารและเครื่องดื่ม</p>
              </div>
              <span className="font-mono text-sm font-semibold">{row.amount}</span>
            </div>
          ))}
        </div>
        <p className="rounded-lg bg-mint px-2.5 py-2 text-xs leading-normal text-[#5b6b63]">
          ส่วนลด 5 บาทกระจายลงทุกรายการแล้ว · VAT รวมในราคาแล้ว ไม่บวกซ้ำ
        </p>
        <div className="flex min-h-11 items-center justify-center rounded-[10px] bg-primary text-[15px] font-bold text-forest">
          บันทึก 2 รายการ · ฿80.00
        </div>
      </div>

      {/* งบที่เหลือ */}
      <div className="absolute bottom-0 left-0 w-[290px] rounded-[14px] bg-forest px-[18px] py-4 text-white shadow-[0_16px_32px_rgba(19,32,26,0.2)] lg:right-6 lg:left-auto lg:w-[300px]">
        <div className="mb-2.5 flex justify-between text-[13px]">
          <span className="text-forest-mute">งบอาหาร เดือนนี้</span>
          <span className="font-mono">3,320 / 5,000</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-[#2b3a33]">
          <div className="h-full w-[66%] rounded-full bg-primary" />
        </div>
        <p className="mt-2 text-xs text-forest-mute">เหลือ ฿1,680 ใช้ได้อีกวันละประมาณ ฿98</p>
      </div>
    </div>
  );
};

export default HeroMockup;
