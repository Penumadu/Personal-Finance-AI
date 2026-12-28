import React, { useState } from 'react';
import { Info } from 'lucide-react';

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

  const sideClass = side === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2';

  return (
    <span
      className={`relative inline-flex items-center align-middle group ${className}`}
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
        className="inline-flex items-center justify-center w-4 h-4 rounded-full text-slate-400 hover:text-[#7C4DFF] dark:text-slate-500 dark:hover:text-violet-300 transition-colors cursor-help focus:outline-none"
      >
        <Info className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {open && (
        <span
          role="tooltip"
          className={`pointer-events-none absolute ${sideClass} ${alignClass} z-50 w-60 sm:w-64 rounded-xl bg-[#111827] dark:bg-slate-800 text-slate-100 border border-slate-700/80 shadow-[0_12px_28px_-6px_rgba(15,23,42,0.45)] px-3 py-2 text-[11px] font-normal leading-relaxed text-left whitespace-normal`}
        >
          {title && (
            <span className="block font-semibold text-white mb-0.5 text-[11px]">
              {title}
            </span>
          )}
          <span className="block text-slate-200">{text}</span>
        </span>
      )}
    </span>
  );
};

export default InfoTooltip;
