import React from 'react';
import { Box, Text } from 'ink';
import { tuiColors, lightRule, DIAMOND } from '../colors.js';
import { formatTokens } from '../../cli/output.js';
import { TABS, type ViewId } from './TabBar.js';
import { useAnimTick } from './useAnimTick.js';
import { useTuiPalette } from '../paletteContext.js';

const SPARK_CHARS = [' ', '\u2581', '\u2582', '\u2583', '\u2584', '\u2585', '\u2586', '\u2587', '\u2588'];

/** Sparkline — mini bar chart using 1/8-height block chars */
function Sparkline({ data, width, color }: { data: number[]; width: number; color: string }) {
  if (data.length === 0) return null;
  const display = data.slice(-width);
  const max = Math.max(...display, 1);
  const chars = display.map((v) => {
    const idx = Math.round((v / max) * (SPARK_CHARS.length - 1));
    return SPARK_CHARS[idx] ?? SPARK_CHARS[0]!;
  }).join('');
  return <Text color={color}>{chars}</Text>;
}

/** Flashing tab label — blinks 3 times (bright↔dim) then calls onComplete */
function FlashingTabLabel({
  tab, flashColor, onComplete, badge,
}: {
  tab: typeof TABS[number];
  flashColor: string;
  onComplete: () => void;
  badge: string;
}) {
  const tick = useAnimTick();
  const startTick = React.useRef(tick);
  const completedRef = React.useRef(false);
  const elapsed = tick - startTick.current;
  const PHASE_TICKS = 2;  // ticks per bright/dim phase (~240ms each)
  const TOTAL_TICKS = 3 * 2 * PHASE_TICKS; // 3 blinks × 2 phases × 2 ticks = 12 ticks

  React.useEffect(() => {
    if (elapsed >= TOTAL_TICKS && !completedRef.current) {
      completedRef.current = true;
      onComplete();
    }
  }, [elapsed, onComplete]);

  const isBright = Math.floor(elapsed / PHASE_TICKS) % 2 === 0 && elapsed < TOTAL_TICKS;

  if (isBright) {
    return (
      <Text backgroundColor={flashColor} color={tuiColors.solidText} bold>
        {' '}{tab.key} {tab.label}{badge}{' '}
      </Text>
    );
  }
  // Dim phase — same as normal inactive style
  return (
    <Box gap={0}>
      <Text color={tuiColors.ghost}>{tab.key}</Text>
      <Text color={tuiColors.dim}> {tab.label.toLowerCase()}{badge}</Text>
    </Box>
  );
}

/* ══════════════════════════════════════════════════════════
   TYPES
   ══════════════════════════════════════════════════════════ */

export interface HeaderStats {
  running: number;
  retrying: number;
  review: number;
  todo: number;
  done: number;
  failed: number;
  cancelled: number;
  teams: number;
}

export interface HeaderTokens {
  input: number;
  output: number;
  reasoning: number;
  total: number;
  cache_read: number;
  cache_write: number;
}

export interface HeaderProps {
  projectName: string;
  activeView: ViewId;
  mode: 'watching' | 'idle' | 'observing';
  stats: HeaderStats;
  tokens: HeaderTokens;
  uptime?: string;
  width: number;
  roomy?: boolean;
  sparklineData?: number[];
  version?: string;
  latestVersion?: string;
  updateInstalled?: boolean;
  /** Total task count shown as badge on TASKS tab when some tasks are hidden */
  taskBadge?: number;
  /** Tab id to flash (e.g. 'tasks' when a task event fires on another tab) */
  flashTab?: ViewId;
  /** Color for the flash animation (green/red/blue) */
  flashColor?: string;
  /** Called after flash animation completes (3 blinks) */
  onFlashComplete?: () => void;
}

function Totals({ tokens, available }: { tokens: HeaderTokens; available: number }) {
  if (!tokens.total) return null;
  const sum = 'Σ' + formatTokens(tokens.total);
  const detail = '↑' + formatTokens(tokens.input) + '  ↓' + formatTokens(tokens.output)
    + (tokens.reasoning ? '  R' + formatTokens(tokens.reasoning) : '') + '  ·  ';
  if (available < sum.length) return null;
  return (
    <Text color={tuiColors.silver}>
      {available >= detail.length + sum.length + 7 ? detail : ''}
      <Text color={tuiColors.white} bold>{sum}</Text>
      {available >= sum.length + 7 ? ' tokens' : ''}
    </Text>
  );
}

function Counts({ stats, available, showTeams }: { stats: HeaderStats; available: number; showTeams: boolean }) {
  const c = tuiColors;
  const entries = [
    { n: showTeams ? stats.teams : 0, label: 'teams', icon: '◆', color: c.amber },
    { n: stats.running, label: 'active', icon: '▶', color: c.green },
    { n: stats.retrying, label: 'retry', icon: '↻', color: c.yellow },
    { n: stats.review, label: 'review', icon: '◈', color: c.pink },
    { n: stats.todo, label: 'todo', icon: '○', color: c.yellow },
    { n: stats.failed, label: 'failed', icon: '✕', color: c.red },
    { n: stats.done, label: 'done', icon: '✓', color: c.green },
    { n: stats.cancelled, label: 'off', icon: '─', color: c.silver },
  ].filter(x => x.n || x.label === 'active');
  const compact = entries.reduce((n, x) => n + String(x.n).length + x.label.length + 3, -2) > available;
  return (
    <Text wrap="truncate">{entries.map(({ n, label, icon, color }, i) => (
      <Text color={color} key={label}>
        {i ? compact ? ' ' : '  ' : ''}<Text bold>{n}</Text>{compact ? icon : ' ' + label}
      </Text>
    ))}</Text>
  );
}

export const Header = React.memo(function Header({
  projectName, activeView, mode, stats, tokens, uptime, width, sparklineData, version, roomy,
  latestVersion, updateInstalled, taskBadge, flashTab, flashColor, onFlashComplete,
}: HeaderProps) {
  useTuiPalette();
  const c = tuiColors;
  const update = latestVersion && latestVersion !== version
    ? updateInstalled ? 'v' + latestVersion + ' INSTALLED — RESTART TO APPLY' : 'UPDATE ' + latestVersion
    : '';
  const session = (mode === 'idle' ? '○ ' : '◉ ') + mode.toUpperCase();
  const short = width < 78;
  const badge = taskBadge && !short ? ' (' + taskBadge + ')' : '';
  const remaining = width - session.length - (uptime?.length ?? 0) - (version?.length ?? 0) - update.length - 19;
  const statsWidth = width - 43 - badge.length;
  return (
    <Box flexDirection="column" width={width} flexShrink={0}>
      <Box height={1} justifyContent="space-between" gap={1} overflow="hidden">
        <Box flexShrink={1} minWidth={0}>
          <Box flexShrink={0}><Text bold backgroundColor={c.amber} color={c.solidText}> {DIAMOND} ORCH </Text></Box>
          {!!version && !short && <Text color={c.silver}> {version} /</Text>}
          <Text bold wrap="truncate" color={c.white}> {projectName}</Text>
        </Box>
        <Box gap={2} flexShrink={0}>
          {update && <Text bold color={c.green}>{update}</Text>}
          {sparklineData?.length && width > 115 ? <Sparkline data={sparklineData} width={12} color={c.amberDim} /> : null}
          <Totals tokens={tokens} available={remaining - Math.min(20, projectName.length)} />
          {uptime && !short && <Text color={c.silver}>{uptime}</Text>}
          <Text bold color={mode === 'observing' ? c.amber : c.green}>{session}</Text>
        </Box>
      </Box>
      {roomy && <Box height={1} />}
      <Box height={1} justifyContent="space-between" overflow="hidden">
        <Box flexShrink={0} backgroundColor={c.neutralBg}>
          {TABS.map(tab => {
            const active = activeView === tab.id;
            const count = tab.id === 'tasks' ? badge : '';
            if (!active && flashTab === tab.id && flashColor && onFlashComplete) {
              return <FlashingTabLabel key={tab.id} tab={tab} flashColor={flashColor} onComplete={onFlashComplete} badge={count} />;
            }
            return (
              <Box key={tab.id} backgroundColor={active ? c.amber : c.neutralBg} paddingX={1}>
                <Text color={active ? c.solidText : c.silver} bold={active}>
                  <Text bold color={active ? c.solidText : c.white}>{tab.key}</Text>
                  {' '}{active ? tab.label : tab.label.toLowerCase()}{count}
                </Text>
              </Box>
            );
          })}
        </Box>
        {!short && <Counts stats={stats} showTeams={activeView === 'agents'} available={statsWidth} />}
      </Box>
      {short && <Counts stats={stats} showTeams={activeView === 'agents'} available={width} />}
      <Text color={c.rule}>{lightRule(width)}</Text>
    </Box>
  );
});
