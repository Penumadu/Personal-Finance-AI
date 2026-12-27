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
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-center gap-3.5 min-w-0">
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

interface TabOption<T extends string> {
  id: T;
  label: string;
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
      className="inline-flex p-1 bg-white dark:bg-[#131722] rounded-2xl border border-white/90 dark:border-slate-800 shadow-[0_4px_16px_-6px_rgba(15,23,42,0.06)] overflow-x-auto no-scrollbar max-w-full"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`px-4 py-1.5 rounded-xl text-xs sm:text-[13px] font-semibold whitespace-nowrap transition-all duration-150 ${
              active
                ? 'bg-[#111827] dark:bg-[#7C4DFF] text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
