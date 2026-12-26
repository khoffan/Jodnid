import Hero from "@/components/landing/Hero";
import Features from "@/components/landing/Features";
import HowItWork from "@/components/landing/HowItWork";
import FinalCTA from "@/components/landing/FinalCTA";
import { FAQSection } from "@/components/landing/FAQSection";
import { FAQCategory, FAQItem } from "@/types/landing";
import { APP_URL } from "@/components/ui/Button";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export default function Home() {
  const faqData: FAQCategory[] = [
    {
      id: "general",
      title: "การใช้งานทั่วไป",
      items: [
        {
          question: "JodNid (จดนิด) คืออะไร?",
          answer:
            "JodNid คือผู้ช่วยบันทึกรายรับ-รายจ่ายส่วนตัวอัจฉริยะบนเว็บ ใช้ได้ทั้งมือถือและคอมพิวเตอร์ และเพิ่มลงหน้าจอโฮมให้เปิดเหมือนแอปได้โดยไม่ต้องโหลดจาก Store เพียงแค่พิมพ์ข้อความหรือถ่ายรูปสลิป AI ของเราจะจัดการบันทึกและจำแนกหมวดหมู่ให้คุณทันทีภายในไม่กี่วินาที",
        },
        {
          question: "ต้องสมัครใช้งานอย่างไร เสียเงินไหม?",
          answer:
            "ใช้งานได้ฟรี เปิดเว็บ JodNid แล้วเข้าสู่ระบบด้วยบัญชี LINE (ไม่ต้องสมัครสมาชิกใหม่) ตั้งงบประมาณรายเดือนไม่กี่ขั้นตอน ก็เริ่มจดได้เลย โดยไม่ต้องผูกบัญชีธนาคารใดๆ ครับ",
        },
      ],
    },
    {
      id: "ai-features",
      title: "ฟีเจอร์และการทำงานของ AI",
      items: [
        {
          question: "พิมพ์บอก JodNid แบบไหนได้บ้าง?",
          answer:
            'พิมพ์ได้อย่างอิสระเหมือนคุยกับเพื่อนเลยครับ เช่น "กินกะเพราไก่ไข่ดาว 60 บาท", "ซื้อกาแฟไป 120", หรือ "เงินเดือนออก 35,000" ระบบ AI ของเราฉลาดพอที่จะแยกแยะได้เองว่าเป็นรายรับหรือรายจ่าย และวิเคราะห์หมวดหมู่ให้เสร็จสรรพ',
        },
        {
          question: 'ส่งรูปภาพ "สลิปโอนเงิน" ให้ช่วยจดได้ไหม?',
          answer:
            "ได้แน่นอนครับ! JodNid มีระบบ OCR และ AI อัจฉริยะ เพียงคุณถ่ายหรือเลือกรูปสลิปธนาคาร ระบบจะช่วยอ่านชื่อร้าน ยอดเงิน และวิเคราะห์หมวดหมู่รายจ่ายให้อัตโนมัติ พร้อมแสดงรายการให้คุณตรวจสอบความถูกต้องก่อนบันทึก",
        },
        {
          question: "ถ้า AI วิเคราะห์หมวดหมู่หรือยอดเงินผิดพลาด ต้องทำอย่างไร?",
          answer:
            "ก่อนบันทึก JodNid จะแสดงรายการที่อ่านได้ให้คุณตรวจสอบ หากมีรายการขยะ (เช่น VAT หรือ ยอดโอนซ้ำ) หรือหมวดหมู่ไม่ตรงใจ คุณสามารถลบหรือแก้ไขได้ทันที และแก้ไขรายการย้อนหลังได้จากหน้ารายการของฉัน",
        },
      ],
    },
    {
      id: "dashboard",
      title: "งบประมาณและรายงาน",
      items: [
        {
          question: "สามารถตั้งงบประมาณ (Budget) เพื่อควบคุมค่าใช้จ่ายได้ไหม?",
          answer:
            "ได้ครับ คุณสามารถตั้งงบประมาณแยกตามหมวดหมู่ได้ (เช่น งบค่าอาหาร, งบช้อปปิ้ง) และทุกครั้งที่คุณบันทึกรายจ่าย JodNid จะช่วยหักยอดเงินจากงบนั้นๆ พร้อมแจ้งเตือนทันทีหากงบของคุณใกล้จะเต็ม",
        },
        {
          question: "สามารถดูรายงานสรุปยอดเงินย้อนหลังได้ที่ไหน?",
          answer:
            "ดูได้ในเว็บ JodNid ทั้งสรุปรายวัน สรุปรายเดือน กราฟเทียบแต่ละเดือน และประวัติรายการที่ค้นหาและ export ได้ ช่วยให้คุณวางแผนการเงินได้มีประสิทธิภาพมากขึ้น",
        },
      ],
    },
    {
      id: "privacy",
      title: "ความปลอดภัยและความเป็นส่วนตัว",
      items: [
        {
          question: "ข้อมูลการเงินของฉันปลอดภัยแค่ไหน?",
          answer:
            "ข้อมูลรายการและรูปสลิปของคุณใช้เพื่อจดบันทึกและสรุปผลให้คุณเท่านั้น ข้อความและรูปที่ให้ AI อ่านจะถูกส่งไปประมวลผลที่ผู้ให้บริการ AI (Typhoon) เราไม่ขายข้อมูล ไม่มีโฆษณา และไม่มีตัวติดตามพฤติกรรม อ่านรายละเอียดได้ที่หน้านโยบายความเป็นส่วนตัว",
        },
      ],
    },
  ];

  // @graph: ตัวแอป (ฟรี ใช้บนเว็บ) + คำถามที่พบบ่อย ให้ search engine เข้าใจหน้าเดียวกันทั้งสองแบบ
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: `${SITE_NAME} (จดนิด)`,
        url: APP_URL,
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web",
        inLanguage: "th",
        description:
          "ผู้ช่วยจดรายรับ-รายจ่ายด้วย AI พิมพ์ข้อความหรือถ่ายรูปสลิป ระบบแยกยอด แยกหมวด และตัดงบประมาณรายเดือนให้",
        offers: { "@type": "Offer", price: "0", priceCurrency: "THB" },
      },
      {
        "@type": "FAQPage",
        url: SITE_URL,
        mainEntity: faqData.flatMap((category) =>
          category.items.map((item: FAQItem) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.answer,
            },
          })),
        ),
      },
    ],
  };

  return (
    <main className="flex flex-col w-full">
      <Hero />
      <Features />
      <HowItWork />
      <FAQSection faqData={faqData} />
      <FinalCTA />

      <script
        type="application/ld+json"
        // escape "<" ตามคำแนะนำของ Next — กัน XSS ถ้าวันหลังข้อความมาจากที่อื่น
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
    </main>
  );
}
