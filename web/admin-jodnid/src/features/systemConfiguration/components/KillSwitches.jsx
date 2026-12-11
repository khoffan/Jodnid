import { Toggle } from "../../../common/components/ui";

// ค่า boolean ใน DB อาจเป็น "True" (backend อ่านแบบไม่สนตัวพิมพ์)
const isTrue = (value) => String(value).toLowerCase() === "true";

// สวิตช์ที่กระทบผู้ใช้ทุกคนทันที แยกออกมาให้เห็นสถานะก่อนตาราง
// danger = เปิดแล้วผู้ใช้เดือดร้อน, ตัวอื่นปิดแล้วผู้ใช้เดือดร้อน
const SWITCHES = [
  {
    key: "is_maintenance_mode",
    title: "Maintenance mode",
    danger: true,
    desc: "หยุดรับ event จาก LINE ทั้งหมด ทุกคนได้ข้อความว่าระบบกำลังปรับปรุง",
    on: "ผู้ใช้ทุกคนใช้งานไม่ได้",
    off: "ให้บริการปกติ",
  },
  {
    key: "is_web_only_mode",
    title: "Web only (retire bot)",
    danger: true,
    desc: "bot หยุดจด ทุกข้อความใน LINE ได้ลิงก์ไปเว็บแทน — เปิดเมื่อย้ายผู้ใช้ไปเว็บครบแล้ว",
    on: "LINE ตอบลิงก์เว็บอย่างเดียว",
    off: "bot จดรายการตามปกติ",
  },
  {
    key: "is_ocr_active",
    title: "Receipt OCR",
    desc: "อ่านรูปสลิป/ใบเสร็จด้วย typhoon-ocr — ปิดเมื่อ Typhoon OCR มีปัญหา",
    on: "รับรูปใบเสร็จ",
    off: "ปิดอยู่ — คนส่งรูปได้ข้อความแจ้งปิดปรับปรุง",
  },
  {
    key: "is_text_active",
    title: "Text messages",
    desc: "จดด้วยข้อความทุกแบบ (รวม \"ค่าข้าว 60\") — ปิดเมื่อโมเดลสกัดข้อความมีปัญหา",
    on: "เปิดอยู่",
    off: "ปิดอยู่ — คนพิมพ์ข้อความได้ข้อความแจ้งปิดปรับปรุง",
  },
];

export const KillSwitches = ({ configs, onToggle }) => {
  const byKey = Object.fromEntries(configs.map((config) => [config.key, config]));
  const present = SWITCHES.filter((item) => byKey[item.key]);
  if (present.length === 0) return null;

  return (
    <section aria-labelledby="kill-switches" className="space-y-3">
      <h2 id="kill-switches" className="text-[13px] font-semibold tracking-wide text-muted">
        KILL SWITCHES
      </h2>
      <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
        {present.map((item) => {
          const on = isTrue(byKey[item.key].value);
          const alarm = item.danger ? on : !on;
          return (
            <div
              key={item.key}
              className={`rounded-[14px] border px-5 py-4 flex flex-col gap-2.5 ${
                alarm ? "bg-amber-50 border-amber-300" : "bg-white border-line"
              }`}
            >
              <div className="flex justify-between items-start gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[15px]">{item.title}</p>
                  <p className="font-mono text-xs text-muted">{item.key}</p>
                </div>
                <Toggle
                  checked={on}
                  label={item.title}
                  tone={item.danger ? "warn" : "brand"}
                  onChange={(next) => onToggle(item.key, next ? "true" : "false")}
                />
              </div>
              <p className="text-ink-soft leading-relaxed">{item.desc}</p>
              <p className={`text-[13px] font-semibold ${alarm ? "text-amber-800" : "text-brand"}`}>
                {on ? item.on : item.off}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
};
