import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  FolderKanban,
  ListChecks,
  Search,
  X,
} from 'lucide-react';
import type { AppRoute, PermissionModule, Project, Task } from '../types/pm';

interface CommandRouteItem {
  id: AppRoute;
  label: string;
  group: string;
  module?: PermissionModule;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  routes: CommandRouteItem[];
  projects: Project[];
  tasks: Task[];
  onSelectRoute: (route: AppRoute, projectId?: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  routes,
  projects,
  tasks,
  onSelectRoute,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: Array<{
      key: string;
      kind: 'route' | 'project' | 'task';
      title: string;
      subtitle: string;
      route: AppRoute;
      projectId?: string;
    }> = [];

    for (const r of routes) {
      if (!q || r.label.toLowerCase().includes(q) || r.group.toLowerCase().includes(q)) {
        out.push({
          key: `route-${r.id}`,
          kind: 'route',
          title: r.label,
          subtitle: r.group,
          route: r.id,
        });
      }
    }

    for (const p of projects) {
      if (
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
      ) {
        out.push({
          key: `proj-${p.id}`,
          kind: 'project',
          title: p.name,
          subtitle: `${p.code} · ${p.status}`,
          route: 'project-detail',
          projectId: p.id,
        });
      }
    }

    if (q) {
      for (const t of tasks) {
        if (
          t.name.toLowerCase().includes(q) ||
          t.code.toLowerCase().includes(q)
        ) {
          out.push({
            key: `task-${t.id}`,
            kind: 'task',
            title: t.name,
            subtitle: `${t.code} · ${t.progress}% · ${t.status}`,
            route: 'tasks',
          });
          if (out.length >= 24) break;
        }
      }
    }

    return out.slice(0, 18);
  }, [query, routes, projects, tasks]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => Math.min(items.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        const picked = items[activeIndex];
        onSelectRoute(picked.route, picked.projectId);
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, items, activeIndex, onClose, onSelectRoute]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/45 px-4 pt-[12vh] backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm và điều hướng nhanh"
      onClick={onClose}
    >
      <div
        className="surface-elevated animate-ui-in w-full max-w-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[#E2E6EE] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm dự án, công việc hoặc chuyển nhanh phân hệ..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tìm kiếm nhanh"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[52vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-slate-500">
              Không tìm thấy kết quả phù hợp với “{query}”.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {items.map((item, idx) => {
                const active = idx === activeIndex;
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onSelectRoute(item.route, item.projectId);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left ${
                        active ? 'bg-blue-50 text-blue-900' : 'text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className={`shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`}>
                          {item.kind === 'project' ? (
                            <FolderKanban className="h-4 w-4" />
                          ) : item.kind === 'task' ? (
                            <ListChecks className="h-4 w-4" />
                          ) : (
                            <ArrowRight className="h-4 w-4" />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{item.title}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {item.subtitle}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] font-medium text-slate-400">
                        {item.kind === 'project'
                          ? 'Dự án'
                          : item.kind === 'task'
                          ? 'Công việc'
                          : 'Phân hệ'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#E2E6EE] bg-slate-50/70 px-4 py-2 text-[11px] text-slate-500">
          <span>↑↓ di chuyển · Enter mở · Esc đóng</span>
          <span className="font-mono tabular-nums">{items.length} kết quả</span>
        </div>
      </div>
    </div>
  );
};
