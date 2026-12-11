import crypto from 'crypto';

/**
 * Where a contact falls in an A/B test, decided only by the test and the contact, so every
 * variant's campaign (and later the winner's) agrees without storing anything:
 * - a number 0..variantCount-1: the contact gets that test version
 * - -1: the contact is not in the test sample and gets the winner later.
 */
export function abBucket(groupId: string, contactId: string, testPercentage: number, variantCount: number): number {
  if (variantCount < 1) return -1;
  const pct = Math.min(100, Math.max(0, testPercentage)) / 100;
  // First 8 hex digits of a hash give an even spread in [0, 1)
  const h = parseInt(crypto.createHash('sha1').update(`${groupId}:${contactId}`).digest('hex').slice(0, 8), 16) / 0x100000000;
  if (h >= pct) return -1;
  return Math.min(variantCount - 1, Math.floor((h / pct) * variantCount));
}

export interface VariantStats {
  id: string;
  stat_sent?: number | string | null;
  stat_opened?: number | string | null;
  stat_clicked?: number | string | null;
}

/** Rate used to judge a variant: opens or clicks per email sent (0 when nothing was sent). */
export function variantRate(v: VariantStats, criteria: string): number {
  const sent = Number(v.stat_sent) || 0;
  if (sent === 0) return 0;
  const hits = criteria === 'click_rate' ? Number(v.stat_clicked) || 0 : Number(v.stat_opened) || 0;
  return hits / sent;
}

/**
 * The winning variant: best rate for the chosen criteria. Ties go to the variant that sent more,
 * then to the earlier one. With nothing sent at all, the first variant wins.
 */
export function chooseWinner(variants: VariantStats[], criteria: string): string | null {
  if (variants.length === 0) return null;
  let best = variants[0];
  for (const v of variants.slice(1)) {
    const diff = variantRate(v, criteria) - variantRate(best, criteria);
    if (diff > 0 || (diff === 0 && (Number(v.stat_sent) || 0) > (Number(best.stat_sent) || 0))) best = v;
  }
  return best.id;
}
