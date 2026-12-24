import React, { useEffect, useMemo } from 'react';
import { Box, Text } from 'ink';
import type { Task } from '../../domain/task.js';
import type { Goal } from '../../domain/goal.js';
import type { Agent } from '../../domain/agent.js';
import type { RunningEntry } from '../../domain/state.js';
import { ERROR_HINTS, type AdapterErrorKind } from '../../domain/errors.js';
import { formatDuration, formatDurationSince } from '../../cli/output.js';
import { getTaskStatusColor, getGoalStatusColor, tuiColors as c, capText } from '../colors.js';
import { useTuiPalette } from '../paletteContext.js';
import { taskIcon } from './TaskList.js';
import { ActivityFeed, linesOf, PanelHeading, type FeedProps, type StatusMessage } from './Activity.js';

interface Dimensions {
  width: number;
  height: number;
}

function Field({ name, value, color = c.white }: { name: string; value: React.ReactNode; color?: string }) {
  return <Box height={1} flexShrink={0}>
    <Box width={11} flexShrink={0}><Text color={c.silver}>{name}</Text></Box>
    <Text color={color} wrap="truncate">{value}</Text>
  </Box>;
}

interface TaskDetailProps extends Dimensions {
  task: Task;
  taskLogs: StatusMessage[];
  agentNameMap: Map<string, string>;
  agentColorMap: Map<string, string>;
  taskTitleMap: Map<string, string>;
  running?: RunningEntry;
  goal?: Goal;
}

export function DetailPanel({ task, height, width, taskLogs, agentNameMap, agentColorMap, taskTitleMap, running, goal }: TaskDetailProps) {
  const title = linesOf(taskIcon[task.status] + ' ' + task.title, width, 3);
  const proof = task.proof;
  const runId = running?.run_id ?? taskLogs.reduce<string | undefined>((id, event) => event.runId ?? id, undefined);
  const meta = [
    <Field key="status" name="status" value={task.status} color={getTaskStatusColor(task.status)} />,
    <Field key="assignee" name="assignee" value={task.assignee ? agentNameMap.get(task.assignee) ?? task.assignee : '—'} />,
    <Field key="priority" name="priority" value={'P' + task.priority} color={task.priority === 1 ? c.red : c.white} />,
    <Field key="attempts" name="attempts" value={task.attempts + '/' + task.max_attempts} />,
    goal && <Field key="goal" name="goal" value={goal.title} color={c.amber} />,
    task.labels.length > 0 && <Field key="labels" name="labels" value={task.labels.join(', ')} color={c.purple} />,
    task.depends_on.length > 0 && <Field key="depends" name="depends" value={task.depends_on.map(id => taskTitleMap.get(id) ?? id).join(', ')} />,
    running && <Field key="running" name="running" value={formatDurationSince(running.started_at)} color={c.green} />,
    runId && <Field key="run" name="run" value={runId} />,
    !running && <Field key="updated" name="updated" value={task.updated_at.slice(0, 10)} />,
    !!proof?.files_changed?.length && <Field key="files" name="files" value={proof.files_changed.length + ' changed'} />,
    proof?.branch && <Field key="branch" name="branch" value={proof.branch} />,
    ...((task.attachments ?? []).map((file, i) => <Field key={'file' + i} name={i ? '' : 'attachments'} color={c.cyan} value={file} />)),
  ].filter(Boolean);
  const remaining = height - title.length - meta.length - 3;
  const bodyRoom = Math.max(1, remaining - (taskLogs.length ? 4 : 0));
  const summary = proof?.agent_summary;
  const description = linesOf(capText(task.description) || (summary ? '' : 'No description.'), width,
    summary ? Math.max(1, Math.floor(bodyRoom / 2)) : bodyRoom);
  const result = summary ? linesOf(capText(summary)!, width, Math.max(1, bodyRoom - description.length - 1)) : [];
  const activityH = remaining - description.length - result.length - Number(!!summary) - 1;
  return (
    <Box flexDirection="column" height={height} overflow="hidden">
      <Box flexDirection="column" flexShrink={0}>
        {title.map((line, i) => <Text key={i} bold color={c.white}>{line}</Text>)}
        <Text color={c.silver}>{task.id}</Text>
        {meta}
        <Box height={1} flexShrink={0} />
        {description.map((line, i) => <Text key={i} color={c.silver} wrap="truncate">{line || ' '}</Text>)}
        {summary && <PanelHeading title="RESULT" />}
        {result.map((line, i) => <Text key={i} color={c.white} wrap="truncate">{line || ' '}</Text>)}
        {taskLogs.length > 0 && activityH >= 2 && <>
          <PanelHeading title="ACTIVITY" />
          <ActivityFeed messages={taskLogs} height={activityH} width={width} agentNameMap={agentNameMap} agentColorMap={agentColorMap} />
        </>}
      </Box>
    </Box>
  );
}

interface AgentDetailProps extends Omit<FeedProps, 'messages'> {
  events: StatusMessage[];
  agent: Agent;
  running?: RunningEntry;
  taskTitle?: string;
  teamName?: string;
}

export function AgentDetailPanel({ agent, running, taskTitle, teamName, height, width, events, ...maps }: AgentDetailProps) {
  const { config, stats, last_error: error } = agent;
  const kind = error?.kind as AdapterErrorKind;
  const hint = error && ERROR_HINTS[kind];
  const role = linesOf(capText(agent.role) || 'No role description.', width, height);
  const eventRoom = height - 12 - role.length - Number(!!agent.autonomous) - Number(!!running)
    - (taskTitle ? 1 + linesOf(taskTitle, width).length : 0);
  const statusColor = { running: c.green, idle: c.silver, error: c.red, disabled: c.dim }[agent.status];
  return <Box flexDirection="column" height={height} overflow="hidden">
    <Box flexDirection="column" flexShrink={0}>
      <Text bold color={c.white} wrap="truncate">{agent.name}</Text>
      <Text color={c.silver}>{agent.id}</Text>
      <Field name="team" value={teamName ?? '—'} />
      <Field name="status" value={agent.status} color={statusColor} />
      <Field name="adapter" value={agent.adapter} color={c.cyan} />
      {agent.adapter === 'shell' ? <Field name="command" value={config.command ?? '—'} />
        : <Field name="model" value={config.model ?? 'Default'} />}
      {error && <>
        <Text color={c.red} bold>⚠ Error {error.timestamp && '· ' + formatDurationSince(error.timestamp) + ' ago'}</Text>
        {hint && <Text color={c.white}>{hint.message}</Text>}
        {hint && <Text color={c.cyan}>{hint.fix.replace(/: (orch )/, ':\n$1')}</Text>}
        {hint?.doctorHint && <Text color={c.yellow}>Diagnostics: orch doctor</Text>}
        {(!hint || kind === 'unknown') && <Text color={c.silver}>{error.message.slice(0, 120)}</Text>}
      </>}
      {agent.autonomous && <Field name="auto" value="⟳ ON" color={c.cyan} />}
      {!!config.skills?.length && <Text color={c.cyan}><Text color={c.silver}>skills  </Text>{config.skills.join(', ')}</Text>}
      <Field name="runs" value={stats.total_runs} />
      <Field name="completed" value={stats.tasks_completed} color={c.green} />
      <Field name="failed" value={stats.tasks_failed} color={stats.tasks_failed ? c.red : c.white} />
      <Field name="runtime" value={formatDuration(stats.total_runtime_ms)} />
      {running && <Field name="running" value={formatDurationSince(running.started_at)} color={c.green} />}
      {taskTitle && <><PanelHeading title="CURRENT TASK" /><Text color={c.green}>{taskTitle}</Text></>}
      <Box height={1} />
      <Text color={c.silver}>{role.join('\n')}</Text>
      {!!events.length && eventRoom >= 2 && !error && !config.skills?.length && <>
        <PanelHeading title="ACTIVITY" />
        <ActivityFeed messages={events} height={eventRoom} width={width} {...maps} />
      </>}
    </Box>
  </Box>;
}

interface GoalDetailProps extends Dimensions {
  goal: Goal;
  agentNameMap: Map<string, string>;
  tasks: Task[];
  progressReport?: string;
  scrollOffset: number;
  onClampScroll: (v: number) => void;
}

export function GoalDetailPanel({ goal, height, width, agentNameMap, tasks, progressReport, scrollOffset, onClampScroll }: GoalDetailProps) {
  const palette = useTuiPalette();
  const lines = useMemo(() => {
    const rows: React.ReactNode[] = [];
    function append(text: string, color = c.silver) {
      for (const line of linesOf(text, width)) rows.push(<Text wrap="truncate" color={color}>{line || ' '}</Text>);
    }
    append(goal.title, c.white);
    append(goal.id);
    rows.push(
      <Field name="status" value={goal.status} color={getGoalStatusColor(goal.status)} />,
      <Field name="assignee" value={goal.assignee ? agentNameMap.get(goal.assignee) ?? goal.assignee : '—'} />,
      <Field name="created" value={goal.created_at.slice(0, 10)} />,
    );
    if (goal.updated_at && goal.updated_at !== goal.created_at) rows.push(<Field name="Updated" value={goal.updated_at.slice(0, 10)} />);
    if (tasks.length) {
      const counts = new Map<string, number>();
      for (const t of tasks) counts.set(t.status, (counts.get(t.status) ?? 0) + 1);
      const done = counts.get('done') ?? 0;
      const filled = Math.round(done / tasks.length * 10);
      rows.push(<Field name="progress" value={'█'.repeat(filled) + '░'.repeat(10 - filled) + ' ' + done + '/' + tasks.length} color={c.green} />);
      append([...counts].map(([status, count]) => count + ' ' + status).join(' · '));
    }
    append(capText(goal.description) || 'No description.');
    if (progressReport) {
      rows.push(<PanelHeading title="PROGRESS" />);
      append(capText(progressReport)!);
    }
    if (tasks.length) {
      rows.push(<PanelHeading title={'LINKED TASKS (' + tasks.length + ')'} />);
      for (const t of tasks) rows.push(<Text wrap="truncate" color={c.silver}>
        <Text color={getTaskStatusColor(t.status)}>{taskIcon[t.status]} </Text>{t.title}
      </Text>);
    }
    return rows;
  }, [goal, tasks, progressReport, width, agentNameMap, palette]);

  const offset = Math.min(scrollOffset, Math.max(0, lines.length - height));
  useEffect(() => {
    if (offset !== scrollOffset) onClampScroll(offset);
  }, [offset, scrollOffset, onClampScroll]);
  const more = lines.length - offset > height;
  const count = more ? height - 1 : height;
  return <Box flexDirection="column" height={height} overflow="hidden">
    {lines.slice(offset, offset + count).map((line, i) => <Box height={1} key={i}>{line}</Box>)}
    {more && <Text color={c.amber}>↓ {lines.length - offset - count} more — ↑↓ to scroll</Text>}
  </Box>;
}
