import type { MediaAsset } from '../../api/media';

/** Guess what a pasted link points at from its extension (defaults to image, the common case). */
export function kindFromUrl(url: string): MediaAsset['kind'] {
  const path = url.split(/[?#]/)[0].toLowerCase();
  if (/\.(pdf|docx?|xlsx?|pptx?|txt|csv|zip)$/.test(path)) return 'document';
  if (/\.(mp4|mov|3gp|webm)$/.test(path)) return 'video';
  return 'image';
}
