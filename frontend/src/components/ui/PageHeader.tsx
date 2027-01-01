import React from 'react';
import { LucideIcon } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  accent?: 'blue' | 'emerald' | 'purple' | 'indigo' | 'amber';
  actions?: React.ReactNode;
}

const ACCENT_ICON_COLOR: Record<NonNullable<PageHeaderProps['accent']>, string> = {
  blue: 'text-[#1D9BF0]',
  emerald: 'text-[#16A34A]',
  purple: 'text-[#7C4DFF]',
  indigo: 'text-[#7C4DFF]',
  amber: 'text-[#FF4A22]',
};

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  icon: Icon,
  accent = 'indigo',
  actions,
}) => {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-0.5">
      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
        <div
          className={`w-11 h-11 rounded-2xl bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800 shadow-[0_6px_20px_-6px_rgba(15,23,42,0.08)] flex items-center justify-center shrink-0 ${ACCENT_ICON_COLOR[accent]}`}
          aria-hidden="true"
        >
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-xl sm:text-[22px] font-heading font-semibold text-[#111827] dark:text-slate-50 tracking-[-0.02em] truncate">
            {title}
          </h2>
          <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {subtitle}
          </p>
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">{actions}</div>
      )}
    </div>
  );
};

export type TabColor = 'indigo' | 'sky' | 'emerald' | 'amber' | 'violet' | 'rose';

const TAB_COLOR_ORDER: TabColor[] = ['indigo', 'sky', 'emerald', 'amber', 'violet', 'rose'];

const TAB_STYLES: Record<
  TabColor,
  { active: string; inactive: string; dot: string }
> = {
  indigo: {
    active:
      'bg-[#6366F1] text-white border-[#6366F1] shadow-[0_6px_16px_-4px_rgba(99,102,241,0.5)]',
    inactive:
      'bg-indigo-50/80 dark:bg-indigo-950/35 text-indigo-700 dark:text-indigo-300 border-indigo-200/70 dark:border-indigo-800/60 hover:bg-indigo-100/90 dark:hover:bg-indigo-950/60',
    dot: 'bg-[#6366F1]',
  },
  sky: {
    active:
      'bg-[#0EA5E9] text-white border-[#0EA5E9] shadow-[0_6px_16px_-4px_rgba(14,165,233,0.5)]',
    inactive:
      'bg-sky-50/80 dark:bg-sky-950/35 text-sky-700 dark:text-sky-300 border-sky-200/70 dark:border-sky-800/60 hover:bg-sky-100/90 dark:hover:bg-sky-950/60',
    dot: 'bg-[#0EA5E9]',
  },
  emerald: {
    active:
      'bg-[#10B981] text-white border-[#10B981] shadow-[0_6px_16px_-4px_rgba(16,185,129,0.5)]',
    inactive:
      'bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-800/60 hover:bg-emerald-100/90 dark:hover:bg-emerald-950/60',
    dot: 'bg-[#10B981]',
  },
  amber: {
    active:
      'bg-[#F59E0B] text-white border-[#F59E0B] shadow-[0_6px_16px_-4px_rgba(245,158,11,0.5)]',
    inactive:
      'bg-amber-50/85 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60 hover:bg-amber-100/90 dark:hover:bg-amber-950/60',
    dot: 'bg-[#F59E0B]',
  },
  violet: {
    active:
      'bg-[#8B5CF6] text-white border-[#8B5CF6] shadow-[0_6px_16px_-4px_rgba(139,92,246,0.5)]',
    inactive:
      'bg-violet-50/80 dark:bg-violet-950/35 text-violet-700 dark:text-violet-300 border-violet-200/70 dark:border-violet-800/60 hover:bg-violet-100/90 dark:hover:bg-violet-950/60',
    dot: 'bg-[#8B5CF6]',
  },
  rose: {
    active:
      'bg-[#EC4899] text-white border-[#EC4899] shadow-[0_6px_16px_-4px_rgba(236,72,153,0.5)]',
    inactive:
      'bg-rose-50/80 dark:bg-rose-950/35 text-rose-700 dark:text-rose-300 border-rose-200/70 dark:border-rose-800/60 hover:bg-rose-100/90 dark:hover:bg-rose-950/60',
    dot: 'bg-[#EC4899]',
  },
};

interface TabOption<T extends string> {
  id: T;
  label: string;
  color?: TabColor;
}

interface SegmentedTabsProps<T extends string> {
  tabs: TabOption<T>[];
  activeTab: T;
  onChange: (id: T) => void;
}

export function SegmentedTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1.5 p-1.5 bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_20px_-8px_rgba(15,23,42,0.10)] overflow-x-auto no-scrollbar max-w-full"
    >
      {tabs.map((tab, idx) => {
        const active = tab.id === activeTab;
        const colorKey = tab.color ?? TAB_COLOR_ORDER[idx % TAB_COLOR_ORDER.length];
        const style = TAB_STYLES[colorKey];
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-[13px] font-semibold whitespace-nowrap border transition-all duration-150 ${
              active ? style.active : style.inactive
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 transition-transform ${
                active ? 'bg-white scale-110' : style.dot
              }`}
              aria-hidden="true"
            />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}
