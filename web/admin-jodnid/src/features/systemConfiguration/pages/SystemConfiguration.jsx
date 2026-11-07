import { useEffect, useState } from "react";
import { Plus, RefreshCw, Loader2, Search } from "lucide-react";
import { ConfigTable } from "../components/ConfigTable";
import { ConfigModal } from "../components/ConfigModel";
import { CreateConfigModal } from "../components/CreateConfigModal";
import { KillSwitches } from "../components/KillSwitches";
import { Alert, Card, PageHeader } from "../../../common/components/ui";
import { btn } from "../../../common/lib/classes";
import useConfigStore from "../store/system-config.store";

export const SystemConfiguration = () => {
  const [isConfigModalOpen, setConfigModalOpen] = useState(false);
  const [isCreateModalOpen, setCreateModalOpen] = useState(false);
  const [selectedConfig, setSelectedConfig] = useState(null);
  const [query, setQuery] = useState("");
  // ผลของการกระทำล่าสุด แสดงเป็นแถบในหน้าแทน alert()
  const [notice, setNotice] = useState(null);
  const { configs, error, fetchConfigs, fetchStatus, toggleConfig, updateConfig, refreshCache } =
    useConfigStore();

  useEffect(() => {
    fetchConfigs();
    fetchStatus();
  }, [fetchConfigs, fetchStatus]);

  const handleEdit = (config) => {
    setSelectedConfig(config);
    setConfigModalOpen(true);
  };

  // คืนผลให้ modal — ปิด modal เฉพาะเมื่อบันทึกสำเร็จ ค่าที่แก้จะได้ไม่หายเมื่อ backend ปฏิเสธ
  // error แสดงใน modal เอง (ConfigModal) ไม่ต้องแจ้งซ้ำที่หน้า
  const handleSave = async (updatedData) =>
    updateConfig(updatedData.key, {
      name: updatedData.name,
      value: updatedData.value,
      value_type: updatedData.value_type,
      description: updatedData.description,
    });

  const handleToggleConfig = async (key, newValue) => {
    setNotice(null);
    const result = await toggleConfig(key, newValue);

    if (!result.success) {
      setNotice({ tone: "error", title: `อัปเดต ${key} ไม่สำเร็จ`, text: result.error });
      return;
    }
    // สวิตช์บางตัวมีผลกับการ์ดสถานะในหน้า Overview ด้วย
    fetchStatus();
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
    <div className="px-4 sm:px-8 py-7 max-w-[1120px] space-y-6">
      <PageHeader title="Configs" subtitle="ค่าที่ระบบอ่านตอน runtime — แก้แล้วมีผลทันทีหลังล้างแคช">
        <button type="button" onClick={handleRefreshCache} className={btn.secondary}>
          <RefreshCw size={16} />
          Refresh cache
        </button>
        <button type="button" onClick={() => setCreateModalOpen(true)} className={btn.primary}>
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

      <Card className="overflow-hidden">
        <div className="flex flex-wrap gap-3 justify-between items-center px-5 py-4">
          <h2 className="text-base font-semibold">
            All configs <span className="text-muted font-medium">· {configs.length}</span>
          </h2>
          <label className="flex items-center gap-2 h-10 px-3 border border-field rounded-[10px] text-muted w-full sm:w-80 focus-within:border-brand">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Search configs</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหา key หรือชื่อ..."
              className="flex-1 min-w-0 bg-transparent outline-none text-ink"
            />
          </label>
        </div>
        <ConfigTable configs={visible} onEdit={handleEdit} onToggle={handleToggleConfig} />
      </Card>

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
