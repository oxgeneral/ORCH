import React from 'react';
import { Box, Text, useStdout } from 'ink';
import { tuiColors as c, capLine, lightRule } from '../colors.js';
import { displayWidth, graphemeSegments, textDisplayWidth } from '../text-cursor.js';
import { SectionBar } from './StudioList.js';

export type MsgType = 'system' | 'lifecycle' | 'output' | 'tool' | 'result' | 'error' | 'file' | 'info';

export interface StatusMessage {
  text: string;
  color: string;
  time: string;
  ts: number;
  agentId?: string;
  taskId?: string;
  runId?: string;
  detail?: string;
  msgType?: MsgType;
  commandHelp?: { verb: string; description: string };
}

export const MSG_ICONS: Record<MsgType, string> = {
  system: '♦', lifecycle: '◆', output: '│', tool: '⚙', result: '←', error: '✕', file: '✎', info: '│',
};

export function PanelHeading({ title, hint }: { title: string; hint?: string }) {
  const { stdout } = useStdout();
  return (
    <Box height={1} flexShrink={0} gap={1} overflow="hidden">
      <Box flexShrink={0}><Text color={c.white} bold>{title}</Text></Box>
      {/* Ink borders reset the inherited background to the terminal default. */}
      <Box flexGrow={1} flexBasis={0} overflow="hidden">
        <Box flexShrink={0}><Text color={c.rule}>{lightRule(stdout.columns || 80)}</Text></Box>
      </Box>
      {hint && <Box flexShrink={0}><Text color={c.silver}>{hint}</Text></Box>}
    </Box>
  );
}

// Split on words where possible. Never cut a wide grapheme in half.
export function linesOf(text: string, width: number, limit = Infinity): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (lines.length >= limit) break;
    let line = '';
    let used = 0;
    for (const word of paragraph.match(/\S+|\s+/gu) ?? []) {
      const size = textDisplayWidth(word);
      if (used + size > width && line.trim() && size <= width) {
        lines.push(line.trimEnd());
        if (lines.length >= limit) return lines;
        line = '';
        used = 0;
        if (!word.trim()) continue;
      }
      if (size <= width) {
        line += word;
        used += size;
        continue;
      }
      for (const ch of graphemeSegments(word)) {
        const n = displayWidth(ch);
        if (line && used + n > width) {
          lines.push(line);
          if (lines.length >= limit) return lines;
          line = '';
          used = 0;
        }
        line += ch;
        used += n;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export interface FeedProps {
  messages: StatusMessage[];
  width: number;
  height: number;
  agentNameMap: Map<string, string>;
  agentColorMap: Map<string, string>;
}

function symbol(message: StatusMessage) {
  const icon = MSG_ICONS[message.msgType ?? 'info'];
  return message.text.startsWith(icon) ? '' : icon + ' ';
}

const clock = (msg: StatusMessage) => Number.isFinite(msg.ts) ? new Date(msg.ts).toISOString().slice(11, 19) : msg.time;

export function ActivityFeed({ messages, height, width, agentNameMap, agentColorMap }: FeedProps) {
  // The output of /help is already formatted as a command list.
  if (messages.at(-1)?.commandHelp) {
    const commands = messages.flatMap(m => m.commandHelp ? [m.commandHelp] : []).slice(-height);
    return <Box flexDirection="column" height={height}>
      {commands.map((m, i) => <Text key={i} wrap="truncate" color={c.silver}>
        <Text color={c.amber}>/{m.verb}</Text> {m.description}
      </Text>)}
    </Box>;
  }
  const compact = height < 9;
  const limit = compact ? 3 : Math.max(5, Math.floor(height / 4));
  const items: React.ReactNode[] = [];
  let remaining = height;
  for (let i = messages.length - 1; i >= 0 && remaining >= 2 && items.length < limit; i--) {
    const m = messages[i]!;
    const agent = m.agentId && (agentNameMap.get(m.agentId) ?? m.agentId);
    const color = m.msgType === 'error' ? c.red : agent ? agentColorMap.get(m.agentId!) ?? c.cyan : m.color;
    const space = !compact && remaining > 2 ? 1 : 0;
    const text = m.text.trim();
    const summary = !agent && text.length > width - 4 ? text.replace(' · ', '\n') : text;
    const max = Math.min(remaining - space - 1, agent ? 2 : 5);
    const lines = linesOf(symbol(m) + summary, width - 2, max + 1);
    if (lines.length > max) {
      lines.length = max;
      lines[max - 1] = capLine(lines[max - 1]! + '…', width - 2);
    }
    items.push(
      <Box key={i} flexDirection="column" marginTop={space} flexShrink={0}>
        <Box justifyContent="space-between" height={1}>
          <Text bold color={color} wrap="truncate">▌ {agent ?? 'ORCH'}</Text>
          <Box flexShrink={0}><Text color={c.silver}> {clock(m)}</Text></Box>
        </Box>
        {lines.map((line, j) => (
          <Box key={j} height={1}>
            <Text color={color}>▌ </Text>
            <Text wrap="truncate" color={m.msgType === 'error' ? c.red : c.white}>{line || ' '}</Text>
          </Box>
        ))}
      </Box>,
    );
    remaining -= lines.length + 1 + space;
  }
  return <Box flexDirection="column" height={height} overflow="hidden">
    {items.length ? items : <Text color={c.silver}>No events for current filter.</Text>}
  </Box>;
}

interface FilterRowProps {
  active: boolean;
  checked: boolean;
  label: string;
  count: number;
  color?: string;
}

export function FilterRow({ active, checked, color, label, count }: FilterRowProps) {
  const fg = active ? c.solidText : undefined;
  return (
    <Box height={1} flexShrink={0} backgroundColor={active ? c.amber : undefined}>
      <Text color={fg ?? c.amber}>{active ? ' ▸ ' : '   '}</Text>
      <Text color={fg ?? (checked ? c.green : c.dim)}>{checked ? '[✓] ' : '[ ] '}</Text>
      <Box flexGrow={1} flexBasis={0}>
        <Text bold={active} wrap="truncate" color={fg ?? (checked ? color ?? c.silver : c.dim)}>{label}</Text>
      </Box>
      {count > 0 && <Text color={fg ?? c.silver}> ·{count} </Text>}
    </Box>
  );
}

interface LogProps extends FeedProps {
  selected: number;
  filter: string;
  total: number;
  selectedAgents: Set<string>;
}

export function LogList({ messages, width, height, selected, filter, total, selectedAgents, agentNameMap, agentColorMap }: LogProps) {
  const size = Math.max(1, height - 3);
  const end = selected < 0 ? messages.length : Math.min(messages.length, Math.max(size, selected + 1));
  const agentWidth = width < 60 ? 10 : 13;
  return (
    <Box flexDirection="column" width={width} height={height} overflow="hidden">
      <Box justifyContent="space-between" height={1}>
        <Text color={c.amber}>a filter {selectedAgents.size ? '· ' + selectedAgents.size + ' agents' : '· all agents'}</Text>
        <Text color={c.amber}>f:{filter}  F cycle</Text>
      </Box>
      <Box height={1}>
        <Text wrap="truncate">{Array.from(agentNameMap, ([id, name]) =>
          <Text key={id} color={!selectedAgents.size || selectedAgents.has(id) ? agentColorMap.get(id) : c.ghost}>{name}  </Text>)}</Text>
      </Box>
      <SectionBar title="ACTIONS" count={(selected < 0 ? 'LIVE' : selected + 1) + ' · ' + messages.length + (messages.length === 1 ? ' event' : ' events')} color={c.blue} background={c.toolBg} />
      {!messages.length && <Text color={c.silver}>{total ? 'No events for current filter.' : 'Waiting for activity'}</Text>}
      {messages.slice(Math.max(0, end - size), end).map((m, i) => {
        const active = (selected < 0 ? messages.length - 1 : selected) === Math.max(0, end - size) + i;
        const fg = active ? c.solidText : undefined;
        const agent = m.agentId ? agentNameMap.get(m.agentId) ?? m.agentId : 'ORCH';
        return <Box key={i} height={1} backgroundColor={active ? c.amber : undefined}>
          <Text color={fg ?? c.silver}>{active ? '▸ ' : '  '}{clock(m)} </Text>
          <Box width={agentWidth} flexShrink={0}>
            <Text wrap="truncate" bold color={fg ?? agentColorMap.get(m.agentId ?? '') ?? c.amber}>{agent}</Text>
          </Box>
          <Box flexBasis={0} flexGrow={1}>
            <Text wrap="truncate" color={fg ?? (m.msgType === 'error' ? c.red : c.white)} bold={active}>
              {symbol(m)}{m.text.replace(/\s+/g, ' ')}
            </Text>
          </Box>
        </Box>;
      })}
    </Box>
  );
}

export function EventPanel({ message, messages, height, width, agentNameMap, agentColorMap, taskTitleMap, detail }:
  FeedProps & { message: StatusMessage; taskTitleMap: Map<string, string>; detail: boolean }) {
  const task = message.taskId && taskTitleMap.get(message.taskId);
  let body = detail ? message.detail ?? message.text : message.text;
  let json = false;
  if (detail) {
    try { body = JSON.stringify(JSON.parse(body), null, 2); json = true; } catch { /* plain-text log */ }
  }
  const lines = linesOf(body, width - (json ? 4 : 0), Math.max(1, height - 5 - Number(detail && !!message.runId)));
  const room = height - lines.length - 6;
  const related = messages.filter(m => m !== message && m.ts <= message.ts && m.taskId === message.taskId && m.agentId === message.agentId);
  return <>
    <PanelHeading title={detail ? 'LOG' : 'EVENT'} hint={detail ? 'Esc close' : 'a filter'} />
    <Text bold wrap="truncate" color={agentColorMap.get(message.agentId ?? '') ?? c.amber}>{agentNameMap.get(message.agentId ?? '') ?? message.agentId ?? 'ORCH'}</Text>
    <Text color={c.silver}>{message.msgType ?? 'info'}  {clock(message)} UTC</Text>
    {detail && message.runId && <Text color={c.silver} wrap="truncate">run  {message.runId}</Text>}
    {task && <Text color={c.amber} wrap="truncate">{capLine(task, width)}</Text>}
    <Box height={1} />
    {lines.map((line, i) => <Text key={i} wrap="truncate" color={message.msgType === 'error' ? c.red : c.white}>
      {json && <Text color={c.silver}>{String(i + 1).padStart(3)} </Text>}{line || ' '}
    </Text>)}
    {!detail && related.length > 0 && room >= 3 && <>
      <Box height={1} />
      <PanelHeading title={message.taskId ? 'SAME TASK' : 'RECENT'} />
      <ActivityFeed messages={related.slice(-3)} height={room - 1} width={width} agentNameMap={agentNameMap} agentColorMap={agentColorMap} />
    </>}
  </>;
}
