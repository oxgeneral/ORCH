import React from 'react';
import { Text } from 'ink';
import type { Agent, AgentStatus } from '../../domain/agent.js';
import type { RunningEntry } from '../../domain/state.js';
import { tuiColors as c, STAR, LOOP, capLine } from '../colors.js';
import { Spinner } from './Spinner.js';
import { formatDurationSince } from '../../cli/output.js';
import { ERROR_HINTS, type AdapterErrorKind } from '../../domain/errors.js';
import { useTuiPalette } from '../paletteContext.js';
import { StudioRow } from './StudioList.js';

/** Sort order: running → idle → error → disabled */
export const AGENT_STATUS_ORDER: Record<AgentStatus, number> = {
  running: 0,
  idle: 1,
  error: 2,
  disabled: 3,
};

export interface AgentRowProps {
  agent: Agent;
  selected?: boolean;
  width?: number;
  /** RunningEntry for this agent if currently running a task */
  runningEntry?: RunningEntry;
  /** Title of the current task (resolved from task ID) */
  currentTaskTitle?: string;
  /** Team name this agent belongs to (resolved externally) */
  teamName?: string;
  /** Whether this agent is a team lead */
  isLead?: boolean;
}

export const AgentRow = React.memo(function AgentRow({
  agent, selected, width = 90, runningEntry, currentTaskTitle, isLead,
}: AgentRowProps) {
  useTuiPalette();
  const running = agent.status === 'running' || !!runningEntry;
  const error = agent.status === 'error' && agent.last_error;
  const hint = error && (ERROR_HINTS[error.kind as AdapterErrorKind]?.message ?? error.message);
  const { tasks_completed, total_runs } = agent.stats;
  const color = running ? c.green : error ? c.red : c.silver;
  const icon = running ? <Spinner color={selected ? c.solidText : color} />
    : agent.status === 'error' ? '✕' : agent.status === 'disabled' ? '─' : '○';
  return (
    <StudioRow width={width} selected={selected} icon={icon} color={color}
      title={<>
        {isLead && <Text color={selected ? c.solidText : c.yellow}>{STAR} </Text>}
        {agent.autonomous && <Text color={selected ? c.solidText : c.cyan}>{LOOP} </Text>}
        {agent.name}
        {running && currentTaskTitle && <Text color={selected ? c.solidText : c.silver}> · {currentTaskTitle}</Text>}
        {hint && <Text color={selected ? c.solidText : c.red}> · {capLine(hint, 30)}</Text>}
      </>}
      secondary={agent.adapter} endColor={running ? c.green : c.silver}
      end={runningEntry ? formatDurationSince(runningEntry.started_at) : tasks_completed + '/' + total_runs} />
  );
});
