# Krillowatt ⚡

A pixel-art engineering trivia game where **rarer correct answers score more**.
Each prompt has dozens of right answers. Name a common one for a trickle of power;
name an obscure one to light up the whole city.

**Play it:** https://bbira3.github.io/krillowatt/

- **7 prompts per shift**, 25 seconds each. Guesses that aren't on the list cost nothing but time. Your first correct answer locks in.
- **Typo help:** if a guess is one or two letters off a real answer, the game asks "Did you mean…?" and you press Enter again (or tap it) to accept. It never corrects silently.
- **Six rarity tiers:** Milliwatt 10 · Watt 25 · Kilowatt 40 · Megawatt 60 · Gigawatt 80 · Krillowatt 100.
- **Daily Shift:** the same 7 prompts for everyone on a given (local) date. You can play it once per day, and it tracks your streak.
- **Overtime:** unlimited random rounds for practice. **Expert prompts** in Settings adds the specialist prompts.
- **An evolving city:** a full-screen isometric pixel city sits behind the game. Each shift starts as a small town at dusk; points make it spread outward, towers climb, and solar panels, rooftop gardens and windmills appear. A great run raises the Krillowatt Tower. Big answers send lightning across the rooftops and flash every window in the city. Each rarity tier you hit switches on a landmark (porch lights, streetlights and a tram, neon and traffic, a ferris wheel and a tower crane, a power station with searchlights, a fusion core with lightning and fireworks). Misses cause brownouts.
- **Share:** copies a spoiler-free emoji summary with the date and the game link.

The game is plain HTML, CSS and vanilla JavaScript (ES modules), with no build step and no dependencies.
Progress is stored in `localStorage`. If the browser blocks storage, the game still runs; it just forgets your progress when the tab closes.

## Play locally

ES modules don't load from `file://`, so serve the folder over HTTP. If you have Node.js:

```
node tools/serve.mjs
```

Then open <http://localhost:8080/>. (`npx serve` or `python -m http.server` also work.)

## Publish on GitHub Pages

1. Create a GitHub repository named `krillowatt` and push the **contents** of this folder to its root.
2. In the repository, open **Settings → Pages**. Under "Build and deployment", choose **Deploy from a branch**, pick `main` and `/ (root)`, then save.
3. After a minute the game is live at `https://<your-user>.github.io/krillowatt/`.

All paths are relative, so the game works from any subpath. The `.nojekyll` file tells Pages to serve the files as-is.
The share text uses the page's own address. To force a different link, set `SHARE_URL` in `js/config.js`.

## Adding or editing prompts

All content lives in `data/`. You never need to touch the JavaScript.

```
data/
  packs.json          ← the list of pack files to load
  packs/
    units.json
    electrical.json
    ...
```

### A pack file

```json
{
  "name": "Units & Measurement",
  "icon": "ruler",
  "prompts": [
    {
      "id": "si-units",
      "prompt": "Name an SI base or derived unit",
      "hint": "Spell it out: \"newton\", not \"N\".",
      "strip": ["unit"],
      "answers": {
        "milliwatt":  ["Meter|metre", "Kilogram|kilo", "Second"],
        "watt":       ["Newton", "Joule", "Ampere|amp"],
        "kilowatt":   ["Hertz", "Pascal"],
        "megawatt":   ["Candela", "Tesla"],
        "gigawatt":   ["Becquerel", "Weber"],
        "krillowatt": ["Katal", "Steradian"]
      },
      "wrong": {
        "gram": "The SI base unit is the kilogram, not the gram.",
        "liter|litre": "Accepted for use with SI, but not an SI unit."
      }
    }
  ]
}
```

| Field | Required | What it does |
|---|---|---|
| `id` | yes | Unique, lowercase, dashes only. **Never rename an id once it's live**: saved results and the daily schedule refer to it. |
| `prompt` | yes | The question shown to the player. |
| `answers` | yes | Answers grouped by tier, most common (`milliwatt`) to rarest (`krillowatt`). |
| `hint` | no | A short clarification shown under the prompt. |
| `broad` | no | `true` for prompts any engineer could answer (units, materials, famous engineers…). Each shift deals 5 broad prompts and 2 others, so specialists still get to flex. |
| `difficulty` | no | Set to `"expert"` for deep-niche prompts. Expert prompts never appear in the Daily Shift, and appear in Overtime only when the player turns on **Expert prompts** in Settings. |
| `added` | no | The date (`"2026-12-18"`) a new prompt joins the Daily Shift. Set it to tomorrow or later when you add prompts, so shifts that have already been dealt never change. |
| `strip` | no | Filler words ignored when matching, so "suspension bridge" matches "Suspension" if `strip` is `["bridge"]`. |
| `wrong` | no | Common wrong answers, each with a short explanation shown in the reveal. |

**Answer syntax:** `"Display Name|alias|alias"`. The first name is shown to players, and every alias also counts.
Matching ignores case, accents, punctuation, spaces, a leading "the", possessive "'s" and plurals.
Guesses within one typo of an answer (5+ letters) or two typos (9+ letters) trigger a "Did you mean…?" prompt that the player confirms. `C`, `C++` and `C#` stay distinct.

**Pack icons:** `ruler`, `bolt`, `chip`, `gear`, `wrench`, `bridge`, `tower`, `code`, `ingot`, `rocket`, `hardhat`, `scroll`, `flask`, `atom`, `flame`.

**A new pack:** add the file to `data/packs/` and its filename to `data/packs.json`.

### Check your edits

```
node tools/validate.mjs        # JSON errors (with line numbers), clashing aliases, empty tiers
node tools/validate.mjs -v     # plus a table of answer counts per tier
node tools/test.mjs            # unit tests for matching, scoring and the daily picker
```

If a pack file has a syntax error, the game skips that pack, shows a warning on the home screen and keeps running.

### How the Daily Shift is chosen

Each day deals 5 broad and 2 specialist prompts, then shuffles their order. The game replays every day since `EPOCH` (in `js/config.js`), remembering when each prompt was last dealt, and each day picks at random from the prompts in each pool that have gone longest without being played. So a prompt can't come back until most of its pool has been played (over a month with the current pools), and there are no repeats at cycle boundaries.
Everyone with the same data files gets the same shift on the same date. Overtime holds back today's Daily (until you've played it) and the next three, so practice never spoils them.
Give new prompts an `added` date of tomorrow or later: they join from that day and past shifts stay exactly as they were. A shift that's already in progress or finished always keeps its saved prompts.
Shifts before `SPACED_FROM` (in `js/dates.js`) use the original deck deal.

## Project layout

```
index.html          page shell
css/style.css       pixel-art theme
js/config.js        rules: tiers, points, timer, round size, epoch, share URL
js/main.js          screens, timer and input flow
js/ui.js            markup builders (all text is HTML-escaped)
js/game.js          round state and scoring
js/matcher.js       answer normalisation, aliases, typo tolerance
js/dates.js         local dates, countdown, daily picker
js/rng.js           seeded random numbers
js/storage.js       localStorage with safe fallbacks
js/data.js          loads the packs listed in data/packs.json
js/sprites.js       pixel icons, mascot and tier meters (inline SVG)
js/city.js          full-screen isometric city (pixel + depth buffer) that evolves with your shift
js/sound.js         chiptune bleeps (Web Audio)
js/share.js         share text and clipboard
tools/              local server, data validator, tests
```

Rarity tiers are hand-curated estimates of how many players would think of each answer. They don't come from live player data.
