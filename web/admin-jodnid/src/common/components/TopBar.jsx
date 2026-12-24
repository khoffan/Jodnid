import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Search } from "lucide-react";
import useShellStore from "../../features/shell/store/shell.store";

const CRUMBS = {
  "/": ["Monitor", "Overview"],
  "/logs": ["Monitor", "Logs"],
  "/configs": ["Manage", "Configs"],
  "/users": ["Manage", "Users"],
  "/categories": ["Manage", "Categories"],
};

// แถบบนทุกหน้า: breadcrumb, ค้นหาผู้ใช้ (⌘K / Ctrl+K โฟกัส) และเวลาของ server
export default function TopBar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { health } = useShellStore();
  const [query, setQuery] = useState("");
  const inputRef = useRef(null);
  const [group, page] = CRUMBS[pathname] ?? ["", ""];

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const submit = (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    navigate(`/users?search=${encodeURIComponent(q)}`);
    setQuery("");
    inputRef.current?.blur();
  };

  // "2026-12-24T16:24:10+07:00" → "16:24 +07:00" (เวลาตอนโหลดหน้า)
  const serverTime = health?.server_time
    ? `${health.server_time.slice(11, 16)} ${health.server_time.slice(-6)}`
    : null;

  return (
    <header className="h-15 shrink-0 px-8 bg-white border-b border-line flex items-center gap-4">
      <span className="text-muted">
        {group} <span aria-hidden="true">/</span> <strong className="text-ink font-semibold">{page}</strong>
      </span>
      <form onSubmit={submit} className="ml-auto w-[380px]">
        <label className="h-[38px] flex items-center gap-2 px-3 border border-field rounded-[10px] bg-surface-soft text-muted focus-within:border-brand focus-within:bg-white">
          <Search size={16} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาผู้ใช้ด้วยชื่อ, LINE id หรืออีเมล…"
            aria-label="ค้นหาผู้ใช้"
            className="flex-1 min-w-0 bg-transparent outline-none text-ink"
          />
          <kbd className="font-mono text-[11px] border border-field rounded-[5px] px-1.5 bg-white">⌘K</kbd>
        </label>
      </form>
      {serverTime && <span className="font-mono text-xs text-muted">server {serverTime}</span>}
    </header>
  );
}
