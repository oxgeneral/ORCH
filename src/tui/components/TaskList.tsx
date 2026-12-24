import React from 'react';
import { Box, Text } from 'ink';
import type { Task, TaskStatus } from '../../domain/task.js';
import type { Goal } from '../../domain/goal.js';
import { tuiColors as c, capLine } from '../colors.js';
import { Spinner } from './Spinner.js';
import { formatDurationSince } from '../../cli/output.js';
import { useTuiPalette } from '../paletteContext.js';
import { SectionBar, StudioRow } from './StudioList.js';

export const STATUS_ORDER: Record<TaskStatus, number> = {
  in_progress: 0, retrying: 1, review: 2, failed: 3, todo: 4, done: 5, cancelled: 6,
};
export const taskIcon = {
  in_progress: '⠹', retrying: '↻', review: '◈', failed: '✕', todo: '○', done: '✓', cancelled: '─',
};

export interface TaskListProps {
  tasks: Task[];
  selectedIndex?: number;
}

export function TaskList({ tasks, selectedIndex }: TaskListProps) {
  const sorted = [...tasks].sort(
    (a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9),
  );

  if (sorted.length === 0) {
    return (
      <Box paddingX={2} paddingY={1}>
        <Text dimColor>No tasks. Run: orch task add &quot;...&quot;</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column" paddingX={1} paddingTop={1}>
      {sorted.map((task, i) => (
        <TaskRow key={task.id} task={task} selected={i === selectedIndex} />
      ))}
    </Box>
  );
}

export interface TaskRowProps {
  task: Task;
  startedAt?: string;
  selected?: boolean;
  width?: number;
  /** Map agent ID → agent name for display */
  agentNameMap?: Map<string, string>;
  /** Map goal ID → Goal for badge display */
  goalMap?: Map<string, Goal>;
}

export const TaskRow = React.memo(function TaskRow({
  task, selected, width = 90, agentNameMap, goalMap, startedAt,
}: TaskRowProps) {
  useTuiPalette();
  const status = task.status;
  const running = status === 'in_progress';
  const dim = status === 'done' || status === 'cancelled';
  const goal = task.goalId && goalMap?.get(task.goalId);
  const assignee = task.assignee ? agentNameMap?.get(task.assignee) ?? task.assignee : '—';
  const color = { in_progress: c.green, retrying: c.yellow, failed: c.red, todo: c.yellow,
    review: c.pink, done: c.silver, cancelled: c.silver }[status];
  const end = running ? formatDurationSince(startedAt ?? task.updated_at)
    : dim ? taskIcon[status] : 'P' + task.priority;
  const priority = dim || status === 'failed' ? '' : task.priority === 1 ? '!!! ' : task.priority === 2 ? '!! ' : '';
  return (
    <StudioRow width={width} selected={selected}
      icon={running ? <Spinner color={selected ? c.solidText : color} /> : taskIcon[status]}
      color={color} titleColor={status === 'failed' ? c.red : dim ? c.silver : c.white}
      title={<>
        {priority && <Text color={selected ? c.solidText : task.priority === 1 ? c.red : c.yellow}>{priority}</Text>}
        {task.title}
      </>}
      extra={<>
        {!!task.attachments?.length && <Text color={selected ? c.solidText : c.silver}>📎{task.attachments.length} </Text>}
        {goal && <Text color={selected ? c.solidText : c.amber}>⊕{width >= 96 ? ' ' + capLine(goal.title, 13) : ''} </Text>}
      </>}
      secondary={assignee} end={end}
      endColor={running ? c.green : !dim && task.priority === 1 ? c.red : c.silver} />
  );
});

TaskList.Row = TaskRow;

interface GoalSectionProps {
  goalTitle: string;
  taskCount: number;
  doneCount: number;
  width: number;
}

export function GoalSectionRow({ goalTitle, taskCount, doneCount, width }: GoalSectionProps) {
  const pct = taskCount > 0 ? Math.round((doneCount / taskCount) * 100) : 0;
  return <SectionBar title={'⊕ ' + goalTitle.toUpperCase()} color={c.amber} background={c.accentBg}
    count={taskCount + (taskCount === 1 ? ' task' : ' tasks') + ' · ' + pct + '% done'} />;
}

export function UngroupedSectionRow({ taskCount }: { taskCount: number; width: number }) {
  return <SectionBar title="⊕ UNGROUPED" color={c.silver} background={c.neutralBg}
    count={taskCount + (taskCount === 1 ? ' task' : ' tasks')} />;
}
