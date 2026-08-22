'use client';

import { useTheme } from 'next-themes';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/cjs/styles/prism';

// Prism theme matching the active color mode (resolvedTheme folds "system" into light/dark).
export function useSyntaxTheme() {
  const { resolvedTheme } = useTheme();
  return resolvedTheme === 'dark' ? oneDark : oneLight;
}
