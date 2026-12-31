import type { Metadata } from "next";
import React from "react";
import { BASE_OPEN_GRAPH, CONTACT_EMAIL } from "@/lib/site";

// ทุกข้อในหน้านี้อิงจากสิ่งที่ระบบทำจริง — แก้ระบบเรื่องข้อมูลผู้ใช้เมื่อไหร่ ต้องแก้หน้านี้และ EFFECTIVE_DATE ด้วย
// (เช่น เพิ่ม analytics, ขอ scope LINE เพิ่ม, เปลี่ยนที่เก็บรูป, เพิ่มปุ่มลบบัญชี)
const EFFECTIVE_DATE = "16 ธันวาคม 2569";

const TITLE = "นโยบายความเป็นส่วนตัว";
const DESCRIPTION =
  "JodNid เก็บข้อมูลอะไร ใช้ทำอะไร ส่งให้ใครบ้าง และคุณขอดู แก้ไข หรือลบข้อมูลของตัวเองได้อย่างไร";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/privacy" },
  openGraph: { ...BASE_OPEN_GRAPH, url: "/privacy", title: `${TITLE} | JodNid`, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: `${TITLE} | JodNid`, description: DESCRIPTION },
};

const Section: React.FC<{ id: string; title: string; children: React.ReactNode }> = ({ id, title, children }) => (
  <section id={id} className="scroll-mt-24 border-t border-line pt-8">
    <h2 className="mb-4 text-2xl leading-snug font-bold">{title}</h2>
    <div className="flex flex-col gap-4 text-base leading-[1.8] text-[#3a4a42]">{children}</div>
  </section>
);

const List: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ul className="flex list-disc flex-col gap-2 pl-6 marker:text-primary-ink">{children}</ul>
);

const sections = [
  { id: "collect", title: "1. ข้อมูลที่เราเก็บ" },
  { id: "use", title: "2. เราใช้ข้อมูลทำอะไร" },
  { id: "share", title: "3. ผู้ให้บริการภายนอกที่ได้รับข้อมูล" },
  { id: "storage", title: "4. คุกกี้และข้อมูลที่เก็บในเครื่องของคุณ" },
  { id: "retention", title: "5. ระยะเวลาเก็บข้อมูล" },
  { id: "rights", title: "6. สิทธิ์ของคุณ" },
  { id: "security", title: "7. ความปลอดภัย" },
  { id: "changes", title: "8. การเปลี่ยนแปลงนโยบาย" },
  { id: "contact", title: "9. ติดต่อเรา" },
];

export default function PrivacyPage() {
  return (
    <main className="px-5 py-12 md:px-8 md:py-20">
      <article className="mx-auto flex max-w-[760px] flex-col gap-10">
        <header>
          <p className="mb-3 text-sm font-semibold text-primary-ink">JodNid (จดนิด)</p>
          <h1 className="mb-4 text-[32px] leading-tight font-bold md:text-5xl">นโยบายความเป็นส่วนตัว</h1>
          <p className="text-sm text-ink-soft">มีผลตั้งแต่วันที่ {EFFECTIVE_DATE}</p>
          <p className="mt-6 text-lg leading-[1.8] text-[#3a4a42]">
            ทีมงาน JodNid (“เรา”) ให้บริการเว็บแอปจดรายรับ-รายจ่ายที่ jodnid.vercel.app นโยบายนี้อธิบายว่าเราเก็บข้อมูลอะไร
            ใช้ทำอะไร ส่งต่อให้ใคร และคุณมีสิทธิ์อะไรบ้างตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)
          </p>
        </header>

        <nav aria-label="สารบัญ" className="rounded-2xl border border-line bg-surface p-6">
          <p className="mb-3 text-sm font-semibold">สารบัญ</p>
          <ol className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="inline-flex min-h-11 items-center text-[15px] text-forest-line hover:text-primary-ink">
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <Section id="collect" title={sections[0].title}>
          <p><strong className="text-forest">ข้อมูลจากบัญชี LINE</strong> — เมื่อคุณเข้าสู่ระบบด้วย LINE เราได้รับ LINE user ID ชื่อที่แสดง รูปโปรไฟล์ และอีเมลที่ผูกกับบัญชี LINE (เฉพาะเมื่อคุณกดอนุญาตในหน้ายินยอมของ LINE) เราไม่ได้ขอเบอร์โทร หรือรายชื่อเพื่อนใน LINE</p>
          <p><strong className="text-forest">ข้อมูลที่คุณบันทึก</strong> — รายการรับ-จ่าย (ชื่อรายการ จำนวนเงิน หมวดหมู่ วันที่ และชื่อผู้รับเงินถ้ามีในสลิป) งบประมาณรายเดือน รายการประจำ และหมวดหมู่ที่คุณสร้างเอง</p>
          <p><strong className="text-forest">รูปสลิปและใบเสร็จ</strong> — รูปที่คุณสแกนจะถูกเก็บไว้แนบกับรายการ เพื่อให้คุณย้อนกลับมาดูได้</p>
          <p><strong className="text-forest">ข้อมูลทางเทคนิค</strong> — ข้อมูลการเข้าสู่ระบบ (session) ข้อมูลสำหรับส่งการแจ้งเตือนถ้าคุณเปิดใช้ ประวัติการแจ้งเตือนที่แสดงในแอป และบันทึกการทำงานของระบบ (log) เพื่อตรวจหาข้อผิดพลาด ซึ่งอาจมีข้อความบางส่วนที่ระบบอ่านได้จากใบเสร็จของคุณ</p>
          <p>เราไม่เก็บเลขบัญชีธนาคาร รหัสผ่าน หรือข้อมูลบัตร และไม่ได้เชื่อมต่อกับบัญชีธนาคารของคุณ</p>
        </Section>

        <Section id="use" title={sections[1].title}>
          <List>
            <li>อ่านข้อความหรือรูปที่คุณส่ง แล้วแยกเป็นรายการ ยอดเงิน และหมวดหมู่ให้คุณตรวจก่อนบันทึก</li>
            <li>บันทึกรายการ ตัดยอดจากงบประมาณ และสรุปผลรายวัน รายเดือน และกราฟเทียบแต่ละเดือน</li>
            <li>ส่งการแจ้งเตือน เช่น เตือนให้จด งบใกล้หมด หรือสรุปประจำเดือน (ส่งไปที่เครื่องเฉพาะเมื่อคุณเปิดการแจ้งเตือน และเก็บไว้ในรายการแจ้งเตือนในแอปเสมอ)</li>
            <li>ดูแลระบบ แก้ไขข้อผิดพลาด และปรับปรุงความแม่นยำในการอ่านใบเสร็จ</li>
          </List>
          <p>เราไม่ขายข้อมูลของคุณ ไม่ใช้ข้อมูลเพื่อโฆษณา และไม่มีเครื่องมือวิเคราะห์หรือติดตามพฤติกรรม (analytics / tracker) ของบุคคลภายนอกบนเว็บแอปและหน้านี้</p>
        </Section>

        <Section id="share" title={sections[2].title}>
          <p>เพื่อให้บริการทำงานได้ เราส่งข้อมูลให้ผู้ให้บริการต่อไปนี้ เฉพาะส่วนที่จำเป็นต่อหน้าที่ของแต่ละราย</p>
          <List>
            <li><strong className="text-forest">LINE</strong> — ยืนยันตัวตนตอนเข้าสู่ระบบ</li>
            <li><strong className="text-forest">Typhoon (opentyphoon.ai)</strong> — ผู้ให้บริการ AI ที่อ่านข้อความและรูปสลิปที่คุณส่ง เพื่อแยกรายการ ยอดเงิน และหมวดหมู่ รวมถึงเขียนคำแนะนำในสรุปรายเดือนจากตัวเลขสรุปการใช้จ่าย</li>
            <li><strong className="text-forest">Cloudinary</strong> — เก็บรูปสลิปและใบเสร็จที่แนบกับรายการ</li>
            <li><strong className="text-forest">ผู้ให้บริการเซิร์ฟเวอร์และฐานข้อมูล</strong> — โฮสต์ระบบหลังบ้านและเก็บข้อมูลบัญชีและรายการของคุณ</li>
            <li><strong className="text-forest">Vercel</strong> — โฮสต์หน้าเว็บ</li>
            <li><strong className="text-forest">บริการแจ้งเตือนของเบราว์เซอร์</strong> (เช่น Google, Apple, Mozilla) — ส่งการแจ้งเตือนไปยังเครื่องของคุณ เฉพาะเมื่อเปิดการแจ้งเตือน</li>
          </List>
          <p>ผู้ให้บริการบางรายอาจเก็บหรือประมวลผลข้อมูลบนเซิร์ฟเวอร์นอกประเทศไทย การจัดการข้อมูลในส่วนของผู้ให้บริการแต่ละรายเป็นไปตามนโยบายความเป็นส่วนตัวของผู้ให้บริการนั้น</p>
          <p>นอกจากนี้ เราจะเปิดเผยข้อมูลเมื่อกฎหมายกำหนดหรือมีคำสั่งจากหน่วยงานที่มีอำนาจเท่านั้น</p>
        </Section>

        <Section id="storage" title={sections[3].title}>
          <List>
            <li><strong className="text-forest">คุกกี้ session</strong> — เก็บสถานะการเข้าสู่ระบบของคุณไว้ 30 วัน จะได้ไม่ต้องเข้าสู่ระบบใหม่ทุกครั้ง เป็นคุกกี้ที่จำเป็นต่อการใช้งาน และสคริปต์บนหน้าเว็บอ่านค่าไม่ได้</li>
            <li><strong className="text-forest">ข้อมูลในเครื่อง (local storage)</strong> — ชื่อและรูปโปรไฟล์ล่าสุดเพื่อให้เปิดแอปได้ตอนออฟไลน์ และรายการที่จดไว้ตอนไม่มีอินเทอร์เน็ตซึ่งรอส่งขึ้นระบบ</li>
          </List>
          <p>เราไม่ใช้คุกกี้โฆษณาหรือคุกกี้ติดตามข้ามเว็บไซต์ คุณลบข้อมูลเหล่านี้ได้จากการตั้งค่าเบราว์เซอร์ แต่จะต้องเข้าสู่ระบบใหม่ และรายการที่ยังไม่ได้ส่งขึ้นระบบจะหายไป</p>
        </Section>

        <Section id="retention" title={sections[4].title}>
          <p>เราเก็บข้อมูลบัญชี รายการ และรูปใบเสร็จไว้ตลอดระยะเวลาที่คุณใช้บริการ หรือจนกว่าคุณจะลบบัญชี เมื่อลบบัญชี ระบบจะลบข้อมูลทั้งหมดของคุณ รวมถึงรูปใบเสร็จทุกรูปทันที</p>
          <p>ส่วนรายการที่คุณลบทีละรายการในแอปจะถูกลบออกจากฐานข้อมูลทันที แต่รูปใบเสร็จที่เคยแนบกับรายการนั้นยังถูกเก็บไว้จนกว่าคุณจะลบบัญชี หรือติดต่อเราให้ลบตามช่องทางในข้อ 9</p>
          <p>ผลที่ระบบอ่านจากรูปสลิป/ใบเสร็จระหว่างรอคุณตรวจ (กรณีส่งรูปแล้วปิดแอป) เก็บไว้จนกว่าคุณจะบันทึกหรือกดทิ้ง และไม่เกิน 7 วัน หลังจากนั้นระบบลบให้อัตโนมัติ</p>
          <p>session หมดอายุใน 30 วัน หรือทันทีเมื่อคุณออกจากระบบ ส่วนบันทึกการทำงานของระบบ (log) เราเก็บไว้เท่าที่จำเป็นต่อการดูแลและแก้ไขปัญหาของระบบ</p>
        </Section>

        <Section id="rights" title={sections[5].title}>
          <p>ตาม PDPA คุณมีสิทธิ์ขอเข้าถึงและขอสำเนาข้อมูล ขอแก้ไขข้อมูลให้ถูกต้อง ขอให้ลบหรือระงับการใช้ข้อมูล คัดค้านการประมวลผล ขอรับข้อมูลในรูปแบบที่อ่านได้ด้วยเครื่อง และถอนความยินยอมได้ทุกเมื่อ</p>
          <p>สิ่งที่คุณทำเองได้ทันทีในแอป:</p>
          <List>
            <li><strong className="text-forest">ลบบัญชีและข้อมูลทั้งหมด</strong> ที่หน้า “บัญชีของฉัน” ในเว็บแอป (ลบถาวร กู้คืนไม่ได้)</li>
            <li>แก้ไขหรือลบรายการแต่ละรายการ</li>
            <li>ดาวน์โหลดประวัติรายการเป็นไฟล์ CSV</li>
            <li>ปิดการแจ้งเตือน และออกจากระบบ</li>
            <li>ยกเลิกการเชื่อมต่อ JodNid กับบัญชี LINE ได้จากการตั้งค่าบัญชีในแอป LINE</li>
          </List>
          <p>ถ้าต้องการใช้สิทธิ์ข้ออื่น หรือลบบัญชีด้วยตัวเองไม่ได้ ติดต่อเราตามช่องทางในข้อ 9 เราจะตอบกลับโดยเร็วและภายในระยะเวลาที่กฎหมายกำหนด</p>
          <p>หากเห็นว่าเราจัดการข้อมูลไม่เป็นไปตามกฎหมาย คุณมีสิทธิ์ร้องเรียนต่อสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (สคส.)</p>
        </Section>

        <Section id="security" title={sections[6].title}>
          <p>ข้อมูลทั้งหมดส่งผ่านการเชื่อมต่อที่เข้ารหัส (HTTPS) ระบบเก็บโทเคนการเข้าสู่ระบบในรูปที่เข้ารหัสแบบทางเดียว (hash) ไม่ใช่ค่าจริง และผู้ใช้แต่ละคนเข้าถึงได้เฉพาะข้อมูลของตัวเอง</p>
          <p>อย่างไรก็ตาม ไม่มีระบบใดปลอดภัยได้ 100% หากเกิดเหตุละเมิดข้อมูลที่กระทบคุณ เราจะแจ้งตามที่กฎหมายกำหนด</p>
        </Section>

        <Section id="changes" title={sections[7].title}>
          <p>เราอาจปรับปรุงนโยบายนี้เมื่อบริการเปลี่ยนไป ฉบับล่าสุดจะอยู่ที่หน้านี้เสมอพร้อมวันที่มีผล หากเปลี่ยนแปลงในสาระสำคัญ เราจะแจ้งให้ทราบผ่านหน้านี้หรือในแอป</p>
        </Section>

        <Section id="contact" title={sections[8].title}>
          <p>ทีมงาน JodNid</p>
          <p>
            อีเมล:{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-primary-ink underline underline-offset-4">
              {CONTACT_EMAIL}
            </a>
          </p>
        </Section>
      </article>
    </main>
  );
}
