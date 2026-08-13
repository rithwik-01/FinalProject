"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";

const OPTIONS = [
  { value: "system", label: "System", d: "M3 5h18v11H3zM8 20h8M12 16v4" },
  { value: "light", label: "Light", d: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" },
  { value: "dark", label: "Dark", d: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" },
] as const;

export default function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // Avoid hydration mismatch: theme is unknown on the server.
  useEffect(() => setMounted(true), []);

  return (
    <div role="group" aria-label="Theme" className="inline-flex rounded-md border border-[var(--control-border)] bg-[var(--surface-1)] p-0.5">
      {OPTIONS.map(({ value, label, d }) => {
        const active = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            aria-label={label}
            title={label}
            onClick={() => setTheme(value)}
            className={`cursor-pointer rounded p-1.5 transition-colors duration-150 ${active ? 'bg-[var(--primary-soft)] text-[var(--primary)]' : 'text-[var(--text-secondary)] hover:bg-[var(--surface-2)]'}`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4" aria-hidden="true">
              <path d={d} />
            </svg>
          </button>
        );
      })}
    </div>
  );
}
