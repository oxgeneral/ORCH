import React from 'react';
import { Box, Text } from 'ink';
import { GOAL_STATUS_ORDER, type Goal } from '../../domain/goal.js';
import type { Task } from '../../domain/task.js';
import { tuiColors as c } from '../colors.js';
import { useTuiPalette } from '../paletteContext.js';
import { StudioRow } from './StudioList.js';

export { GOAL_STATUS_ORDER };

export interface GoalRowProps {
  goal: Goal;
  selected?: boolean;
  width?: number;
  agentNameMap?: Map<string, string>;
  /** Linked tasks for progress bar */
  tasksByGoal?: Task[];
}

export const GoalRow = React.memo(function GoalRow({
  goal, selected, width = 90, agentNameMap, tasksByGoal,
}: GoalRowProps) {
  useTuiPalette();
  const total = tasksByGoal?.length ?? 0;
  const done = tasksByGoal?.filter(t => t.status === 'done').length ?? 0;
  const filled = total ? Math.round(done / total * 6) : 0;
  const fg = selected ? c.solidText : c.green;
  return (
    <StudioRow width={width} selected={selected}
      icon={{ active: '◉', paused: '‖', achieved: '✓', abandoned: '✕' }[goal.status]}
      color={{ active: c.green, paused: c.yellow, achieved: c.green, abandoned: c.silver }[goal.status]}
      title={goal.title}
      extra={total > 0 && width >= 90 && <Text color={fg}>{'█'.repeat(filled)}{'░'.repeat(6 - filled)} </Text>}
      secondary={goal.assignee ? agentNameMap?.get(goal.assignee) ?? goal.assignee : '—'}
      end={total ? done + '/' + total : '—'} endColor={total && total === done ? c.green : c.silver} />
  );
});

export interface GoalListProps {
  goals: Goal[];
  selectedIndex?: number;
}

export function GoalList({ goals, selectedIndex }: GoalListProps) {
  const sorted = [...goals].sort(
    (a, b) => (GOAL_STATUS_ORDER[a.status] ?? 9) - (GOAL_STATUS_ORDER[b.status] ?? 9),
  );

  if (sorted.length === 0) {
    return (
      <Box paddingX={2} paddingY={1}>
        <Text dimColor>No goals. Press N to create one or run: orch goal add &quot;...&quot;</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column" paddingX={1} paddingTop={1}>
      {sorted.map((goal, i) => (
        <GoalRow key={goal.id} goal={goal} selected={i === selectedIndex} />
      ))}
    </Box>
  );
}
