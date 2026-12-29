/** Props of the quota progress row in the student dashboard. */
export interface QuotaRowProps {
  name: string;
  consumed: number;
  total: number;
  remaining: number;
}

import type { CSSProperties } from 'react';

/** Props of the quota progress row in the student dashboard. */
export interface QuotaRowProps {
  name: string;
  consumed: number;
  total: number;
  remaining: number;
}

/**
 * Inline `style` is needed for values computed at runtime (quota fill
 * width/color). This type keeps those CSS custom properties cast-free.
 */
export type CSSVars = CSSProperties & Record<`--${string}`, string>;
