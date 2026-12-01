// Hand-drawn pixel sprites rendered as crisp inline SVG.
// '#' = currentColor (so icons follow the text colour), '.' = transparent,
// any other character is looked up in the sprite's palette.
import { TIERS } from './config.js';

const ICONS = {
  bolt: [
    '....###.',
    '...###..',
    '..###...',
    '.###....',
    '.######.',
    '....###.',
    '...###..',
    '..###...',
    '..##....',
    '.##.....',
    '.#......',
  ],
  gear: [
    '...#.#...',
    '.#.###.#.',
    '..#####..',
    '.###.###.',
    '###...###',
    '.###.###.',
    '..#####..',
    '.#.###.#.',
    '...#.#...',
  ],
  ruler: [
    '##########',
    '#.#.#.#.##',
    '#.#...#..#',
    '#........#',
    '##########',
  ],
  chip: [
    '..#.#.#..',
    '.#######.',
    '##.....##',
    '.#.....#.',
    '##.....##',
    '.#.....#.',
    '##.....##',
    '.#######.',
    '..#.#.#..',
  ],
  bridge: [
    '.#.......#.',
    '.##.....##.',
    '.#.#...#.#.',
    '.#..###..#.',
    '###########',
    '.#.......#.',
    '.#.......#.',
  ],
  wrench: [
    '......#.#',
    '......###',
    '.....###.',
    '....###..',
    '...###...',
    '..###....',
    '.###.....',
    '#.#......',
    '###......',
  ],
  tower: [
    '...#...',
    '...#...',
    '..###..',
    '..#.#..',
    '..###..',
    '.#...#.',
    '.#####.',
    '.#...#.',
    '#.....#',
    '#######',
    '#.....#',
  ],
  code: [
    '..#...#.#..',
    '.#....#..#.',
    '#....#....#',
    '.#...#...#.',
    '..#.#...#..',
  ],
  ingot: [
    '..######..',
    '.#......#.',
    '##########',
    '#........#',
    '##########',
  ],
  rocket: [
    '...#...',
    '..###..',
    '..#.#..',
    '..###..',
    '..#.#..',
    '..###..',
    '.#####.',
    '#.###.#',
    '#..#..#',
    '...#...',
    '..#.#..',
  ],
  hardhat: [
    '....###....',
    '..##.#.##..',
    '.#...#...#.',
    '.#...#...#.',
    '.#########.',
    '###########',
  ],
  scroll: [
    '#######',
    '.#...#.',
    '..#.#..',
    '...#...',
    '..#.#..',
    '.#.#.#.',
    '#######',
  ],
  flask: [
    '...###...',
    '...#.#...',
    '...#.#...',
    '..#...#..',
    '.#.....#.',
    '#..###..#',
    '#.#####.#',
    '#########',
  ],
  atom: [
    '....#....',
    '..#.#.#..',
    '.#..#..#.',
    '#########',
    '.#..#..#.',
    '..#.#.#..',
    '....#....',
  ],
  help: [
    '.#####.',
    '##...##',
    '.....##',
    '....##.',
    '...##..',
    '...##..',
    '.......',
    '...##..',
    '...##..',
  ],
  stats: [
    '.......##',
    '.......##',
    '....##.##',
    '....##.##',
    '.##.##.##',
    '.##.##.##',
    '.##.##.##',
    '.........',
    '#########',
  ],
  soundOn: [
    '...#.....',
    '..##...#.',
    '####.#..#',
    '####..#.#',
    '####..#.#',
    '####.#..#',
    '..##...#.',
    '...#.....',
  ],
  soundOff: [
    '...#.....',
    '..##.....',
    '####.#..#',
    '####..##.',
    '####..##.',
    '####.#..#',
    '..##.....',
    '...#.....',
  ],
  share: [
    '....#....',
    '...###...',
    '..#.#.#..',
    '....#....',
    '....#....',
    '##..#..##',
    '#.......#',
    '#.......#',
    '#########',
  ],
  close: [
    '##...##',
    '###.###',
    '.#####.',
    '..###..',
    '.#####.',
    '###.###',
    '##...##',
  ],
  home: [
    '....#....',
    '...###...',
    '..#####..',
    '.#######.',
    '#########',
    '.##...##.',
    '.##.#.##.',
    '.##.#.##.',
  ],
  clock: [
    '..#####..',
    '.#..#..#.',
    '#...#...#',
    '#...#...#',
    '#...###.#',
    '#.......#',
    '#.......#',
    '.#.....#.',
    '..#####..',
  ],
  check: [
    '.......##',
    '......##.',
    '.....##..',
    '##..##...',
    '.####....',
    '..##.....',
  ],
  cross: [
    '#...#',
    '.#.#.',
    '..#..',
    '.#.#.',
    '#...#',
  ],
  play: [
    '#...',
    '##..',
    '###.',
    '####',
    '###.',
    '##..',
    '#...',
  ],
  flame: [
    '...#....',
    '...##...',
    '..###.#.',
    '.#####..',
    '.######.',
    '########',
    '###..###',
    '.##..##.',
    '..####..',
  ],
};

const MASCOT_PALETTE = {
  k: '#1b1533',
  y: '#ffd23f',
  Y: '#fff6c8',
  o: '#ff8a3d',
  g: '#a3abd0',
  G: '#5b6390',
};

const MASCOT_OPEN = [
  '....kkkk....',
  '..kkyyyykk..',
  '.kyyYYyyyyk.',
  '.kyYYyyyyyk.',
  'kyyYyyyyyyyk',
  'kyyykyyykyyk',
  'kyyykyyykyyk',
  'kyyyyyyyyyyk',
  '.kyykyyykyk.',
  '.kyyykkkyyk.',
  '..kyyyyyyk..',
  '...kooook...',
  '...kggggk...',
  '...kGGGGk...',
  '...kggggk...',
  '....kGGk....',
];

const MASCOT_BLINK = MASCOT_OPEN.map((row, i) => (i === 5 ? 'kyyyyyyyyyyk' : i === 6 ? 'kyykkkykkkyk' : row));

function rectsFor(rows, palette) {
  let out = '';
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      if (c === '.' || c === ' ') {
        x++;
        continue;
      }
      let end = x + 1;
      while (end < row.length && row[end] === c) end++;
      const fill = c === '#' ? 'currentColor' : palette[c] || 'currentColor';
      out += `<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${fill}"/>`;
      x = end;
    }
  });
  return out;
}

export function spriteSvg(rows, { palette = {}, scale = 3, cls = '', label = '' } = {}) {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true" focusable="false"';
  return `<svg class="px ${cls}" viewBox="0 0 ${w} ${h}" width="${w * scale}" height="${h * scale}" shape-rendering="crispEdges" ${a11y}>${rectsFor(rows, palette)}</svg>`;
}

export function icon(name, scale = 3, cls = '') {
  const rows = ICONS[name] || ICONS.bolt;
  return spriteSvg(rows, { scale, cls: `icon icon-${name} ${cls}` });
}

// Light-bulb mascot with a two-frame blink (CSS swaps the frames).
export function mascot(scale = 5) {
  const w = MASCOT_OPEN[0].length;
  const h = MASCOT_OPEN.length;
  return `<span class="mascot" style="width:${w * scale}px;height:${h * scale}px">${spriteSvg(MASCOT_OPEN, {
    palette: MASCOT_PALETTE,
    scale,
    cls: 'mascot-open',
  })}${spriteSvg(MASCOT_BLINK, { palette: MASCOT_PALETTE, scale, cls: 'mascot-blink' })}</span>`;
}

/**
 * Six-cell battery gauge. `tier` 0..5 lights tier+1 cells in that tier's
 * colour; -1 draws an empty, dead battery.
 */
export function meter(tier, scale = 3, cls = '', { charge = false, stepMs = 150 } = {}) {
  const lit = tier + 1;
  const color = tier >= 0 ? TIERS[tier].color : '#3a3f5c';
  const cells = TIERS.length;
  const w = 2 + 1 + cells * 3 + (cells - 1) + 1 + 2;
  const h = 9;
  const outline = '#e8ebff';
  let r = '';
  let cellIndex = -1;
  const rect = (x, y, ww, hh, fill) => {
    // While charging, lit cells start dark and switch on one after another.
    const charging = charge && fill === color && cellIndex >= 0;
    const extra = charging ? ` class="charge-cell" style="animation-delay:${cellIndex * stepMs}ms"` : '';
    r += `<rect x="${x}" y="${y}" width="${ww}" height="${hh}" fill="${fill}"${extra}/>`;
  };
  const bodyW = w - 2;
  rect(1, 0, bodyW - 2, 1, outline);
  rect(1, h - 1, bodyW - 2, 1, outline);
  rect(0, 1, 1, h - 2, outline);
  rect(bodyW - 1, 1, 1, h - 2, outline);
  rect(bodyW, 3, 2, 3, outline);
  for (let i = 0; i < cells; i++) {
    const x = 2 + i * 4;
    cellIndex = i;
    rect(x, 2, 3, 5, i < lit ? color : '#2a2e48');
  }
  cellIndex = -1;
  const label = tier >= 0 ? `${TIERS[tier].name} power level` : 'No power';
  return `<svg class="px meter ${cls}" viewBox="0 0 ${w} ${h}" width="${w * scale}" height="${h * scale}" shape-rendering="crispEdges" role="img" aria-label="${label}">${r}</svg>`;
}

// Single square for share-style summaries, drawn instead of emoji on screen.
export function tierSquare(tier, scale = 4) {
  const color = tier >= 0 ? TIERS[tier].color : '#2a2e48';
  return `<svg class="px sq" viewBox="0 0 4 4" width="${4 * scale}" height="${4 * scale}" shape-rendering="crispEdges" aria-hidden="true"><rect width="4" height="4" fill="${color}"/><rect x="0" y="3" width="4" height="1" fill="#000" fill-opacity=".25"/><rect x="0" y="0" width="3" height="1" fill="#fff" fill-opacity=".25"/></svg>`;
}

// Favicon / small logo helper
export function boltLogo(scale = 4) {
  return spriteSvg(ICONS.bolt, { scale, cls: 'logo-bolt' });
}
