import React, { useState } from 'react';

interface InfoTooltipProps {
  text: string;
  title?: string;
  align?: 'left' | 'center' | 'right';
  side?: 'top' | 'bottom';
  className?: string;
}

export const InfoTooltip: React.FC<InfoTooltipProps> = ({
  text,
  title,
  align = 'center',
  side = 'top',
  className = '',
}) => {
  const [open, setOpen] = useState(false);

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
      ? 'right-0'
      : 'left-1/2 -translate-x-1/2';

  const arrowAlignClass =
    align === 'left'
      ? 'left-2'
      : align === 'right'
      ? 'right-2'
      : 'left-1/2 -translate-x-1/2';

  const sideClass = side === 'bottom' ? 'top-full mt-2.5' : 'bottom-full mb-2.5';

  return (
    <span
      className={`relative inline-flex items-center align-middle ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={title ? `Info about ${title}` : 'More information'}
        className={`inline-flex items-center justify-center w-[18px] h-[18px] rounded-full border transition-all duration-150 cursor-help focus:outline-none ${
          open
            ? 'border-[#7C4DFF]/50 bg-[#F3EEFF] text-[#7C4DFF] dark:border-violet-400/50 dark:bg-violet-950/70 dark:text-violet-300 shadow-[0_0_0_3px_rgba(124,77,255,0.10)]'
            : 'border-slate-200/90 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/70 text-slate-400 hover:border-[#7C4DFF]/40 hover:bg-[#F3EEFF]/70 hover:text-[#7C4DFF] dark:text-slate-400 dark:hover:border-violet-500/40 dark:hover:bg-violet-950/60 dark:hover:text-violet-300 shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
        }`}
      >
        <svg
          viewBox="0 0 16 16"
          fill="none"
          className="w-2.5 h-2.5"
          aria-hidden="true"
        >
          <circle cx="8" cy="4.25" r="1.05" fill="currentColor" />
          <path
            d="M8 7.1v4.4"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
        </svg>
      </button>

      {open && (
        <span
          role="tooltip"
          className={`pointer-events-none absolute ${sideClass} ${alignClass} z-50 w-64 sm:w-72 rounded-2xl bg-white/95 dark:bg-[#161B28]/95 backdrop-blur-md text-slate-600 dark:text-slate-300 border border-slate-200/90 dark:border-slate-700/80 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.18),0_2px_6px_rgba(15,23,42,0.05)] px-3.5 py-2.5 text-[11.5px] font-normal leading-relaxed text-left whitespace-normal animate-in fade-in duration-150`}
        >
          <span
            aria-hidden="true"
            className={`absolute ${arrowAlignClass} ${
              side === 'bottom'
                ? '-top-[5px] border-t border-l'
                : '-bottom-[5px] border-b border-r'
            } w-2.5 h-2.5 rotate-45 bg-white dark:bg-[#161B28] border-slate-200/90 dark:border-slate-700/80`}
          />
          {title && (
            <span className="flex items-center gap-1.5 font-heading font-semibold text-[#111827] dark:text-white mb-1 text-[11.5px] tracking-[-0.01em]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#7C4DFF] shrink-0" aria-hidden="true" />
              <span>{title}</span>
            </span>
          )}
          <span className="block text-slate-600 dark:text-slate-300">{text}</span>
        </span>
      )}
    </span>
  );
};

export default InfoTooltip;
