// หน้าโหลดตอนเปิดแอป — ยังไม่รู้ว่าเป็น LIFF หรือเว็บ จึงเลือกโครงตามขนาดจอแทน
// มือถือ = โครงหน้าภาพรวม LIFF (hero มืด + การ์ดหมวด), จอคอม = โครงหน้าเว็บ (sidebar + ตาราง)
// fixed เต็มจอ เพื่อไม่ให้ติดกรอบ max-w-md ของ LiffPage
const bar = "bg-hairline rounded motion-safe:animate-pulse";

const Spinner = ({ size = "w-16 h-16" }) => (
  <div className={`relative ${size}`} aria-hidden="true">
    <div className="absolute inset-0 rounded-full border-4 border-white/10" />
    <div className="absolute inset-0 rounded-full border-4 border-primary border-t-transparent motion-safe:animate-spin" />
  </div>
);

export default function LoadingCheckUser({ text = "กำลังตรวจสอบข้อมูล" }) {
  return (
    <div role="status" aria-live="polite" className="fixed inset-0 z-50 bg-canvas-soft overflow-hidden">
      <span className="sr-only">{text}</span>

      {/* มือถือ */}
      <div className="md:hidden" aria-hidden="true">
        <div className="bg-canvas-night text-white rounded-b-panel px-5 pt-10 pb-8 flex flex-col items-center gap-5">
          <div className="self-start flex items-center gap-2">
            <img src="/logo-mark.png" alt="" className="w-7 h-7 rounded-lg" />
            <span className="font-bold tracking-tight">JodNid</span>
          </div>
          <Spinner size="w-28 h-28" />
          <div className="text-center space-y-1">
            <p className="font-semibold">{text}</p>
            <p className="text-sm text-ink-faint">กรุณารอสักครู่...</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 p-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white rounded-card p-4 space-y-3 shadow-card">
              <div className={`${bar} w-8 h-8 rounded-full`} />
              <div className={`${bar} h-3 w-2/3`} />
              <div className={`${bar} h-3 w-1/2`} />
            </div>
          ))}
        </div>
      </div>

      {/* จอคอม */}
      <div className="hidden md:flex h-full" aria-hidden="true">
        <aside className="w-60 shrink-0 bg-canvas-night px-5 py-5 space-y-8">
          <div className="flex items-center gap-2.5">
            <img src="/logo-mark.png" alt="" className="w-8 h-8 rounded-lg" />
            <span className="font-bold text-lg tracking-tight text-white">JodNid</span>
          </div>
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-9 rounded-lg bg-white/5 motion-safe:animate-pulse" />
            ))}
          </div>
        </aside>
        <main className="flex-1 min-w-0 px-7 py-7 space-y-6">
          <div className="flex items-center gap-3">
            <Spinner size="w-6 h-6" />
            <p className="font-semibold text-ink">{text}</p>
          </div>
          <div className="grid grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-card p-5 space-y-3 shadow-card">
                <div className={`${bar} h-3 w-20`} />
                <div className={`${bar} h-7 w-32`} />
              </div>
            ))}
          </div>
          <div className="bg-white rounded-card shadow-card divide-y divide-hairline">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="flex items-center gap-6 px-5 h-14">
                <div className={`${bar} h-3 w-24`} />
                <div className={`${bar} h-3 flex-1`} />
                <div className={`${bar} h-3 w-20`} />
              </div>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
