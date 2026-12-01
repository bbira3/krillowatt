// Spoiler-free, Wordle-style share text and clipboard helpers.
import { SHARE_URL, MAX_SCORE, tierInfo, ratingFor } from './config.js';

export function gameUrl() {
  if (SHARE_URL) return SHARE_URL;
  try {
    const url = new URL('./', window.location.href);
    url.search = '';
    url.hash = '';
    return url.href;
  } catch {
    return '';
  }
}

export function shareText(result) {
  const squares = result.answers.map((a) => tierInfo(a.tier).emoji).join('');
  const title =
    result.mode === 'daily' ? `⚡ Krillowatt · Daily Shift #${result.shift}` : '⚡ Krillowatt · Overtime';
  const lines = [
    title,
    `${result.date} · ${result.score}/${MAX_SCORE} · ${ratingFor(result.score).name}`,
    squares,
    gameUrl(),
  ];
  return lines.filter(Boolean).join('\n');
}

// Resolves true when the text reached the clipboard.
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
