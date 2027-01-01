import React, { useState } from 'react';
import { ArrowUpRight, LucideIcon } from 'lucide-react';
import { formatMoney } from '../../lib/financeMath';
import { InfoTooltip } from './InfoTooltip';

/** Outcrowd signature chat-note + sparkle micro-icon */
export const NoteSparkleIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M4.5 3.5h8a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2H8l-3.5 2.5V5.5a2 2 0 0 1 2-2Z" />
    <path d="M7 7h5M7 9.8h3" />
    <path d="M15.8 12.2l.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5 1.4-.5.5-1.4Z" />
  </svg>
);

/* -------------------------------------------------------------------------- */
/* 1. Editorial Split Multi-Metric KPI Strip ("Conversions 9,842 | $13.05")   */
/* -------------------------------------------------------------------------- */
export interface BentoKpiItem {
  label: string;
  value: string;
  badge?: string;
  badgeTone?: 'up' | 'down' | 'neutral' | 'purple';
  caption?: string;
  info?: string;
  onClick?: () => void;
}

export const BentoKpiStrip: React.FC<{
  items: BentoKpiItem[];
  className?: string;
}> = ({ items, className = '' }) => {
  const colsClass =
    items.length <= 2
      ? 'sm:grid-cols-2'
      : items.length === 3
      ? 'sm:grid-cols-3'
      : 'sm:grid-cols-2 lg:grid-cols-4';

  return (
    <section className={`saas-card p-5 sm:p-6 ${className}`}>
      <div
        className={`grid grid-cols-1 ${colsClass} divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800/90 gap-4 sm:gap-0`}
      >
        {items.map((item, idx) => {
          const padClass =
            idx === 0
              ? 'sm:pr-6'
              : idx === items.length - 1
              ? 'pt-4 sm:pt-0 sm:pl-6'
              : 'pt-4 sm:pt-0 sm:px-6';

          const badgeStyle =
            item.badgeTone === 'down'
              ? 'bg-[#FEECE9] dark:bg-rose-950/70 text-[#FF4A22] dark:text-rose-300'
              : item.badgeTone === 'purple'
              ? 'bg-[#F3EEFF] dark:bg-violet-950/70 text-[#7C4DFF] dark:text-violet-300'
              : item.badgeTone === 'neutral'
              ? 'bg-[#F4F5F8] dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              : 'bg-[#EAFBF0] dark:bg-emerald-950/70 text-[#16A34A] dark:text-emerald-300';

          const prefix =
            item.badgeTone === 'up'
              ? '▲ '
              : item.badgeTone === 'down'
              ? '▼ '
              : '';

          const Inner = (
            <>
              <span className="text-[13px] font-medium text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span className="truncate">{item.label}</span>
                  {item.info && (
                    <InfoTooltip
                      title={item.label}
                      text={item.info}
                      align={idx === 0 ? 'left' : idx === items.length - 1 ? 'right' : 'center'}
                      side="bottom"
                    />
                  )}
                </span>
                {item.onClick && (
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-slate-400 shrink-0" />
                )}
              </span>
              <p className="text-[26px] xl:text-[32px] font-normal tracking-[-0.03em] text-[#111827] dark:text-white tabular-nums leading-tight mt-2 truncate">
                {item.value}
              </p>
              {(item.badge || item.caption) && (
                <div className="flex flex-wrap items-center gap-2 mt-2.5">
                  {item.badge && (
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${badgeStyle}`}
                    >
                      {prefix}
                      {item.badge}
                    </span>
                  )}
                  {item.caption && (
                    <span className="text-[11px] text-slate-400 truncate">{item.caption}</span>
                  )}
                </div>
              )}
            </>
          );

          return item.onClick ? (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className={`text-left group ${padClass}`}
            >
              {Inner}
            </button>
          ) : (
            <div key={item.label} className={padClass}>
              {Inner}
            </div>
          );
        })}
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. 4-Stage Hatched Coral-Vermilion Funnel ("Funnel Conversion Breakdown")  */
/* -------------------------------------------------------------------------- */
export interface BentoFunnelStage {
  id: string;
  label: string;
  valueFormatted: string;
  heightPct: number; // 18..100
  dropLabel?: string | null; // e.g. "16.9%"
  isBaseline?: boolean;
  isAdverse?: boolean;
}

const FUNNEL_STAGE_COLORS = [
  { bar: 'bg-[#6366F1]', badge: 'text-[#4F46E5] dark:text-indigo-300' }, // Indigo
  { bar: 'bg-[#0EA5E9]', badge: 'text-[#0284C7] dark:text-sky-300' },    // Sky Blue
  { bar: 'bg-[#10B981]', badge: 'text-[#059669] dark:text-emerald-300' }, // Emerald
  { bar: 'bg-[#F59E0B]', badge: 'text-[#D97706] dark:text-amber-300' },   // Amber
  { bar: 'bg-[#8B5CF6]', badge: 'text-[#7C3AED] dark:text-violet-300' },  // Violet
];

const CHANNEL_BAR_PALETTE = [
  '#7C4DFF', // Violet
  '#1D9BF0', // Sky Blue
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#EC4899', // Rose Pink
  '#06B6D4', // Cyan
];

export const BentoFunnelCard: React.FC<{
  title: string;
  stages: BentoFunnelStage[];
  insightNote?: React.ReactNode;
  headerRight?: React.ReactNode;
  info?: string;
  onExpand?: () => void;
  className?: string;
  columnHeightClass?: string;
}> = ({
  title,
  stages,
  insightNote,
  headerRight,
  info,
  onExpand,
  className = '',
  columnHeightClass = 'h-[196px]',
}) => {
  const [showNote, setShowNote] = useState(false);

  return (
    <section className={`saas-card p-6 flex flex-col justify-between h-full ${className}`}>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[16px] sm:text-[17px] font-heading font-semibold text-[#111827] dark:text-white tracking-[-0.015em]">
              {title}
            </h3>
            {info && <InfoTooltip title={title} text={info} align="left" side="bottom" />}
            {headerRight}
          </div>
          <div className="flex items-center gap-1 text-slate-400">
            {insightNote && (
              <button
                type="button"
                onClick={() => setShowNote((v) => !v)}
                className={`p-1.5 rounded-lg transition-colors ${
                  showNote
                    ? 'bg-orange-50 text-[#FF4A22] dark:bg-orange-950/60'
                    : 'hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                aria-label="Toggle insight note"
              >
                <NoteSparkleIcon className="w-4 h-4" />
              </button>
            )}
            {onExpand && (
              <button
                type="button"
                onClick={onExpand}
                className="p-1.5 rounded-lg hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Expand details"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {showNote && insightNote && (
          <div className="mt-3 p-2.5 rounded-xl bg-[#FCEEE9]/70 dark:bg-slate-800/70 text-[11px] text-slate-700 dark:text-slate-300 tabular-nums leading-relaxed">
            {insightNote}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mt-auto pt-5">
        {stages.map((stage, idx) => {
          const baseline = stage.isBaseline ?? idx === 0;
          const clampedH = Math.max(20, Math.min(100, stage.heightPct));
          const palette = FUNNEL_STAGE_COLORS[Math.max(0, idx - 1) % FUNNEL_STAGE_COLORS.length];
          const barClass = stage.isAdverse ? 'bg-rose-600' : palette.bar;
          const badgeTextClass = stage.isAdverse
            ? 'text-rose-600 dark:text-rose-300'
            : palette.badge;
          return (
            <div key={stage.id} className="flex flex-col items-center">
              {baseline ? (
                <div
                  className={`w-full ${columnHeightClass} rounded-[18px] bg-[#EEF2FF] dark:bg-indigo-950/50 border border-[#DCE4FF] dark:border-indigo-900/60 flex flex-col justify-end items-center pb-4 px-2`}
                >
                  <span className="text-sm sm:text-[15px] font-medium text-[#1E1B4B] dark:text-indigo-100 tabular-nums text-center">
                    {stage.valueFormatted}
                  </span>
                </div>
              ) : (
                <div
                  className={`w-full ${columnHeightClass} rounded-[18px] hatch-funnel flex flex-col justify-end relative overflow-visible`}
                >
                  <div
                    className={`w-full rounded-[16px] relative flex flex-col justify-end items-center pb-4 px-2 transition-all duration-300 ${barClass}`}
                    style={{ height: `${clampedH}%` }}
                  >
                    {stage.dropLabel && (
                      <span
                        className={`absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-0.5 rounded-lg bg-white dark:bg-[#1A202E] ${badgeTextClass} text-[11px] font-semibold shadow-[0_4px_12px_rgba(15,23,42,0.10)] border border-slate-100 dark:border-slate-700/80 tabular-nums`}
                      >
                        ▼ {stage.dropLabel}
                      </span>
                    )}
                    <span className="text-sm sm:text-[15px] font-medium text-white tabular-nums text-center">
                      {stage.valueFormatted}
                    </span>
                  </div>
                </div>
              )}
              <span className="text-xs text-slate-400 mt-2.5 font-medium text-center truncate w-full">
                {stage.label}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Layered Folder-Tab Status Summary + Dot-Thumb Target Sliders            */
/* -------------------------------------------------------------------------- */
export type BentoFolderStatus = 'on_track' | 'at_risk' | 'off_track';

export interface BentoSliderItem {
  id: string;
  title: string;
  currentFormatted: string;
  targetFormatted: string;
  progressPct: number;
  status: BentoFolderStatus;
  accentColor?: string;
  rightAction?: React.ReactNode;
  onClick?: () => void;
}

export const BentoFolderStatusRow: React.FC<{
  onTrackPct: number;
  atRiskPct: number;
  offTrackPct: number;
  activeFilter?: 'all' | BentoFolderStatus;
  onSelectFilter?: (next: 'all' | BentoFolderStatus) => void;
  labels?: { onTrack?: string; atRisk?: string; offTrack?: string };
}> = ({
  onTrackPct,
  atRiskPct,
  offTrackPct,
  activeFilter = 'all',
  onSelectFilter,
  labels,
}) => {
  const handleToggle = (bucket: BentoFolderStatus) => {
    if (!onSelectFilter) return;
    onSelectFilter(activeFilter === bucket ? 'all' : bucket);
  };

  return (
    <div className="grid grid-cols-3 gap-3">
      {/* Green Folder */}
      <button
        type="button"
        onClick={() => handleToggle('on_track')}
        className={`text-left group focus:outline-none ${
          activeFilter === 'on_track' ? 'ring-2 ring-[#16A34A] rounded-2xl' : ''
        }`}
      >
        <div className="relative pt-2.5">
          <div className="absolute top-0 left-0 w-11 h-4 rounded-t-xl bg-[#CBEFD8] dark:bg-emerald-900/60" />
          <div className="absolute top-1.5 inset-x-1 h-4 rounded-t-xl bg-[#E9F9EF] dark:bg-emerald-900/40 border border-white/70 dark:border-emerald-800/40" />
          <div className="relative rounded-2xl bg-[#D8F3E2] dark:bg-emerald-950/90 border border-[#C2EAD1]/70 dark:border-emerald-800/60 px-3.5 pt-5 pb-3 transition-transform group-hover:-translate-y-0.5">
            <span className="text-[11px] font-medium text-[#15803D] dark:text-emerald-300 block truncate">
              {labels?.onTrack || 'On Track'}
            </span>
            <span className="text-xl sm:text-2xl font-medium text-[#15803D] dark:text-emerald-200 tabular-nums tracking-tight mt-0.5 block">
              {onTrackPct}%
            </span>
          </div>
        </div>
      </button>

      {/* Sky-Blue Folder */}
      <button
        type="button"
        onClick={() => handleToggle('at_risk')}
        className={`text-left group focus:outline-none ${
          activeFilter === 'at_risk' ? 'ring-2 ring-[#1D9BF0] rounded-2xl' : ''
        }`}
      >
        <div className="relative pt-2.5">
          <div className="absolute top-0 left-0 w-11 h-4 rounded-t-xl bg-[#C2E2FB] dark:bg-sky-900/60" />
          <div className="absolute top-1.5 inset-x-1 h-4 rounded-t-xl bg-[#EAF5FE] dark:bg-sky-900/40 border border-white/70 dark:border-sky-800/40" />
          <div className="relative rounded-2xl bg-[#D5ECFC] dark:bg-sky-950/90 border border-[#BFE0FA]/70 dark:border-sky-800/60 px-3.5 pt-5 pb-3 transition-transform group-hover:-translate-y-0.5">
            <span className="text-[11px] font-medium text-[#1A66B8] dark:text-sky-300 block truncate">
              {labels?.atRisk || 'At Risk'}
            </span>
            <span className="text-xl sm:text-2xl font-medium text-[#1A66B8] dark:text-sky-200 tabular-nums tracking-tight mt-0.5 block">
              {atRiskPct}%
            </span>
          </div>
        </div>
      </button>

      {/* Vermilion Folder */}
      <button
        type="button"
        onClick={() => handleToggle('off_track')}
        className={`text-left group focus:outline-none ${
          activeFilter === 'off_track' ? 'ring-2 ring-[#FF4A22] ring-offset-2 rounded-2xl' : ''
        }`}
      >
        <div className="relative pt-2.5">
          <div className="absolute top-0 left-0 w-11 h-4 rounded-t-xl bg-[#FF937A] dark:bg-orange-800/70" />
          <div className="absolute top-1.5 inset-x-1 h-4 rounded-t-xl bg-[#FFC5B7] dark:bg-orange-700/50 border border-white/60 dark:border-orange-700/40" />
          <div className="relative rounded-2xl bg-[#FF4A22] px-3.5 pt-5 pb-3 transition-transform group-hover:-translate-y-0.5 shadow-[0_6px_16px_-6px_rgba(255,74,34,0.45)]">
            <span className="text-[11px] font-medium text-white/90 block truncate">
              {labels?.offTrack || 'Off Track'}
            </span>
            <span className="text-xl sm:text-2xl font-medium text-white tabular-nums tracking-tight mt-0.5 block">
              {offTrackPct}%
            </span>
          </div>
        </div>
      </button>
    </div>
  );
};

export const BentoDotSliderRow: React.FC<{ item: BentoSliderItem }> = ({ item }) => {
  const clampedDot = Math.max(2, Math.min(98, item.progressPct));
  const clampedBar = Math.max(0, Math.min(100, item.progressPct));
  const barColor = item.status === 'off_track' ? '#FF4A22' : '#1D9BF0';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        {item.onClick ? (
          <button
            type="button"
            onClick={item.onClick}
            className="flex items-center gap-2 min-w-0 text-left hover:opacity-80"
          >
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: item.accentColor || barColor }}
            />
            <span className="text-[13px] font-medium text-[#111827] dark:text-slate-100 truncate">
              {item.title}
            </span>
          </button>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: item.accentColor || barColor }}
            />
            <span className="text-[13px] font-medium text-[#111827] dark:text-slate-100 truncate">
              {item.title}
            </span>
          </div>
        )}
        {item.rightAction && <div className="shrink-0">{item.rightAction}</div>}
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>Current</span>
        <span>Target</span>
      </div>

      <div className="relative h-2 flex items-center">
        <div className="w-full h-[3px] rounded-full bg-[#E5E9F0] dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${clampedBar}%`, backgroundColor: barColor }}
          />
        </div>
        <span
          className="absolute w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#131722] shadow-sm -translate-x-1/2 transition-all duration-300"
          style={{ left: `${clampedDot}%`, backgroundColor: barColor }}
          aria-hidden="true"
        />
      </div>

      <div className="flex items-center justify-between text-xs font-medium text-[#111827] dark:text-slate-200 tabular-nums">
        <span>{item.currentFormatted}</span>
        <span>{item.targetFormatted}</span>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. Striped-Purple Horizontal Channel Bars ("Spend by Channel" motif)       */
/* -------------------------------------------------------------------------- */
export interface BentoChannelBarRow {
  id: string;
  label: string;
  value: number;
  badge: string;
  icon: LucideIcon;
  iconTone?: string;
  onClick?: () => void;
}

export const BentoChannelBarsCard: React.FC<{
  title: string;
  rows: BentoChannelBarRow[];
  currency?: string;
  insightNote?: React.ReactNode;
  headerRight?: React.ReactNode;
  info?: string;
  onExpand?: () => void;
  emptyText?: string;
  className?: string;
}> = ({
  title,
  rows,
  currency = 'CAD',
  insightNote,
  headerRight,
  info,
  onExpand,
  emptyText = 'No entries available.',
  className = '',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [showNote, setShowNote] = useState(false);

  const maxVal = Math.max(1, ...rows.map((r) => r.value));
  let bestIdx = 0;
  let bestVal = -1;
  rows.forEach((r, idx) => {
    if (r.value > bestVal) {
      bestVal = r.value;
      bestIdx = idx;
    }
  });
  const activeIdx = hoveredIdx !== null && hoveredIdx < rows.length ? hoveredIdx : bestIdx;

  return (
    <section className={`saas-card p-6 flex flex-col justify-between h-full ${className}`}>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[16px] sm:text-[17px] font-heading font-semibold text-[#111827] dark:text-white tracking-[-0.015em]">
              {title}
            </h3>
            {info && <InfoTooltip title={title} text={info} align="left" side="bottom" />}
            {headerRight}
          </div>
          <div className="flex items-center gap-1 text-slate-400">
            {insightNote && (
              <button
                type="button"
                onClick={() => setShowNote((v) => !v)}
                className={`p-1.5 rounded-lg transition-colors ${
                  showNote
                    ? 'bg-violet-50 text-[#7C4DFF] dark:bg-violet-950/60'
                    : 'hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                aria-label="Toggle channel insight"
              >
                <NoteSparkleIcon className="w-4 h-4" />
              </button>
            )}
            {onExpand && (
              <button
                type="button"
                onClick={onExpand}
                className="p-1.5 rounded-lg hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Expand details"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {showNote && insightNote && (
          <div className="mt-3 p-2.5 rounded-xl bg-[#F4F5F8] dark:bg-slate-800/70 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums leading-relaxed">
            {insightNote}
          </div>
        )}
      </div>

      {rows.length > 0 ? (
        <div className="mt-6">
          <div className="relative space-y-5 pt-3">
            <div
              className="absolute inset-y-0 left-[128px] sm:left-[142px] right-0 grid grid-cols-4 pointer-events-none"
              aria-hidden="true"
            >
              <div className="border-l border-slate-200/70 dark:border-slate-800" />
              <div className="border-l border-slate-100 dark:border-slate-800/70" />
              <div className="border-l border-slate-100 dark:border-slate-800/70" />
              <div className="border-l border-r border-slate-100 dark:border-slate-800/70" />
            </div>

            {rows.map((row, idx) => {
              const Icon = row.icon;
              const widthPct = Math.max(5, Math.min(100, (row.value / maxVal) * 100));
              const isFeatured = idx === activeIdx;

              return (
                <div
                  key={row.id}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onClick={() => row.onClick?.()}
                  className={`relative w-full flex items-center gap-2.5 text-left group ${
                    row.onClick ? 'cursor-pointer' : ''
                  }`}
                >
                  <div className="w-[118px] sm:w-[132px] shrink-0 flex items-center gap-2 pr-1">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border border-slate-100 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
                        row.iconTone ||
                        'text-violet-600 bg-violet-50 dark:bg-violet-950/70 dark:text-violet-300'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <span
                        className={`block text-[11px] truncate leading-tight ${
                          isFeatured
                            ? 'text-[#111827] dark:text-white font-semibold'
                            : 'text-slate-500 dark:text-slate-400 font-medium'
                        }`}
                      >
                        {row.label}
                      </span>
                      <span className="block text-[10px] text-slate-400 tabular-nums leading-tight">
                        {formatMoney(row.value, currency)}
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 relative h-7 flex items-center">
                    <div
                      className="h-3.5 rounded-r-[5px] transition-all duration-300"
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: CHANNEL_BAR_PALETTE[idx % CHANNEL_BAR_PALETTE.length],
                        opacity: isFeatured ? 1 : 0.65,
                        boxShadow: isFeatured
                          ? `0 4px 12px -2px ${CHANNEL_BAR_PALETTE[idx % CHANNEL_BAR_PALETTE.length]}66`
                          : undefined,
                      }}
                    />
                    {isFeatured && (
                      <span
                        className="absolute -top-5 px-2 py-0.5 rounded-full bg-[#111827] dark:bg-white text-white dark:text-[#111827] text-[10px] font-semibold shadow-md whitespace-nowrap tabular-nums pointer-events-none transition-all duration-200 z-10 -translate-x-1/2"
                        style={{
                          left: `${Math.min(82, Math.max(18, widthPct))}%`,
                        }}
                      >
                        {row.badge}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pl-[128px] sm:pl-[142px] pt-3 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
            <span>0</span>
            <span>{formatMoney(Math.round(maxVal * 0.25), currency)}</span>
            <span>{formatMoney(Math.round(maxVal * 0.5), currency)}</span>
            <span>{formatMoney(Math.round(maxVal * 0.75), currency)}</span>
            <span>{formatMoney(Math.round(maxVal), currency)}</span>
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-400 text-center py-8">{emptyText}</p>
      )}
    </section>
  );
};
