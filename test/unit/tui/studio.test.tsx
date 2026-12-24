import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from 'ink-testing-library';
import { DEFAULT_STATE } from '../../../src/domain/state.js';
import type { TaskStatus } from '../../../src/domain/task.js';
import { App } from '../../../src/tui/App.js';
import { textDisplayWidth } from '../../../src/tui/text-cursor.js';
import { taskOverview } from '../../../src/tui/components/StudioList.js';
import { _resetAnimTick } from '../../../src/tui/components/useAnimTick.js';
import { makeTask } from '../application/helpers.js';

afterEach(() => {
  cleanup();
  _resetAnimTick();
});

const state = { ...DEFAULT_STATE, onboardingCompleted: true };
function tasks(status: TaskStatus, count: number) {
  return Array.from({ length: count }, (_, i) =>
    makeTask({ id: status + i, status, title: status + ' item ' + i }));
}

describe('Studio dashboard', () => {
  it('reserves room for every status and expands to the entire queue', () => {
    const all = [
      ...tasks('in_progress', 3), ...tasks('failed', 10), ...tasks('todo', 2),
      ...tasks('done', 908), ...tasks('cancelled', 41),
    ];
    const overview = taskOverview(all, false);
    expect(overview.visible.map(t => t.id)).toEqual([
      'in_progress0', 'in_progress1', 'in_progress2', 'failed0', 'failed1',
      'todo0', 'todo1', 'done0', 'done1', 'done2', 'cancelled0', 'cancelled1',
    ]);
    expect(overview.sectionFor(overview.visible[7]!).count).toBe(908);
    expect(taskOverview(all, true).visible).toEqual(all);
  });

  it('dispatches the selected row even when earlier tasks are collapsed', async () => {
    const queue = [...tasks('failed', 18), ...tasks('todo', 2), ...tasks('done', 8), ...tasks('cancelled', 4)];
    const onRunTask = vi.fn(async () => {});
    const onCancelTask = vi.fn(async () => {});
    const { stdin, lastFrame } = render(<App projectName="studio" tasks={queue} state={state}
      onRunTask={onRunTask} onCancelTask={onCancelTask} />);
    for (let i = 0; i < 3; i++) stdin.write('j');
    await vi.waitFor(() => expect(lastFrame()).toContain('▸ ○ todo item 0'));
    stdin.write('R');
    await vi.waitFor(() => expect(onRunTask).toHaveBeenCalledWith('todo0'));
    stdin.write('C');
    await vi.waitFor(() => expect(onCancelTask).toHaveBeenCalledWith('todo0'));
  });

  it('never sends task actions to hidden tasks through the show-all or add rows', async () => {
    const action = vi.fn(async () => {});
    const { lastFrame, stdin } = render(<App projectName="studio" state={state} tasks={tasks('todo', 12)}
      onRunTask={action} onCancelTask={action} onDeleteTask={action} onCreateTask={async () => makeTask()} />);
    for (let i = 0; i < 10; i++) stdin.write('j');
    for (const row of ['S show all', '+ add task']) {
      await vi.waitFor(() => expect(lastFrame()).toContain('▸ ' + row));
      for (const key of ['R', 'C', 'D', 'j']) stdin.write(key);
    }
    stdin.write('S');
    await vi.waitFor(() => expect(lastFrame()).toContain('S collapse'));
    expect(action).not.toHaveBeenCalled();
    expect(lastFrame()).not.toContain('Z undo');
    expect(lastFrame()).toContain('todo item 11');
  });

  it('keeps command feedback visible when the saved preset only shows text', async () => {
    const { lastFrame, stdin } = render(<App projectName="studio" state={state} tasks={tasks('todo', 2)}
      initialActivityFilter="text" messageBatchMs={0} />);
    stdin.write('/');
    await vi.waitFor(() => expect(lastFrame()).toContain('COMMANDS'));
    for (const key of 'status') stdin.write(key);
    await vi.waitFor(() => expect(lastFrame()).toContain('/status█'));
    stdin.write('\r');
    await vi.waitFor(() => expect(lastFrame()).toContain('0 running'));
    expect(lastFrame()).toContain('F:TEXT');
  });

  it('opens the latest filtered event and keeps its run and task together', async () => {
    const { lastFrame, stdin } = render(<App projectName="studio" state={state} tasks={tasks('todo', 2)}
      onLoadHistory={async add => add([
        { taskId: 'todo0', runId: 'run_a', agentId: 'a', type: 'agent_output', data: 'first', timestamp: '2026-01-03T11:00:00Z' },
        { taskId: 'todo1', runId: 'run_b', agentId: 'b', type: 'command_run', data: 'last', timestamp: '2026-01-03T11:01:00Z' },
      ])} />);
    await vi.waitFor(() => expect(lastFrame()).toContain('first'));
    stdin.write('L');
    await vi.waitFor(() => expect(lastFrame()).toContain('LIVE · 2 events'));
    stdin.write('F');
    await vi.waitFor(() => expect(lastFrame()).toContain('LIVE · 1 event'));
    stdin.write('\r');
    await vi.waitFor(() => expect(lastFrame()).toContain('run_a'));
    expect(lastFrame()).toContain('todo item 0');
    expect(lastFrame()).not.toContain('run_b');
    expect(lastFrame()).not.toContain('todo item 1');
  });

  it('resizes both ways from the default split without an invisible offset', async () => {
    const { lastFrame, stdin } = render(<App projectName="studio" state={state} tasks={tasks('todo', 1)} />);
    const split = () => lastFrame()!.split('\n').find(line => line.includes('ACTIVITY'))!.indexOf('│');
    const before = split();
    stdin.write('-');
    await vi.waitFor(() => expect(split()).toBe(before + 3));
    stdin.write('+');
    await vi.waitFor(() => expect(split()).toBe(before));
    stdin.write('+');
    await vi.waitFor(() => expect(split()).toBe(before - 3));
  });

  it('reflows an open detail across the split breakpoint and restores the list on Esc', async () => {
    const { stdout, lastFrame, stdin } = render(<App projectName="studio" state={state}
      tasks={[makeTask({ title: 'Проверка 画面 🚀'.repeat(12) })]} />);
    stdin.write('\r');
    await vi.waitFor(() => expect(lastFrame()).toContain('DETAIL'));
    for (const [columns, rows] of [[138, 31], [80, 24], [68, 24], [112, 28]] as const) {
      Object.defineProperties(stdout, {
        columns: { value: columns, configurable: true },
        rows: { value: rows, configurable: true },
      });
      stdout.emit('resize');
      await vi.waitFor(() => {
        const output = lastFrame()!;
        const lines = output.split('\n');
        expect(lines.length).toBe(rows);
        expect(Math.max(...lines.map(textDisplayWidth))).toBeLessThanOrEqual(columns);
        expect(output).toContain('DETAIL');
        expect(output.includes('QUEUED')).toBe(columns >= 80);
        expect(output).toContain('Q quit');
      });
    }
    stdin.write('M');
    await vi.waitFor(() => expect(lastFrame()).toContain('+/- exit max'));
    stdin.write('\x1b');
    await vi.waitFor(() => expect(lastFrame()).toContain('QUEUED'));
    expect(lastFrame()).toContain('ACTIVITY');
  });
});
