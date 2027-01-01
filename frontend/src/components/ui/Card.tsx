import React, { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { NoteSparkleIcon } from './BentoPrimitives';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  insightNote?: React.ReactNode;
  onExpand?: () => void;
  noPadding?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  title,
  subtitle,
  headerAction,
  insightNote,
  onExpand,
  noPadding = false,
}) => {
  const [showInsight, setShowInsight] = useState(false);
  const hasHeader = Boolean(title || subtitle || headerAction || insightNote || onExpand);

  return (
    <section
      className={`bg-white dark:bg-[#131722] border border-white/90 dark:border-slate-800/90 rounded-[24px] shadow-[0_10px_28px_-10px_rgba(15,23,42,0.07),0_1px_3px_rgba(15,23,42,0.03)] transition-colors duration-200 flex flex-col ${className}`}
    >
      {hasHeader && (
        <div className="px-5 sm:px-6 pt-5 pb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            {title && (
              <h3 className="text-[16px] sm:text-[17px] font-heading font-semibold text-[#111827] dark:text-slate-50 tracking-[-0.015em]">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="text-xs text-slate-400 dark:text-slate-400 mt-0.5 leading-snug">
                {subtitle}
              </p>
            )}
          </div>
          {(headerAction || insightNote || onExpand) && (
            <div className="shrink-0 flex items-center gap-1.5">
              {headerAction}
              {insightNote && (
                <button
                  type="button"
                  onClick={() => setShowInsight((v) => !v)}
                  className={`p-1.5 rounded-lg transition-colors ${
                    showInsight
                      ? 'bg-violet-50 text-[#7C4DFF] dark:bg-violet-950/60'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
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
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  aria-label="Expand details"
                >
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {showInsight && insightNote && (
        <div className="mx-5 sm:mx-6 mb-3 p-2.5 rounded-xl bg-[#F4F5F8] dark:bg-slate-800/70 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums leading-relaxed">
          {insightNote}
        </div>
      )}
      <div className={noPadding ? 'flex-1 flex flex-col' : hasHeader ? 'px-5 sm:px-6 pb-5 sm:pb-6 pt-1 flex-1 flex flex-col' : 'p-5 sm:p-6 flex-1 flex flex-col'}>
        {children}
      </div>
    </section>
  );
};

export default Card;
