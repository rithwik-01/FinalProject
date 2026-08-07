import Link from 'next/link';
import { APP_NAME } from '@/utils/brand';

// Open-file glyph with code brackets; single stroke, inherits currentColor.
export function BrandMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M10 13l-2 2 2 2" />
      <path d="M14 13l2 2-2 2" />
    </svg>
  );
}

export default function Brand() {
  return (
    <Link href="/" aria-label={APP_NAME} className="flex items-center gap-2 flex-shrink-0 text-[var(--text-primary)] font-semibold text-lg tracking-tight rounded-md">
      <span className="text-[var(--primary)]"><BrandMark /></span>
      <span className="hidden min-[430px]:inline">{APP_NAME}</span>
    </Link>
  );
}
