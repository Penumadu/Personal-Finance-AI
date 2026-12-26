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
    <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 shadow-xl text-xs">
      {label && (
        <p className="font-semibold text-slate-900 dark:text-white mb-1.5 pb-1 border-b border-slate-100 dark:border-slate-800">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || '#4F46E5' }}
              />
              {entry.name || 'Value'}
            </span>
            <span className="font-bold tabular-nums text-slate-900 dark:text-white">
              {resolvedFormatter(Number(entry.value || 0), entry.name)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ChartTooltip;
