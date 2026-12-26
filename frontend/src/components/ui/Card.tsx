import React from 'react';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  noPadding?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  title,
  subtitle,
  headerAction,
  noPadding = false,
}) => {
  return (
    <section
      className={`bg-white dark:bg-slate-900 border border-slate-200/75 dark:border-slate-800/90 rounded-[20px] shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] transition-colors duration-200 ${className}`}
    >
      {(title || subtitle || headerAction) && (
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            {title && (
              <h3 className="text-[15px] sm:text-base font-heading font-bold text-slate-900 dark:text-slate-50 tracking-tight">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {subtitle}
              </p>
            )}
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-5 sm:p-6'}>{children}</div>
    </section>
  );
};

export default Card;
