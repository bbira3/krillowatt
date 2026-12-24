// Loads prompt packs listed in data/packs.json and builds each prompt's matcher when it's first needed.
import { buildMatcher } from './matcher.js';

const DATA_ROOT = new URL('../data/', import.meta.url);

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`invalid JSON (${err.message})`);
  }
}

/**
 * Returns { prompts, byId, warnings }. A broken pack is skipped with a warning
 * instead of taking the whole game down.
 */
export async function loadPrompts() {
  const warnings = [];
  const index = await fetchJson(new URL('packs.json', DATA_ROOT));
  const files = Array.isArray(index.packs) ? index.packs : [];

  const packs = await Promise.all(
    files.map(async (file) => {
      try {
        return { file, data: await fetchJson(new URL(`packs/${file}`, DATA_ROOT)) };
      } catch (err) {
        warnings.push(`Couldn't load data/packs/${file}: ${err.message}`);
        return null;
      }
    })
  );

  const prompts = [];
  const byId = new Map();
  for (const pack of packs) {
    if (!pack) continue;
    const { file, data } = pack;
    const category = data.name || file.replace(/\.json$/, '');
    const icon = data.icon || 'bolt';
    for (const p of data.prompts || []) {
      if (!p || !p.id || !p.prompt) {
        warnings.push(`${file}: a prompt is missing "id" or "prompt"`);
        continue;
      }
      if (byId.has(p.id)) {
        warnings.push(`${file}: duplicate prompt id "${p.id}" (skipped)`);
        continue;
      }
      if (!Object.values(p.answers || {}).some((list) => Array.isArray(list) && list.length)) {
        warnings.push(`${file}: prompt "${p.id}" has no answers (skipped)`);
        continue;
      }
      let matcher = null;
      const prompt = {
        id: p.id,
        text: p.prompt,
        hint: p.hint || '',
        expert: p.difficulty === 'expert',
        broad: p.broad === true,
        added: typeof p.added === 'string' ? p.added : '',
        category,
        icon,
        // Built the first time the prompt is played: indexing every answer up
        // front would slow the page load. tools/validate.mjs reports problems.
        get matcher() {
          if (!matcher) {
            matcher = buildMatcher(p);
            if (matcher.problems.length) console.warn(`[krillowatt] ${file} / ${p.id}:\n  ${matcher.problems.join('\n  ')}`);
          }
          return matcher;
        },
      };
      prompts.push(prompt);
      byId.set(p.id, prompt);
    }
  }
  return { prompts, byId, warnings };
}
