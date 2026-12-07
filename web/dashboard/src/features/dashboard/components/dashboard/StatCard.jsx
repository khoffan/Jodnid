// ช่องตัวเลขเล็กบน hero พื้นมืดของหน้าภาพรวม
export const StatCard = ({ label, value }) => (
  <div className="bg-white/10 rounded-card p-3">
    <p className="text-xs text-ink-faint">{label}</p>
    <p className="text-lg font-bold mt-0.5">฿{Math.round(value).toLocaleString()}</p>
  </div>
);
