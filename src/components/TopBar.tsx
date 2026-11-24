import type { StudioTab } from '../types/studio';
import { Plus } from 'lucide-react';

interface TopBarProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  onNewProject: () => void;
}

const NAV_ITEMS: Array<{ id: StudioTab; label: string }> = [
  { id: 'studio', label: 'Studio' },
  { id: 'storyboard', label: 'Storyboard' },
  { id: 'chat', label: 'ChatOS' },
  { id: 'chronos', label: 'ChronosForge' },
  { id: 'memory', label: 'MemoryExplorer' },
  { id: 'batch', label: 'Dávky' },
  { id: 'analytics', label: 'Analytika' },
  { id: 'vault', label: 'Trezor' },
];

export function TopBar({ activeTab, onSelectTab, onNewProject }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B0E14]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('studio')}
          className="text-left font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0 hover:text-blue-600 dark:hover:text-blue-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        >
          EDC-VideoNexus
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav
          aria-label="Hlavní navigace studia"
          className="hidden md:flex items-center gap-4 lg:gap-5 text-sm font-medium overflow-x-auto studio-scroll"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded ${
                  isActive
                    ? 'text-slate-900 dark:text-slate-50'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-blue-600 dark:bg-blue-500"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onNewProject}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nový projekt</span>
          </button>
        </div>
      </div>

      {/* Mobile tab strip */}
      <nav
        aria-label="Mobilní navigace"
        className="flex md:hidden items-center justify-between gap-1 overflow-x-auto border-t border-slate-200 dark:border-white/[0.06] px-2.5 py-1.5 studio-scroll"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-blue-600/15 text-blue-700 dark:bg-blue-600/20 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
