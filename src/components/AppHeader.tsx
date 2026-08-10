import React from 'react';
import Brand from '@/components/Brand';
import ThemeToggle from '@/components/theme-toggle';

interface AppHeaderProps {
  /** Left-side context after the brand (breadcrumb, page title). */
  context?: React.ReactNode;
  /** Right-side tools, rendered before the theme control. */
  actions?: React.ReactNode;
  /** Content to place before the brand (e.g. a mobile nav toggle). */
  leading?: React.ReactNode;
  /** Tailwind max-width class for the inner container; omit for full width. */
  widthClass?: string;
}

export default function AppHeader({ context, actions, leading, widthClass = '' }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-16 flex-shrink-0 border-b border-[var(--border)] bg-[var(--surface-1)]">
      <div className={`${widthClass} mx-auto h-full px-4 md:px-6 flex items-center justify-between gap-3`}>
        <div className="flex items-center gap-3 min-w-0">
          {leading}
          <Brand />
          {context && (
            <>
              <span className="text-[var(--border-strong)] hidden sm:inline" aria-hidden="true">/</span>
              <div className="min-w-0 hidden sm:block">{context}</div>
            </>
          )}
        </div>
        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
          {actions}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
