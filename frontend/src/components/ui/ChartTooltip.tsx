import React from 'react';
import { formatMoney } from '../../lib/financeMath';

interface TooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  currency?: string;
  formatter?: (value: number, name?: string) => string;
}

export const ChartTooltip: React.FC<ChartTooltipProps> = ({
  active,
  payload,
  label,
  currency = 'CAD',
  formatter,
}) => {
  const resolvedFormatter = formatter || ((v: number) => formatMoney(v, currency));
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="bg-[#111827] dark:bg-white text-white dark:text-[#111827] rounded-2xl px-3.5 py-2.5 shadow-[0_10px_25px_-5px_rgba(15,23,42,0.28)] text-xs">
      {label && (
        <p className="font-semibold text-white/90 dark:text-[#111827] mb-1.5 pb-1 border-b border-white/15 dark:border-slate-200">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-white/75 dark:text-slate-600">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || '#7C4DFF' }}
              />
              {entry.name || 'Value'}
            </span>
            <span className="font-semibold tabular-nums text-white dark:text-[#111827]">
              {resolvedFormatter(Number(entry.value || 0), entry.name)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ChartTooltip;
