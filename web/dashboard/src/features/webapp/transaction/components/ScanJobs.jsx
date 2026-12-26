import { AlertCircle, Loader2, ReceiptText, X } from "lucide-react";
import { money } from "../../../../common/lib/format";

const summary = (job) => {
  const items = job.result?.items ?? [];
  const total = Number(job.result?.grand_total) || items.reduce((sum, i) => sum + Number(i.amount || 0), 0);
  return `${items.length} รายการ · ฿${money(total)}`;
};

const time = (value) =>
  new Date(value).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });

// สลิปที่ส่งไปอ่านเบื้องหลังแล้วยังไม่ได้ตรวจ — อ่านเสร็จระหว่างปิดแอป / เปิดจากแจ้งเตือน / อ่านไม่สำเร็จ
// ยังไม่ใช่รายการจนกว่าจะกดตรวจแล้วบันทึก
export const ScanJobs = ({ jobs, onOpen, onDiscard }) => {
  if (!jobs.length) return null;
  return (
    <section aria-labelledby="scan-jobs-h" className="bg-white border border-hairline rounded-card mb-4 overflow-hidden">
      <h2 id="scan-jobs-h" className="px-4 pt-3 pb-2 text-sm font-bold">
        สลิปรอตรวจ <span className="text-ink-mute font-medium">· {jobs.length}</span>
      </h2>
      <ul className="divide-y divide-hairline">
        {jobs.map((job) => (
          <li key={job.id} className="flex items-center gap-3 px-4 py-2.5">
            <span
              className={`size-9 shrink-0 rounded-card flex items-center justify-center ${
                job.status === "failed" ? "bg-red-50 text-red-700" : "bg-primary-soft text-primary-ink"
              }`}
              aria-hidden="true"
            >
              {job.status === "processing" ? (
                <Loader2 size={18} className="animate-spin" />
              ) : job.status === "failed" ? (
                <AlertCircle size={18} />
              ) : (
                <ReceiptText size={18} />
              )}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate">
                {job.status === "processing"
                  ? "กำลังอ่าน..."
                  : job.status === "failed"
                    ? "อ่านไม่สำเร็จ"
                    : summary(job)}
              </p>
              <p className={`text-xs truncate ${job.status === "failed" ? "text-red-700" : "text-ink-mute"}`}>
                {job.status === "failed" ? job.error : `ส่งเมื่อ ${time(job.created_at)}`}
              </p>
            </div>
            {job.status === "done" && (
              <button
                type="button"
                onClick={() => onOpen(job)}
                className="shrink-0 min-h-11 px-3 rounded-card bg-primary text-on-primary text-sm font-bold"
              >
                ตรวจ
              </button>
            )}
            {job.status !== "processing" && (
              <button
                type="button"
                onClick={() => onDiscard(job.id)}
                aria-label="ทิ้งสลิปนี้"
                className="shrink-0 min-h-11 min-w-11 -mr-2 flex items-center justify-center text-ink-mute"
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};
