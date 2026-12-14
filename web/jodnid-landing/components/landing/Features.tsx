import React from "react";
import { FeatureItem } from "@/types/landing";

// กรอบภาพย่อของแต่ละฟีเจอร์ (หน้าจอจำลอง ไม่ใช่รูป)
const Frame: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = "" }) => (
  <div aria-hidden="true" className={`h-[132px] rounded-xl border border-line bg-white p-4 ${className}`}>
    {children}
  </div>
);

const Chip: React.FC<{ children: React.ReactNode; icon: React.ReactNode }> = ({ children, icon }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#dde3e0] px-3 py-2 text-[13px]">
    <svg className="h-3.5 w-3.5 text-primary-ink" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {icon}
    </svg>
    {children}
  </span>
);

const BudgetRow: React.FC<{ label: string; pct: number; over?: boolean }> = ({ label, pct, over }) => (
  <div>
    <div className={`mb-1 flex justify-between ${over ? "font-semibold text-warn" : ""}`}>
      <span>{label}</span>
      <span className="font-mono">{pct}%</span>
    </div>
    <div className="h-1.5 rounded-full bg-[#e9eeeb]">
      <div className={`h-full rounded-full ${over ? "bg-warn-bar" : "bg-primary"}`} style={{ width: `${Math.min(pct, 100)}%` }} />
    </div>
  </div>
);

const months = [
  { label: "ก.ค.", h: 52 },
  { label: "ส.ค.", h: 70 },
  { label: "ก.ย.", h: 46 },
  { label: "ต.ค.", h: 62 },
  { label: "พ.ย.", h: 58 },
  { label: "ธ.ค.", h: 84, current: true },
];

const features: FeatureItem[] = [
  {
    title: "พิมพ์เร็ว จดได้หลายรายการ",
    desc: "พิมพ์ชื่อกับยอดได้เลย บันทึกทันที แล้ว AI จัดหมวดให้ตามหลังโดยไม่ต้องรอ",
    visual: (
      <Frame className="flex flex-col justify-center gap-3">
        <div className="rounded-lg border-[1.5px] border-primary px-3 py-2.5 text-[15px]">
          ค่าข้าว 60 กาแฟ 45
          <span className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 bg-forest" />
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-md bg-primary-soft px-2.5 py-1 text-[13px] text-[#046b2d]">ค่าข้าว <span className="font-mono">60</span></span>
          <span className="rounded-md bg-primary-soft px-2.5 py-1 text-[13px] text-[#046b2d]">กาแฟ <span className="font-mono">45</span></span>
        </div>
      </Frame>
    ),
  },
  {
    title: "สแกนสลิปและใบเสร็จ",
    desc: "อ่านได้ทั้งสลิปโอนเงินและใบเสร็จร้านค้า แยก VAT และหักส่วนลดให้ ยอดที่ตัดงบจึงตรงกับที่จ่ายจริง",
    visual: (
      <Frame className="flex items-center gap-3.5">
        <div className="h-24 w-16 shrink-0 rounded-md border border-[#dde3e0] bg-[repeating-linear-gradient(180deg,#fff_0_9px,#eef2f0_9px_11px)]" />
        <svg className="h-5 w-5 shrink-0 text-[#9aa9a1]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
        <div className="flex flex-1 flex-col gap-1.5 font-mono text-xs">
          <div className="flex justify-between"><span>รายการ</span><span>3</span></div>
          <div className="flex justify-between"><span>ส่วนลด</span><span>-20.00</span></div>
          <div className="flex justify-between font-semibold text-[#046b2d]"><span>สุทธิ</span><span>412.00</span></div>
        </div>
      </Frame>
    ),
  },
  {
    title: "งบรายหมวด พร้อมแจ้งเตือน",
    desc: "ตั้งงบแยกหมวด ระบบตัดยอดทุกครั้งที่จด และเตือนผ่านแจ้งเตือนเมื่อคาดว่างบจะเกินก่อนสิ้นเดือน",
    visual: (
      <Frame className="flex flex-col justify-center gap-3 text-[13px]">
        <BudgetRow label="อาหาร" pct={66} />
        <BudgetRow label="เดินทาง" pct={38} />
        <BudgetRow label="ช้อปปิ้ง · เกินงบ" pct={112} over />
      </Frame>
    ),
  },
  {
    title: "สรุปรายวัน รายเดือน เทียบย้อนหลัง",
    desc: "ดูยอดแยกตามหมวด กราฟเทียบแต่ละเดือน ค้นหาประวัติ และ export เป็น CSV เปิดใน Excel ได้",
    visual: (
      <Frame className="flex items-end gap-3.5 px-5">
        {months.map((m) => (
          <div key={m.label} className="flex flex-1 flex-col items-center gap-1.5">
            <div className={`w-full rounded ${m.current ? "bg-primary" : "bg-mint-line"}`} style={{ height: m.h }} />
            <span className={`text-[11px] ${m.current ? "font-semibold" : "text-[#6b7b73]"}`}>{m.label}</span>
          </div>
        ))}
      </Frame>
    ),
  },
  {
    title: "รายการประจำ จดให้เอง",
    desc: "ค่าเช่า ค่าเน็ต ค่าสมาชิก ตั้งครั้งเดียว ถึงวันระบบจดให้และแจ้งให้รู้",
    visual: (
      <Frame className="flex flex-col justify-center gap-2.5">
        {[
          { name: "ค่าเน็ตบ้าน", day: "ทุกวันที่ 5", amount: "599" },
          { name: "ค่าห้อง", day: "ทุกวันที่ 1", amount: "4,500" },
        ].map((r) => (
          <div key={r.name} className="flex items-center justify-between rounded-lg bg-surface px-3 py-2.5 text-sm">
            <span>{r.name}</span>
            <span className="text-[13px] text-[#6b7b73]">
              {r.day} · <span className="font-mono text-forest">{r.amount}</span>
            </span>
          </div>
        ))}
      </Frame>
    ),
  },
  {
    title: "ใช้เหมือนแอป แม้เน็ตหลุด",
    desc: "เพิ่มลงหน้าจอโฮมแล้วเปิดเหมือนแอป จดไว้ตอนไม่มีเน็ต ระบบส่งขึ้นให้เมื่อกลับมาออนไลน์",
    visual: (
      <Frame className="flex flex-wrap content-center gap-2">
        <Chip icon={<path d="M2 8.8a15 15 0 0 1 20 0M5 12.6a10 10 0 0 1 14 0M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M3 3l18 18" />}>จดตอนออฟไลน์</Chip>
        <Chip icon={<><rect x="6" y="2" width="12" height="20" rx="2" /><path d="M12 18h.01" /></>}>เพิ่มลงหน้าจอโฮม</Chip>
        <Chip icon={<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />}>แจ้งเตือนบนเครื่อง</Chip>
      </Frame>
    ),
  },
];

const Features: React.FC = () => {
  return (
    <section id="features" className="px-5 py-16 md:px-8 md:py-28">
      <div className="mx-auto max-w-[1200px]">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 md:mb-14 md:gap-6">
          <h2 className="max-w-[640px] text-[32px] leading-[1.3] font-bold md:text-[clamp(34px,3.6vw,48px)]">
            ทุกอย่างที่ต้องใช้ในการจด <br className="hidden md:block" />
            อยู่ในหน้าเดียว
          </h2>
          <p className="max-w-[420px] text-base leading-[1.65] text-ink-soft md:text-[17px]">
            ไม่ต้องสลับแอป ไม่ต้องกรอกฟอร์มยาวๆ จดแบบไหนสะดวกก็ใช้แบบนั้น
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {features.map((feature) => (
            <div key={feature.title} className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5 md:p-7">
              {feature.visual}
              <div>
                <h3 className="mb-1.5 text-[19px] font-semibold md:mb-2 md:text-xl">{feature.title}</h3>
                <p className="text-[15px] leading-[1.65] text-ink-soft">{feature.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Features;
