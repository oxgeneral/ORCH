import React from 'react';
import { Box, Text } from 'ink';
import type { Task, TaskStatus } from '../../domain/task.js';
import { tuiColors as c } from '../colors.js';
import { useTuiPalette } from '../paletteContext.js';

const TASK_SECTIONS = [
  { title: 'IN PROGRESS', color: 'green', background: 'successBg' },
  { title: 'NEEDS ATTENTION', color: 'pink', background: 'errorBg' },
  { title: 'QUEUED', color: 'yellow', background: 'warnBg' },
  { title: 'COMPLETED', color: 'silver', background: 'neutralBg' },
  { title: 'CANCELLED', color: 'silver', background: 'neutralBg' },
] as const;

const sectionIndex: Record<TaskStatus, number> = {
  in_progress: 0, retrying: 1, review: 1, failed: 1, todo: 2, done: 3, cancelled: 4,
};

/** Keep every populated status group within reach on the first screen. */
export function taskOverview(sorted: Task[], expanded: boolean) {
  const pools = TASK_SECTIONS.map((): Task[] => []);
  for (const task of sorted) pools[sectionIndex[task.status]]!.push(task);
  const busy = pools[0]!.length > 0;
  const targets = busy ? [3, 2, 2, 3, 2] : [0, 3, 2, 2, 3];
  const limit = targets.reduce((n, count) => n + count, 0);
  const sizes = pools.map((pool, i) => Math.min(pool.length, targets[i]!));
  let spare = limit - sizes.reduce((n, size) => n + size, 0);
  for (const i of [0, 2, 3, 4, 1]) {
    const more = Math.min(spare, pools[i]!.length - sizes[i]!);
    sizes[i]! += more;
    spare -= more;
  }
  const visible = expanded ? sorted : pools.flatMap((pool, i) => pool.slice(0, sizes[i]));
  const sections = TASK_SECTIONS.map((section, i) => ({
    ...section, count: pools[i]!.length,
  }));
  return { visible, canExpand: sorted.length > limit, sectionFor: (task: Task) => sections[sectionIndex[task.status]]! };
}

interface Section {
  title: string;
  color: string;
  background: string;
  count: string | number;
}

export function SectionBar({ title, color, background, count }: Section) {
  return (
    <Box height={1} flexShrink={0} backgroundColor={background} justifyContent="space-between">
      <Box flexShrink={1} minWidth={0}>
        <Text wrap="truncate" backgroundColor={color} color={c.solidText} bold> {title} </Text>
      </Box>
      <Box flexShrink={0}><Text color={color} bold> {count} </Text></Box>
    </Box>
  );
}

interface RowProps {
  selected?: boolean;
  icon: React.ReactNode;
  color: string;
  title: React.ReactNode;
  titleColor?: string;
  secondary: string;
  end: string;
  endColor?: string;
  width: number;
  extra?: React.ReactNode;
}

/** One terminal row, including the gutter and all blank cells in the selection. */
export function StudioRow({ selected, icon, color, title, titleColor, secondary, end, endColor, width, extra }: RowProps) {
  useTuiPalette();
  const fg = selected ? c.solidText : undefined;
  const secondaryWidth = width < 40 ? 8 : width < 60 ? 11 : 13;
  return (
    <Box height={1} flexShrink={0} width={width} backgroundColor={selected ? c.amber : undefined}>
      <Text color={fg ?? c.amber} bold>{selected ? '▸ ' : '  '}</Text>
      <Text color={fg ?? color}>{icon} </Text>
      <Box flexGrow={1} flexBasis={0} paddingRight={1}>
        <Text wrap="truncate" bold={selected} color={fg ?? titleColor ?? c.white}>{title}</Text>
      </Box>
      {extra}
      <Box width={secondaryWidth} paddingRight={1}>
        <Text wrap="truncate" bold={selected} color={fg ?? c.silver}>{secondary}</Text>
      </Box>
      <Box width={Math.max(6, end.length)} justifyContent="flex-end">
        <Text bold={selected} color={fg ?? endColor ?? c.silver}>{end}</Text>
      </Box>
    </Box>
  );
}

interface ListProps<T> {
  items: T[];
  selected: number;
  height: number;
  width: number;
  group: (item: T) => string;
  heading: (id: string, item: T, total: number, shown: number) => React.ReactNode;
  row: (item: T, selected: boolean) => React.ReactNode;
  add?: string;
  hidden?: number;
  expanded?: boolean;
}

/**
 * Page by physical terminal lines. Section headings never become keyboard
 * targets, and a group spanning two pages gets its heading on both.
 */
export function StudioList<T extends { id: string }>({
  items, selected, height, width, group, heading, row, add, hidden = 0, expanded,
}: ListProps<T>) {
  const hasActions = !!(add || hidden || expanded);
  const groups = new Map<string, number>();
  const keys = items.map(item => {
    const id = group(item);
    groups.set(id, (groups.get(id) ?? 0) + 1);
    return id;
  });
  const footer = hasActions || items.length + groups.size > height;
  const budget = Math.max(1, height - Number(footer));
  const space = items.length + groups.size * 2 - 1 <= budget;
  let start = 0;
  let end = 0;
  let used = 0;
  const focus = Math.min(selected, items.length - 1);
  while (end < items.length) {
    const newGroup = end === start || keys[end] !== keys[end - 1];
    const cost = 1 + Number(budget > 1 && newGroup) + Number(space && end !== start && newGroup);
    if (used + cost > budget) {
      if (end > focus) break;
      start = end;
      used = 0;
      continue;
    }
    used += cost;
    end++;
  }
  const content: React.ReactNode[] = [];
  for (let i = start; i < end; i++) {
    const item = items[i]!;
    const id = keys[i]!;
    if (budget > 1 && (i === start || keys[i - 1] !== id)) {
      let next = i + 1;
      while (next < end && keys[next] === id) next++;
      content.push(<Box key={'head:' + item.id} marginTop={space && i > start ? 1 : 0}>
        <Box flexDirection="column" width="100%">{heading(id, item, groups.get(id)!, next - i)}</Box>
      </Box>);
    }
    content.push(<React.Fragment key={item.id}>{row(item, selected === i)}</React.Fragment>);
  }
  const moreSelected = hidden > 0 && selected === items.length;
  const addSelected = selected === items.length + Number(hidden > 0);
  const page = start > 0 || end < items.length;
  return (
    <Box flexDirection="column" width={width} height={height} overflow="hidden">
      {content}
      <Box flexGrow={1} />
      {footer && <Box height={1} justifyContent="space-between">
        <Text color={c.amber} wrap="truncate">
          {hidden ? <Text color={moreSelected ? c.solidText : c.amber} backgroundColor={moreSelected ? c.amber : undefined}>
            {moreSelected ? '▸ ' : ''}S show all ({hidden} more)
          </Text> : expanded ? 'S collapse' : ''}
          {page && (!hidden || width > 60) ? '  ' + (start + 1) + '–' + end + ' / ' + items.length : ''}
        </Text>
        {add && <Box flexShrink={0}><Text color={addSelected ? c.solidText : c.amber} backgroundColor={addSelected ? c.amber : undefined}>
          {addSelected ? '▸ ' : ''}+ add {add}...
        </Text></Box>}
      </Box>}
    </Box>
  );
}

export function sectionCount(shown: number, total: number) {
  return shown === total ? total : shown + ' / ' + total;
}
