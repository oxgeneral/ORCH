/** Semantic colors shared by the Ink dashboard and its live palette switcher. */
import chalk from 'chalk';
import type { TaskStatus } from '../domain/task.js';
import type { GoalStatus } from '../domain/goal.js';
import type { TuiPaletteName } from '../domain/global-config.js';

export interface TuiColorPalette {
  /** Terminal canvas. Other palettes retain the native background. */
  canvas?: string;
  amber: string;
  amberDim: string;
  green: string;
  red: string;
  blue: string;
  yellow: string;
  cyan: string;
  purple: string;
  white: string;
  silver: string;
  gray: string;
  dim: string;
  ghost: string;
  rule: string;
  void: string;
  errorBg: string;
  warnBg: string;
  successBg: string;
  infoBg: string;
  toolBg: string;
  accentBg: string;
  neutralBg: string;
  alternatingRowBg: string;
  /** Foreground rendered on saturated solid fills. */
  solidText: string;
  pink: string;
  olive: string;
  orange: string;
}

export const TUI_PALETTES: Readonly<Record<TuiPaletteName, Readonly<TuiColorPalette>>> = {
  studio: {
    canvas: '#211b34',
    amber: '#c6a5ff',
    amberDim: '#b696ef',
    green: '#56ebdf',
    red: '#ff888d',
    blue: '#93bcff',
    yellow: '#ffd077',
    cyan: '#7de2ef',
    purple: '#d3baff',
    white: '#faf4ff',
    silver: '#b6abcf',
    gray: '#aca1c7',
    dim: '#a79abc',
    ghost: '#877b9e',
    rule: '#4f4864',
    void: '#372f4c',
    errorBg: '#3a263e',
    warnBg: '#392f3b',
    successBg: '#273246',
    infoBg: '#2d2947',
    toolBg: '#2b304b',
    accentBg: '#332a4a',
    neutralBg: '#302943',
    alternatingRowBg: '#2b243e',
    solidText: '#1d1531',
    pink: '#ff95d0',
    olive: '#a6d78e',
    orange: '#ffa878',
  },
  amber: {
    amber: '#ffaf00',
    amberDim: '#af8700',
    green: '#5faf87',
    red: '#d75f5f',
    blue: '#5fafd7',
    yellow: '#d7af00',
    cyan: '#5fd7d7',
    purple: '#af87ff',
    white: '#eeeeee',
    silver: '#bcbcbc',
    gray: '#808080',
    dim: '#585858',
    ghost: '#3a3a3a',
    rule: '#3a3a3a',
    void: '#262626',
    errorBg: '#3d1515',
    warnBg: '#3d2e0a',
    successBg: '#0f2d1f',
    infoBg: '#1a1a22',
    toolBg: '#0f1f2d',
    accentBg: '#2d1f0a',
    neutralBg: '#1a1a22',
    alternatingRowBg: '#1a1a1a',
    solidText: '#0a0a0c',
    pink: '#d787af',
    olive: '#afaf5f',
    orange: '#d7875f',
  },
  ocean: {
    amber: '#5fafff',
    amberDim: '#5f87af',
    green: '#5fd7af',
    red: '#ff6b6b',
    blue: '#87afff',
    yellow: '#ffd75f',
    cyan: '#5fd7ff',
    purple: '#af87ff',
    white: '#f0f6ff',
    silver: '#b8c7d9',
    gray: '#7890a8',
    dim: '#52677a',
    ghost: '#304252',
    rule: '#304252',
    void: '#17212b',
    errorBg: '#3a171d',
    warnBg: '#352e12',
    successBg: '#102d29',
    infoBg: '#14283a',
    toolBg: '#102f46',
    accentBg: '#12304a',
    neutralBg: '#182631',
    alternatingRowBg: '#141d2b',
    solidText: '#07131d',
    pink: '#ff87d7',
    olive: '#afd787',
    orange: '#ff9f5f',
  },
  forest: {
    amber: '#5fd787',
    amberDim: '#5f9f6f',
    green: '#87d75f',
    red: '#e06c75',
    blue: '#5fafd7',
    yellow: '#d7d75f',
    cyan: '#87d7af',
    purple: '#af87d7',
    white: '#edf5ed',
    silver: '#b8c9b8',
    gray: '#7f967f',
    dim: '#536b57',
    ghost: '#34483a',
    rule: '#34483a',
    void: '#1b271e',
    errorBg: '#3a191c',
    warnBg: '#303013',
    successBg: '#12351d',
    infoBg: '#1a2b20',
    toolBg: '#15302a',
    accentBg: '#14351f',
    neutralBg: '#1c2920',
    alternatingRowBg: '#172219',
    solidText: '#09150c',
    pink: '#d787af',
    olive: '#afd75f',
    orange: '#d79f5f',
  },
  violet: {
    amber: '#af87ff',
    amberDim: '#7f5faf',
    green: '#5fd7a7',
    red: '#ff6b87',
    blue: '#8787ff',
    yellow: '#ffd75f',
    cyan: '#5fd7d7',
    purple: '#d787ff',
    white: '#f4efff',
    silver: '#c7bbd9',
    gray: '#9380a8',
    dim: '#655477',
    ghost: '#433552',
    rule: '#433552',
    void: '#251b2d',
    errorBg: '#401724',
    warnBg: '#382c12',
    successBg: '#123026',
    infoBg: '#271d36',
    toolBg: '#1c2342',
    accentBg: '#30204a',
    neutralBg: '#261e30',
    alternatingRowBg: '#1d1826',
    solidText: '#130a1d',
    pink: '#ff87d7',
    olive: '#afd787',
    orange: '#ff9f7f',
  },
  light: {
    amber: '#9a6700',
    amberDim: '#7a5200',
    green: '#1a7f37',
    red: '#b42318',
    blue: '#175cd3',
    yellow: '#946200',
    cyan: '#007a85',
    purple: '#6941c6',
    white: '#1d2939',
    silver: '#344054',
    gray: '#5d6678',
    dim: '#475467',
    ghost: '#667085',
    rule: '#667085',
    void: '#f2f4f7',
    errorBg: '#fef3f2',
    warnBg: '#fffaeb',
    successBg: '#ecfdf3',
    infoBg: '#eff8ff',
    toolBg: '#eef4ff',
    accentBg: '#fff7e0',
    neutralBg: '#f2f4f7',
    alternatingRowBg: '#f8fafc',
    solidText: '#ffffff',
    pink: '#c11574',
    olive: '#5f6f13',
    orange: '#b54708',
  },
};

// In 256-color terminals Chalk rounds every dark Studio surface to the
// same mid-gray (59). Pick explicit xterm swatches for the affected tones.
const studio256: TuiColorPalette = {
  ...TUI_PALETTES.studio,
  canvas: 'ansi256(234)',
  solidText: 'ansi256(233)',
  neutralBg: 'ansi256(236)',
  alternatingRowBg: 'ansi256(235)',
  accentBg: 'ansi256(53)',
  successBg: 'ansi256(23)',
  errorBg: 'ansi256(52)',
  warnBg: 'ansi256(58)',
  infoBg: 'ansi256(17)',
  toolBg: 'ansi256(17)',
  rule: 'ansi256(60)',
  silver: 'ansi256(146)',
  ghost: 'ansi256(103)',
  green: 'ansi256(86)',
};

function terminalPalette(name: TuiPaletteName): Readonly<TuiColorPalette> {
  return name === 'studio' && chalk.level === 2 ? studio256 : TUI_PALETTES[name];
}

/** Mutable live palette. Imports keep the same object reference across TUI rerenders. */
export const tuiColors: TuiColorPalette = { ...terminalPalette('studio') };

export function applyTuiPalette(name: TuiPaletteName): void {
  Object.assign(tuiColors, { canvas: undefined }, terminalPalette(name));
}

/** Preserve a semantic color token while switching between palette values. */
export function remapTuiColor(
  color: string,
  from: TuiPaletteName,
  to: TuiPaletteName,
): string {
  const fromPalette = terminalPalette(from);
  const token = (Object.keys(fromPalette) as Array<keyof TuiColorPalette>)
    .find((key) => fromPalette[key] === color);
  return token ? terminalPalette(to)[token] ?? color : color;
}

export function getAgentColors(): readonly string[] {
  return [
    tuiColors.green,
    tuiColors.pink,
    tuiColors.yellow,
    tuiColors.blue,
    tuiColors.purple,
    tuiColors.cyan,
    tuiColors.olive,
    tuiColors.orange,
  ];
}

/** Heavy horizontal rule character (━) */
export const HEAVY_RULE = '\u2501';
/** Light horizontal rule character (─) */
export const LIGHT_RULE = '\u2500';
/** Dot separator (·) */
export const DOT = '\u00B7';
/** Lozenge (◈) — review status, team headers */
export const LOZENGE = '\u25C8';
/** Star (★) — team leads */
export const STAR = '\u2605';
/** Loop arrow (⟳) — autonomous mode */
export const LOOP = '\u27F3';
/** Filled diamond (◆) — brand marker, onboarding */
export const DIAMOND = '\u25C6';

const TASK_STATUS_COLOR_TOKEN: Record<TaskStatus, Exclude<keyof TuiColorPalette, 'canvas'>> = {
  in_progress: 'green',
  retrying: 'yellow',
  review: 'pink',
  todo: 'yellow',
  done: 'silver',
  failed: 'red',
  cancelled: 'dim',
};

/** Resolve a task status color from the active palette. */
export function getTaskStatusColor(status: TaskStatus): string {
  return tuiColors[TASK_STATUS_COLOR_TOKEN[status]];
}

/**
 * Pre-computed rule strings to avoid per-render Intl.Segmenter overhead.
 * Unicode box-drawing chars force the slow Segmenter path in string-width;
 * caching the repeated strings means each unique length is allocated once.
 */
const _heavyCache = new Map<number, string>();
const _lightCache = new Map<number, string>();
export function heavyRule(len: number): string {
  if (len <= 0) return '';
  let s = _heavyCache.get(len);
  if (!s) { s = HEAVY_RULE.repeat(len); _heavyCache.set(len, s); }
  return s;
}
export function lightRule(len: number): string {
  if (len <= 0) return '';
  let s = _lightCache.get(len);
  if (!s) { s = LIGHT_RULE.repeat(len); _lightCache.set(len, s); }
  return s;
}

/** Cap a string to maxLen chars, appending '…' if truncated. */
export function capLine(s: string, maxLen: number): string {
  return s.length > maxLen ? s.slice(0, maxLen - 1) + '\u2026' : s;
}

/** Max chars for goal descriptions/progress reports rendered in TUI panels. */
export const MAX_PANEL_TEXT = 10_000;

/** Cap an optional multi-line text block, appending a truncation notice. Returns undefined for empty/missing strings. */
export function capText(s: string | undefined, max: number = MAX_PANEL_TEXT): string | undefined {
  if (!s) return undefined;
  return s.length > max ? s.slice(0, max) + '\n\u2026[truncated]' : s;
}

const GOAL_STATUS_COLOR_TOKEN: Record<GoalStatus, Exclude<keyof TuiColorPalette, 'canvas'>> = {
  active: 'green',
  paused: 'dim',
  achieved: 'amber',
  abandoned: 'ghost',
};

/** Resolve a goal status color from the active palette. */
export function getGoalStatusColor(status: GoalStatus): string {
  return tuiColors[GOAL_STATUS_COLOR_TOKEN[status]];
}
