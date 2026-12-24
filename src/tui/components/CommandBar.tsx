/**
 * TUI CommandBar — persistent input line at the bottom of the screen.
 *
 * Navigate mode: hotkey hints (↑↓ nav, Tab tabs, / cmd, Q quit)
 * Command mode: / prompt with typed text, ghost completion, cursor + suggestion hints
 */

import React from 'react';
import { Box, Text } from 'ink';
import { tuiColors } from '../colors.js';
import { useTuiPalette } from '../paletteContext.js';
import type { ViewId } from './TabBar.js';

export interface CommandBarProps {
  mode: 'navigate' | 'command';
  value: string;
  completion: string | null;
  activeView: ViewId;
  canRun: boolean;
  canNew: boolean;
  canApprove?: boolean;
  canReject?: boolean;
  canCancel?: boolean;
  canDelete?: boolean;
  canUndo?: boolean;
  canEdit?: boolean;
  canForceStop?: boolean;
  canToggleAuto?: boolean;
  autoActive?: boolean;
  canPause?: boolean;
  isPaused?: boolean;
  hasDetail: boolean;
  editorInPanel?: boolean;
  maximized?: boolean;
  position?: number;
  grouped?: boolean;
  inPanel?: boolean;
  itemCount: number;
  itemLabel: string;
  width: number;
  hasSuggestions?: boolean;
  onboardingCompleted?: boolean;
}

export const CommandBar = React.memo(function CommandBar({
  mode, value, completion, activeView, canRun, canNew, canApprove, canReject, canCancel, canDelete, canUndo, canEdit, canForceStop, canToggleAuto, autoActive, canPause, isPaused, hasDetail,
  itemCount, itemLabel, width, hasSuggestions, onboardingCompleted, position, grouped, inPanel, editorInPanel, maximized,
}: CommandBarProps) {
  useTuiPalette();
  const c = tuiColors;
  const count = itemCount > 0 ? (position != null && position >= 0 && position < itemCount ? (position + 1) + '/' : '') + itemCount + ' ' + itemLabel : '';
  const hints: Array<[string, string, string]> = [];
  let available = width - 4 - count.length;
  function hint(key: string, label: string, color = c.white) {
    const cost = key.length + label.length + 3;
    if (available < cost) return;
    hints.push([key, label, color]);
    available -= cost;
  }
  if (mode === 'command') {
    hint('Esc', 'back');
    hint('↑↓', hasSuggestions ? 'select' : 'history');
    hint('Tab', hasSuggestions ? 'fill' : 'complete');
    hint('Enter', 'exec');
  } else if (inPanel) {
    hint('Esc', 'back');
  } else {
    available -= 16; // always keep quit and help in reach
    if (hasDetail || maximized) {
      hint('Esc', 'close', c.amber);
      if (activeView !== 'logs') {
        hint('M', maximized ? 'restore' : 'max');
        hint('+/-', 'resize');
      }
    } else {
      hint('↑↓', 'move');
      hint('Enter', 'detail', c.amber);
      hint('/', 'cmd');
    }
    if (!hasDetail && activeView === 'tasks') hint('G', grouped ? 'by status' : 'by goal');
    if (canApprove) hint('A', 'approve', c.green);
    if (canReject) hint('X', 'reject', c.red);
    if (canUndo) hint('Z', 'undo', c.yellow);
    if (canCancel) hint('C', 'cancel', c.yellow);
    if (canRun) hint('R', 'run', c.green);
    if (canNew) hint('N', 'new');
    if (canPause) hint('P', isPaused ? 'resume' : 'pause');
    if (canForceStop) hint('S', 'stop', c.red);
    if (canToggleAuto) hint('U', autoActive ? 'auto off' : 'auto on');
    if (!hasDetail) hint('Tab', 'tabs');
    if (canEdit) hint('E', 'edit');
    if (canDelete && !canApprove) hint('D', 'delete');
    available += 16;
    hint('Q', 'quit');
    hint('?', 'help', onboardingCompleted === false ? c.amber : c.white);
  }
  return (
    <Box height={1} flexShrink={0} paddingX={2} backgroundColor={c.neutralBg} justifyContent="space-between" width={width}>
      {mode === 'command' && !editorInPanel && (
        <Text wrap="truncate-start" color={c.white}>{value}<Text color={c.amber}>█</Text><Text color={c.silver}>{completion}</Text></Text>
      )}
      <Text color={c.silver} wrap="truncate">
        {hints.map(([key, label, color], i) => <Text key={key}>
          {i > 0 ? '  ' : ''}<Text color={color} bold>{key}</Text> {label}
        </Text>)}
      </Text>
      <Text color={c.silver} wrap="truncate">{count}</Text>
    </Box>
  );
});
