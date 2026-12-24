import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Plus, RefreshCw, Loader2, Search } from "lucide-react";
import { ConfigTable } from "../components/ConfigTable";
import { ConfigModal } from "../components/ConfigModel";
import { CreateConfigModal } from "../components/CreateConfigModal";
import { KillSwitches } from "../components/KillSwitches";
import { Alert, Card, PageHeader } from "../../../common/components/ui";
import { btn } from "../../../common/lib/classes";
import { shortTime } from "../../../common/lib/format";
import useConfigStore from "../store/system-config.store";

export const SystemConfiguration = () => {
  const [isConfigModalOpen, setConfigModalOpen] = useState(false);
  const [isCreateModalOpen, setCreateModalOpen] = useState(false);
  const [selectedConfig, setSelectedConfig] = useState(null);
  const [query, setQuery] = useState("");
  // ผลของการกระทำล่าสุด แสดงเป็นแถบในหน้าแทน alert()
  const [notice, setNotice] = useState(null);
  const { configs, error, audit, fetchAudit, fetchConfigs, fetchStatus, toggleConfig, updateConfig, refreshCache } =
    useConfigStore();

  useEffect(() => {
    fetchConfigs();
    fetchStatus();
    fetchAudit();
  }, [fetchConfigs, fetchStatus, fetchAudit]);

  const handleEdit = (config) => {
    setSelectedConfig(config);
    setConfigModalOpen(true);
  };

  // คืนผลให้ modal — ปิด modal เฉพาะเมื่อบันทึกสำเร็จ ค่าที่แก้จะได้ไม่หายเมื่อ backend ปฏิเสธ
  // error แสดงใน modal เอง (ConfigModal) ไม่ต้องแจ้งซ้ำที่หน้า
  const handleSave = async (updatedData) => {
    const result = await updateConfig(updatedData.key, {
      name: updatedData.name,
      value: updatedData.value,
      value_type: updatedData.value_type,
      description: updatedData.description,
    });
    if (result.success) fetchAudit();
    return result;
  };

  const handleToggleConfig = async (key, newValue) => {
    setNotice(null);
    const result = await toggleConfig(key, newValue);

    if (!result.success) {
      setNotice({ tone: "error", title: `อัปเดต ${key} ไม่สำเร็จ`, text: result.error });
      return;
    }
    // สวิตช์บางตัวมีผลกับการ์ดสถานะในหน้า Overview ด้วย
    fetchStatus();
    fetchAudit();
  };

  const handleRefreshCache = async () => {
    setNotice(null);
    const result = await refreshCache();
    setNotice(
      result.success
        ? { tone: "success", title: "ล้างแคชแล้ว ค่าใหม่มีผลทันที" }
        : { tone: "error", title: "ล้างแคชไม่สำเร็จ", text: result.error },
    );
  };

  if (!configs) {
    return (
      <div className="flex justify-center items-center h-screen">
        <Loader2 className="animate-spin text-brand w-12 h-12" />
      </div>
    );
  }

  const needle = query.trim().toLowerCase();
  const visible = needle
    ? configs.filter(
        (config) =>
          config.key.toLowerCase().includes(needle) ||
          (config.name ?? "").toLowerCase().includes(needle),
      )
    : configs;

  return (
    <div className="page">
      <PageHeader title="Configs" subtitle="ค่าที่ระบบอ่านตอน runtime · แก้แล้วมีผลทันที (ล้างแคชให้อัตโนมัติ)">
        <button type="button" onClick={handleRefreshCache} className={`${btn.secondary} h-10`}>
          <RefreshCw size={16} />
          Refresh cache
        </button>
        <button type="button" onClick={() => setCreateModalOpen(true)} className={`${btn.primary} h-10`}>
          <Plus size={16} />
          New config
        </button>
      </PageHeader>

      {notice && (
        <Alert tone={notice.tone} title={notice.title} onClose={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}
      {error && <Alert title="ดึงรายการ config ไม่สำเร็จ">{error}</Alert>}

      <KillSwitches configs={configs} onToggle={handleToggleConfig} />

      <div className="grid grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <Card className="overflow-hidden" aria-labelledby="h-all">
          <div className="flex gap-3 items-center px-4 py-3.5">
            <h2 id="h-all" className="text-[15px] font-semibold">
              All configs <span className="text-muted font-medium">· {configs.length}</span>
            </h2>
            <label className="ml-auto flex items-center gap-2 h-[38px] px-3 border border-field rounded-[10px] text-muted w-[280px] focus-within:border-brand">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ค้นหา key หรือชื่อ…"
                aria-label="ค้นหา config"
                className="flex-1 min-w-0 bg-transparent outline-none text-ink"
              />
            </label>
          </div>
          <ConfigTable configs={visible} onEdit={handleEdit} onToggle={handleToggleConfig} />
        </Card>

        <Card aria-labelledby="h-audit" className="px-[18px] py-4 flex flex-col gap-3">
          <h2 id="h-audit" className="text-[15px] font-semibold">
            ประวัติการแก้ไข
          </h2>
          {audit === null && <p className="text-[13px] text-muted">กำลังโหลด...</p>}
          {audit?.length === 0 && <p className="text-[13px] text-muted">ยังไม่มีการแก้ไข</p>}
          {audit?.length > 0 && (
            <ol className="flex flex-col gap-3 text-[13px]">
              {audit.map((log) => (
                <li key={log.id} className="flex flex-col gap-0.5">
                  <span className="break-words">
                    <strong className="font-semibold">{log.payload?.actor ?? "admin"}</strong>{" "}
                    <span className="font-mono text-xs">{log.payload?.action ?? log.message}</span>
                    {log.payload?.key && <span className="font-mono text-xs"> · {log.payload.key}</span>}
                  </span>
                  <span className={`text-xs ${log.payload?.success === false ? "text-red-700" : "text-muted"}`}>
                    {shortTime(log.timestamp)}
                    {log.payload?.success === false && " · ไม่สำเร็จ"}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <Link to="/logs?module=admin_audit" className="text-[13px] font-medium text-brand hover:text-brand-hover">
            ดู audit log ทั้งหมด →
          </Link>
        </Card>
      </div>

      <ConfigModal
        isOpen={isConfigModalOpen}
        onOpenChange={setConfigModalOpen}
        selectedConfig={selectedConfig}
        onSave={handleSave}
      />

      <CreateConfigModal isOpen={isCreateModalOpen} onOpenChange={setCreateModalOpen} />
    </div>
  );
};
