/** ORCH Studio — keyboard-driven workspace for tasks, goals, agents and actions. */
import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Box, Text, useApp, useInput, useStdout } from 'ink';
import type { Task, TaskStatus } from '../domain/task.js';
import type { Agent } from '../domain/agent.js';
import { GOAL_STATUSES, type Goal, type GoalStatus } from '../domain/goal.js';
import type { OrchestratorState } from '../domain/state.js';
import type { OrchestratorEvent } from '../domain/events.js';
import { formatDurationSince } from '../cli/output.js';
import {
  applyTuiPalette,
  getAgentColors,
  remapTuiColor,
  tuiColors,
  LOOP,
  lightRule,
  capLine,
} from './colors.js';
import { TaskRow, STATUS_ORDER, GoalSectionRow, UngroupedSectionRow } from './components/TaskList.js';
import { AgentRow, AGENT_STATUS_ORDER } from './components/AgentList.js';
import { GoalRow, GOAL_STATUS_ORDER } from './components/GoalList.js';
import { StudioList, SectionBar, sectionCount, taskOverview } from './components/StudioList.js';
import { MSG_ICONS, PanelHeading, ActivityFeed, LogList, EventPanel, type MsgType, type StatusMessage } from './components/Activity.js';
import { DetailPanel, AgentDetailPanel, GoalDetailPanel } from './components/DetailPanel.js';
import { Header } from './components/Header.js';
import type { HeaderStats, HeaderTokens } from './components/Header.js';
import { TABS } from './components/TabBar.js';
import type { ViewId } from './components/TabBar.js';
import {
  CONFIG_SETTINGS,
  isConfigSetting,
  resolveCompletion,
  resolveSuggestions,
  CommandHistory,
  COMMAND_REGISTRY,
  type ConfigSetting,
} from './commandBar.js';
import type { Suggestion } from './commandBar.js';
import { CommandBar } from './components/CommandBar.js';
import { FormWizard } from './components/FormWizard.js';
import { LogsFilterPicker } from './components/LogsFilterPicker.js';
import { LogsTypeFilterPicker } from './components/LogsTypeFilterPicker.js';
import type { WizardStep } from './components/FormWizard.js';
import { OnboardingBox, WelcomeScreen, OnboardingNudge, OnboardingToast, type OnboardingStep } from './components/OnboardingBox.js';
import { ONBOARDING_GOALS, ONBOARDING_TASKS, ONBOARDING_AGENTS } from './onboarding-config.js';
import { ToastBanner, type Toast, type ToastType } from './components/ToastBanner.js';
import { HelpOverlay } from './components/HelpOverlay.js';
import {
  getAgentWizardSteps, agentWizardToInput,
  getTaskWizardSteps, taskWizardToInput,
  getEditTaskWizardSteps, editTaskWizardToFields,
  getEditAgentWizardSteps, editAgentWizardToFields,
  getTeamWizardSteps, teamWizardToInput,
  getConfigWizardSteps,
  getGoalWizardSteps, goalWizardToInput,
  getEditGoalWizardSteps, editGoalWizardToFields,
  getShopWizardSteps, applyShopTemplate,
} from './wizardConfigs.js';
import { getShopTemplateByKey } from '../domain/agent-shop.js';
import {
  isTuiPaletteName,
  TUI_PALETTE_NAMES,
  type ActivityFilterPreset,
  type NotificationPreferences,
  type TuiPaletteName,
} from '../domain/global-config.js';
import { DEFAULT_CONFIG } from '../domain/config.js';
import type { Team, CreateTeamInput } from '../domain/team.js';
import {
  extractErrorMessage,
  isModelMetadataWarning,
} from '../domain/errors.js';
import { TuiPaletteContext } from './paletteContext.js';
import type { ModelCatalog } from '../infrastructure/models/model-discovery.js';
import { useTextInput } from './hooks/useTextInput.js';
import { TextInput as UnifiedTextInput } from './components/TextInput.js';

/** Max entries in runId→agentId/taskId resolution maps before LRU eviction */
const MAX_RUN_MAP_SIZE = 500;
/** Max characters for detail strings in status messages (prevents multi-MB objects) */
const MAX_DETAIL_LEN = 2048;
/** Max status messages kept in the activity feed */
const MAX_MESSAGES = 500;
/** Max toast notifications in the queue (FIFO — oldest removed) */
const MAX_TOASTS = 5;

/** Statuses that allow R (run) action */
const RUNNABLE: Set<TaskStatus> = new Set(['todo', 'failed', 'cancelled']);

function createdAgentMessage(agent: Agent): string {
  const commandHint = agent.adapter === 'shell' && agent.config.command
    ? ` · ${capLine(agent.config.command, 60)}`
    : '';
  return `\u2713 Created agent "${agent.name}" (${agent.id}, ${agent.adapter})${commandHint}`;
}

/** History entry returned by onLoadHistory */
export interface HistoryEntry {
  timestamp: string;
  runId?: string;
  agentId: string;
  taskId: string;
  type: 'agent_output' | 'file_changed' | 'tool_call' | 'error' | 'done' | 'command_run';
  data: unknown;
}

export interface AppProps {
  projectName: string;
  tasks: Task[];
  agents?: Agent[];
  state: OrchestratorState;
  onRunTask?: (taskId: string) => Promise<void>;
  onCreateTask?: (title: string, opts?: { priority?: number; description?: string; attachments?: string[] }) => Promise<Task>;
  onCancelTask?: (taskId: string) => Promise<void>;
  onRetryTask?: (taskId: string) => Promise<void>;
  onAssignTask?: (taskId: string, agentId: string) => Promise<void>;
  onRunAll?: () => Promise<void>;
  onDisableAgent?: (agentId: string) => Promise<void>;
  onEnableAgent?: (agentId: string) => Promise<void>;
  onSubscribeEvents?: (handler: (event: OrchestratorEvent) => void) => (() => void);
  // Live refresh callbacks
  onRefreshTasks?: () => Promise<Task[]>;
  onRefreshAgents?: () => Promise<Agent[]>;
  onRefreshState?: () => Promise<OrchestratorState>;
  // History (loaded progressively from disk on startup)
  onLoadHistory?: (onBatch: (entries: HistoryEntry[]) => void) => Promise<void>;
  // New actions
  onAddAgent?: (name: string, adapter?: string, opts?: { command?: string; model?: string; effort?: string; role?: string; approval_policy?: string; skills?: string[] }) => Promise<Agent>;
  onDeleteAgent?: (agentId: string) => Promise<void>;
  onApproveTask?: (taskId: string) => Promise<void>;
  onRejectTask?: (taskId: string, feedback?: string) => Promise<void>;
  onDeleteTask?: (taskId: string) => Promise<void>;
  onUpdateTask?: (taskId: string, fields: { title?: string; description?: string; priority?: number; attachments?: string[] }) => Promise<Task>;
  onUpdateAgent?: (agentId: string, fields: { name?: string; adapter?: string; role?: string; command?: string; model?: string; effort?: string; approval_policy?: string }) => Promise<Agent>;
  onForceStopAgent?: (agentId: string) => Promise<void>;
  onCreateTeam?: (input: CreateTeamInput) => Promise<Team>;
  onListTeams?: () => Promise<Team[]>;
  onJoinTeam?: (teamId: string, agentId: string) => Promise<Team>;
  onLeaveTeam?: (teamId: string, agentId: string) => Promise<Team>;
  onDisbandTeam?: (teamId: string) => Promise<void>;
  onSetTeamLead?: (teamId: string, agentId: string) => Promise<Team>;
  onStartWatch?: () => Promise<void>;
  onStopWatch?: () => Promise<void>;
  /** Whether watch mode was successfully started by the host. Overrides stale state.pid. */
  initialWatchActive?: boolean;
  /** True when TUI is observing an external orchestrator via disk polling. */
  observerMode?: boolean;
  /** Error message if watch mode failed to start. */
  watchError?: string;
  /** Message batch flush interval in ms. 0 = immediate. Default: 80 (0 in test env). */
  messageBatchMs?: number;
  /** Initial activity feed filter preset */
  initialActivityFilter?: ActivityFilterPreset;
  /** Save activity filter */
  onSaveActivityFilter?: (preset: ActivityFilterPreset) => Promise<void>;
  /** Initial max concurrent agents from project config */
  initialMaxConcurrent?: number;
  /** Save max concurrent agents to project config */
  onSaveMaxConcurrent?: (value: number) => Promise<void>;
  /** Initial notification preferences */
  initialNotifications?: NotificationPreferences;
  /** Save notification preferences */
  onSaveNotifications?: (notif: NotificationPreferences) => Promise<void>;
  /** Initial TUI color palette */
  initialPalette?: TuiPaletteName;
  /** Save TUI color palette */
  onSavePalette?: (palette: TuiPaletteName) => Promise<void>;
  /** Current CLI version (shown in header) */
  version?: string;
  /** Latest available version from npm (shown as UPDATE chip if newer) */
  latestVersion?: string;
  /** Callback to re-check for updates (used for delayed re-check when initial check returned null) */
  onCheckUpdate?: () => Promise<string | undefined>;
  /** Callback to background-install an update. Returns true if install succeeded. */
  onBackgroundInstall?: (version: string) => Promise<boolean>;
  /** Toggle autonomous mode on an agent */
  onToggleAutonomous?: (agentId: string, enabled: boolean) => Promise<Agent>;
  // Goal callbacks
  onRefreshGoals?: () => Promise<Goal[]>;
  onCreateGoal?: (input: { title: string; description?: string; assignee?: string }) => Promise<Goal>;
  onUpdateGoal?: (id: string, fields: { title?: string; description?: string; assignee?: string }) => Promise<Goal>;
  onUpdateGoalStatus?: (id: string, status: GoalStatus, opts?: { force?: boolean }) => Promise<Goal>;
  onDeleteGoal?: (id: string) => Promise<void>;
  onGetGoalProgress?: (goalId: string) => Promise<string | undefined>;
  /** Callback to persist onboardingCompleted=true when onboarding finishes */
  onCompleteOnboarding?: () => Promise<void>;
  /** Default adapter from project config (used for agent shop template resolution) */
  defaultAdapter?: string;
  /** Load model choices, optionally streaming adapter entries as they resolve. */
  onLoadModelCatalog?: (onUpdate?: (catalog: ModelCatalog) => void) => Promise<ModelCatalog>;
}

type InputMode = 'none' | 'new_task' | 'command' | 'wizard';

/** Active wizard configuration */
interface WizardConfig {
  title: string;
  steps: WizardStep[];
  kind: 'agent' | 'task' | 'edit_task' | 'edit_agent' | 'team' | 'config' | 'goal' | 'edit_goal' | 'agent_shop' | 'agent_from_shop';
  /** Target ID for edit wizards */
  targetId?: string;
  /** Template used to rebuild a pre-filled wizard when model choices refresh. */
  templateKey?: string;
}

/** How long (ms) before a pending deletion becomes permanent */
const UNDO_TIMEOUT_MS = 5_000;

/** A deletion waiting to be finalized (user can undo within UNDO_TIMEOUT_MS) */
interface PendingDeletion {
  key: number;
  entityType: 'task' | 'agent' | 'goal';
  entityId: string;
  entityName: string;
  expiresAt: number;
  /** For running agents — need force-stop before delete */
  needsForceStop?: boolean;
}

/** Monotonic counter for PendingDeletion keys */
let pendingDeletionSeq = 0;

/** Reset counter — for tests only. */
export function _resetPendingDeletionSeq(): void { pendingDeletionSeq = 0; }

/** Bracket-tags emitted by adapters: [init], [hook_started], [hook_response], etc. */
const LIFECYCLE_TAG_RE = /^\[[\w.:-]+\]$/;

/** Classify agent output summary into a semantic message type + color. */
function classifyAgentSummary(summary: string): { msgType: MsgType; color: string } {
  if (LIFECYCLE_TAG_RE.test(summary)) return { msgType: 'lifecycle', color: tuiColors.dim };
  if (summary.startsWith('\u2699')) return { msgType: 'tool', color: tuiColors.dim };
  if (summary.startsWith('$ ')) return { msgType: 'tool', color: tuiColors.dim };
  if (summary.startsWith('\u2190')) return { msgType: 'result', color: tuiColors.dim };
  if (summary.startsWith('\u2713')) return { msgType: 'lifecycle', color: tuiColors.dim };
  if (summary.startsWith('\u26A0')) return { msgType: 'info', color: tuiColors.yellow };
  if (summary.startsWith('\u23F3')) return { msgType: 'info', color: tuiColors.silver };
  return { msgType: 'output', color: tuiColors.silver };
}

/** All message types — used as default "show everything" filter */
const ALL_MSG_TYPES: MsgType[] = ['system', 'lifecycle', 'output', 'tool', 'result', 'error', 'file', 'info'];

/** Filter presets shared across activity feed, logs, config wizard */
const ACTIVITY_PRESETS: ReadonlyArray<{ label: ActivityFilterPreset; types: MsgType[] }> = [
  { label: 'all', types: ALL_MSG_TYPES },
  { label: 'text', types: ['output'] },
  { label: 'tools', types: ['tool', 'result', 'file'] },
  { label: 'errors', types: ['error'] },
  { label: 'events', types: ['lifecycle', 'system'] },
];

/** Cycle to the next preset given the current filter set */
function cyclePreset(current: Set<MsgType>): { label: ActivityFilterPreset; types: MsgType[] } {
  const curIdx = ACTIVITY_PRESETS.findIndex((p) => p.types.length === current.size && p.types.every((t) => current.has(t)));
  const nextIdx = (curIdx + 1) % ACTIVITY_PRESETS.length;
  return ACTIVITY_PRESETS[nextIdx]!;
}

/**
 * Cheap change detection for entity lists.
 *
 * Tasks and goals carry `updated_at`, but agents do not. Comparing only IDs and
 * timestamps therefore left edited agents stale in the TUI until restart.
 */
export function entityListChanged(
  prev: { id: string; updated_at?: string }[],
  next: { id: string; updated_at?: string }[],
): boolean {
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i++) {
    const previous = prev[i]!;
    const current = next[i]!;
    if (previous.id !== current.id || previous.updated_at !== current.updated_at) return true;
    if (previous.updated_at === undefined && JSON.stringify(previous) !== JSON.stringify(current)) return true;
  }
  return false;
}

export function App({
  projectName, tasks: initialTasks, agents: initialAgents = [], state: initialState,
  onRunTask, onCreateTask, onCancelTask, onRetryTask, onAssignTask,
  onRunAll, onDisableAgent, onEnableAgent, onSubscribeEvents,
  onRefreshTasks, onRefreshAgents, onRefreshState, onLoadHistory,
  onAddAgent, onDeleteAgent, onApproveTask, onRejectTask, onDeleteTask,
  onUpdateTask, onUpdateAgent, onForceStopAgent,
  onCreateTeam, onListTeams, onJoinTeam, onLeaveTeam, onDisbandTeam, onSetTeamLead,
  onStartWatch, onStopWatch,
  onToggleAutonomous,
  onRefreshGoals, onCreateGoal, onUpdateGoal, onUpdateGoalStatus, onDeleteGoal, onGetGoalProgress,
  onCompleteOnboarding,
  initialWatchActive,
  observerMode,
  watchError,
  messageBatchMs = process.env.VITEST ? 0 : 80,
  initialActivityFilter = 'all',
  onSaveActivityFilter,
  initialMaxConcurrent = DEFAULT_CONFIG.scheduling.max_concurrent_agents,
  onSaveMaxConcurrent,
  initialNotifications,
  onSaveNotifications,
  initialPalette = 'studio',
  onSavePalette,
  version,
  latestVersion: initialLatestVersion,
  onCheckUpdate,
  onBackgroundInstall,
  defaultAdapter = 'claude',
  onLoadModelCatalog,
}: AppProps) {
  const [palette, setPalette] = useState<TuiPaletteName>(() => {
    applyTuiPalette(initialPalette);
    return initialPalette;
  });
  const { exit } = useApp();
  const { stdout } = useStdout();

  // Delayed update re-check: if initial check returned no result, retry after 5s.
  const [latestVersion, setLatestVersion] = useState(initialLatestVersion);
  const onCheckUpdateRef = useRef(onCheckUpdate);
  useEffect(() => {
    if (initialLatestVersion || !onCheckUpdateRef.current) return;
    const timer = setTimeout(() => {
      onCheckUpdateRef.current?.().then((v) => { if (v) setLatestVersion(v); }).catch(() => {});
    }, 5_000);
    return () => clearTimeout(timer);
  }, [initialLatestVersion]);

  // Auto-install update in background when detected, then show restart toast
  const [updateInstalled, setUpdateInstalled] = useState(false);
  const installTriggered = useRef(false);
  useEffect(() => {
    if (!latestVersion || !onBackgroundInstall || installTriggered.current || updateInstalled) return;
    installTriggered.current = true;
    onBackgroundInstall(latestVersion).then((ok) => {
      if (ok) setUpdateInstalled(true);
    }).catch(() => {});
  }, [latestVersion, onBackgroundInstall, updateInstalled]);

  // Track terminal size with resize listener
  const [termSize, setTermSize] = useState({ w: stdout?.columns ?? 80, h: stdout?.rows ?? 24 });
  useEffect(() => {
    if (!stdout) return;
    const onResize = () => setTermSize({ w: stdout.columns, h: stdout.rows });
    stdout.on('resize', onResize);
    return () => { stdout.off('resize', onResize); };
  }, [stdout]);
  const W = Math.max(1, termSize.w || 80);
  const H = Math.max(1, termSize.h || 24);

  // ── Live data state (refreshed from disk on events) ──
  const [liveTasks, setLiveTasks] = useState<Task[]>(initialTasks);
  const [liveAgents, setLiveAgents] = useState<Agent[]>(initialAgents);
  const [liveState, setLiveState] = useState<OrchestratorState>(initialState);
  const [watchActive, setWatchActive] = useState(initialWatchActive ?? !!initialState.pid);
  const [modelCatalog, setModelCatalog] = useState<ModelCatalog>({});

  // Goals state
  const [liveGoals, setLiveGoals] = useState<Goal[]>([]);
  const [goalProgressReport, setGoalProgressReport] = useState<string | undefined>(undefined);

  // Onboarding state machine — transitions on live events
  const [onboardingStep, setOnboardingStep] = useState<OnboardingStep>(() => {
    if (initialState.onboardingCompleted) return 'dismissed';
    if ((initialState.stats?.total_tasks_completed ?? 0) > 0) return 'dismissed';
    const hasRunning = Object.keys(initialState.running ?? {}).length > 0;
    if (hasRunning) return 'run_started';
    if (initialTasks.length > 0) return 'task_created';
    return 'welcome';
  });

  // Auto-dismiss onboarding toast after 5s and persist completion
  useEffect(() => {
    if (onboardingStep !== 'completed') return;
    const timer = setTimeout(() => {
      setOnboardingStep('dismissed');
      onCompleteOnboarding?.().catch(() => {});
    }, 5_000);
    return () => clearTimeout(timer);
  }, [onboardingStep, onCompleteOnboarding]);

  // View state
  const [activeView, setActiveView] = useState<ViewId>('tasks');
  const [taskSelectedIndex, setTaskSelectedIndex] = useState(0);
  const [agentSelectedIndex, setAgentSelectedIndex] = useState(0);
  const [goalSelectedIndex, setGoalSelectedIndex] = useState(0);
  const [detailOpen, setDetailOpen] = useState(false);
  const [messages, setMessages] = useState<StatusMessage[]>([]);

  // Input mode state
  const [inputMode, setInputMode] = useState<InputMode>('none');
  // Unified text input for command-bar and new_task modes
  const inputHook = useTextInput();
  const inputValue = inputHook.value;
  const [wizardConfig, setWizardConfig] = useState<WizardConfig | null>(null);
  /** Temp file paths for images pasted via Ctrl+I during task wizard */
  const [pendingAttachments, setPendingAttachments] = useState<string[]>([]);

  // Help overlay (? or F1 to toggle)
  const [showHelpOverlay, setShowHelpOverlay] = useState(false);

  // Logs view: agent filter (empty Set = all), type filter, selection, scroll
  const [logAgentFilter, setLogAgentFilter] = useState<Set<string>>(() => new Set());
  const [showAgentPicker, setShowAgentPicker] = useState(false);
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [logTypeFilter, setLogTypeFilter] = useState<Set<MsgType>>(() => new Set(ALL_MSG_TYPES));
  const [logSelectedIndex, setLogSelectedIndex] = useState(-1); // -1 = follow tail (no selection)

  // Activity feed filter (tasks, agents and goals)
  const [activityFilter, setActivityFilter] = useState<Set<MsgType>>(() => {
    const preset = ACTIVITY_PRESETS.find((p) => p.label === initialActivityFilter);
    return new Set(preset?.types ?? ALL_MSG_TYPES);
  });
  const activityFilterLabel = useMemo((): ActivityFilterPreset => {
    const preset = ACTIVITY_PRESETS.find((p) => p.types.length === activityFilter.size && p.types.every((t) => activityFilter.has(t)));
    return preset?.label ?? 'all';
  }, [activityFilter]);
  const activityFilteredMessages = useMemo(() => {
    if (activityFilter.size >= ALL_MSG_TYPES.length) return messages;
    // Direct command responses carry no event type and must remain visible.
    return messages.filter((m) => !m.msgType || activityFilter.has(m.msgType));
  }, [messages, activityFilter]);

  // Max concurrent agents (project config)
  const [maxConcurrent, setMaxConcurrent] = useState(initialMaxConcurrent);

  // Notification preferences
  const [notifications, setNotifications] = useState<NotificationPreferences>(initialNotifications ?? { toast: true, bell: false });

  const changePalette = useCallback((next: TuiPaletteName) => {
    const previous = palette;
    applyTuiPalette(next);
    setMessages((current) => current.map((message) => {
      const color = remapTuiColor(message.color, previous, next);
      return color === message.color ? message : { ...message, color };
    }));
    setPalette(next);
    onSavePalette?.(next);
  }, [onSavePalette, palette]);

  // Toast notification queue
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastSeq = useRef(0);

  // Tab flash state — flash the TASKS tab pill when a task event fires on another tab
  const [flashTab, setFlashTab] = useState<{ tab: ViewId; color: string } | undefined>();
  const activeViewRef = useRef(activeView);
  activeViewRef.current = activeView;

  // Refs for live data — used in event handler to avoid stale closures
  const liveTasksRef = useRef(liveTasks);
  liveTasksRef.current = liveTasks;
  const liveAgentsRef = useRef(liveAgents);
  liveAgentsRef.current = liveAgents;
  const notificationsRef = useRef(notifications);
  notificationsRef.current = notifications;

  const addToast = useCallback((type: ToastType, taskId: string) => {
    if (!notificationsRef.current.toast) return;
    const task = liveTasksRef.current.find((t) => t.id === taskId);
    const title = task?.title ?? taskId;
    const agent = task?.assignee
      ? liveAgentsRef.current.find((a) => a.id === task.assignee)
      : undefined;

    setToasts((prev) => {
      const next = [...prev, {
        id: `toast_${toastSeq.current++}`,
        type,
        title,
        agentName: agent?.name,
        ts: Date.now(),
      }];
      return next.length > MAX_TOASTS ? next.slice(next.length - MAX_TOASTS) : next;
    });

    // Terminal bell for failed/review
    if (notificationsRef.current.bell && (type === 'failed' || type === 'review')) {
      process.stdout.write('\x07');
    }
  }, []);

  const handleDismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Command bar: history, scroll offsets, suggestion selection
  const cmdHistory = React.useRef(new CommandHistory()).current;
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [groupByGoal, setGroupByGoal] = useState(false);

  // Detail panel split resize (+/-/M hotkeys)
  const [splitOffset, setSplitOffset] = useState(0);
  const [isDetailMaximized, setIsDetailMaximized] = useState(false);
  const [activityMaximized, setActivityMaximized] = useState(false);
  const maximized = detailOpen ? isDetailMaximized : activityMaximized;
  const [goalDetailScroll, setGoalDetailScroll] = useState(0);
  const [suggestionIndex, setSuggestionIndex] = useState(0);

  // Teams state (refreshed alongside other data)
  const [liveTeams, setLiveTeams] = useState<Team[]>([]);

  // Pending deletions with undo (soft-delete queue)
  const [pendingDeletions, setPendingDeletions] = useState<PendingDeletion[]>([]);

  // Ref for liveTeams — avoids adding it to executeCommand deps
  const liveTeamsRef = useRef(liveTeams);
  liveTeamsRef.current = liveTeams;

  // Tracks when refreshAll last ran — used by observer mode to avoid redundant refreshes
  const lastRefreshAt = useRef(0);

  // Refresh helpers — re-read from disk for consistent state
  // Teams are rarely mutated, so they are only refreshed when includeTeams is true.
  const refreshAll = useCallback(async (opts?: { includeTeams?: boolean }) => {
    lastRefreshAt.current = Date.now();
    const [t, a, s, teams, goals] = await Promise.all([
      onRefreshTasks?.() ?? Promise.resolve(liveTasks),
      onRefreshAgents?.() ?? Promise.resolve(liveAgents),
      onRefreshState?.() ?? Promise.resolve(liveState),
      opts?.includeTeams
        ? (onListTeams?.() ?? Promise.resolve(liveTeamsRef.current))
        : Promise.resolve(null),
      onRefreshGoals?.() ?? Promise.resolve(liveGoals),
    ]);
    // Only update React state when data actually changed (avoids no-op re-renders
    // from the periodic disk poll which returns fresh object references every time).
    setLiveTasks((prev) => entityListChanged(prev, t) ? t : prev);
    setLiveAgents((prev) => entityListChanged(prev, a) ? a : prev);
    setLiveState(s);
    if (teams !== null) setLiveTeams(teams);
    setLiveGoals((prev) => entityListChanged(prev, goals) ? goals : prev);
    // Sync watchActive from state.pid only if we own the watch —
    // otherwise state.pid may belong to another process (stale lock).
    if (initialWatchActive) {
      setWatchActive(!!s.pid);
    }
  }, [onRefreshTasks, onRefreshAgents, onRefreshState, onListTeams, onRefreshGoals, initialWatchActive]); // eslint-disable-line react-hooks/exhaustive-deps

  // Resolve task badges and group headings.
  const goalMap = useMemo(() => {
    const map = new Map<string, Goal>();
    for (const g of liveGoals) map.set(g.id, g);
    return map;
  }, [liveGoals]);

  // Sorted data
  const sortedTasks = useMemo(() => [...liveTasks].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status],
  ), [liveTasks]);
  const overview = useMemo(() => taskOverview(sortedTasks, showAllTasks), [sortedTasks, showAllTasks]);
  const visibleTasks = useMemo(() => {
    if (!groupByGoal || !goalMap.size) return overview.visible;
    const groups = new Map<string, Task[]>();
    const other: Task[] = [];
    for (const task of overview.visible) {
      if (!task.goalId || !goalMap.has(task.goalId)) { other.push(task); continue; }
      if (!groups.has(task.goalId)) groups.set(task.goalId, []);
      groups.get(task.goalId)!.push(task);
    }
    return [...Array.from(groups.values()).flat(), ...other];
  }, [overview, groupByGoal, goalMap]);
  const hiddenTaskCount = sortedTasks.length - visibleTasks.length;
  // Never dispatch actions to a hidden task from the add/show-all rows.
  const selectedTask = visibleTasks[taskSelectedIndex];

  // Build task ID → title map for agent view
  const taskTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of liveTasks) map.set(t.id, t.title);
    return map;
  }, [liveTasks]);

  // Build agent ID → name map for task view
  const agentNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of liveAgents) map.set(a.id, a.name);
    return map;
  }, [liveAgents]);

  // Build goal ID → linked tasks for GoalRow progress bars
  const tasksByGoalMap = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of liveTasks) {
      if (t.goalId) {
        let arr = map.get(t.goalId);
        if (!arr) { arr = []; map.set(t.goalId, arr); }
        arr.push(t);
      }
    }
    return map;
  }, [liveTasks]);

  // Build agent ID → color map to avoid O(n) findIndex per message row during render
  const [initialRunning] = useState(() => initialTasks.flatMap(task => {
    const job = initialState.running[task.id];
    return job ? [job.agent_id] : [];
  }));
  const agentColorMap = useMemo(() => {
    const colors = getAgentColors();
    const map = new Map<string, string>();
    // Give the first active agents distinct accents, stable across live updates.
    for (const id of [...initialRunning, ...liveAgents.map(agent => agent.id)]) {
      if (!map.has(id)) map.set(id, colors[map.size % colors.length]!);
    }
    return map;
  }, [initialRunning, liveAgents, palette]);

  // Count messages per agent (for LogsFilterPicker)
  const agentMsgCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of messages) {
      if (m.agentId) counts.set(m.agentId, (counts.get(m.agentId) ?? 0) + 1);
    }
    return counts;
  }, [messages]);

  /** Message count per type — for LogsTypeFilterPicker badges. */
  const typeMsgCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of messages) {
      const mt = m.msgType ?? 'info';
      counts[mt] = (counts[mt] ?? 0) + 1;
    }
    return counts;
  }, [messages]);

  // Build agent ID → team name map, lead set, and active team count in one pass
  const { agentTeamMap, activeTeamCount, teamLeadSet } = useMemo(() => {
    const map = new Map<string, string>();
    const leads = new Set<string>();
    let count = 0;
    for (const team of liveTeams) {
      if (team.status !== 'active') continue;
      count++;
      leads.add(team.lead_agent_id);
      for (const member of team.members) {
        map.set(member.agent_id, team.name);
      }
    }
    return { agentTeamMap: map, activeTeamCount: count, teamLeadSet: leads };
  }, [liveTeams]);

  const teamNames = useMemo(() => liveTeams.filter(team => team.status === 'active')
    .sort((a, b) => b.members.length - a.members.length)
    .map(team => team.name), [liveTeams]);
  const runningByAgent = useMemo(() => new Map(Object.values(liveState.running).map(job => [job.agent_id, job])), [liveState.running]);
  const sortedAgents = useMemo(() => {
    const agents = [...liveAgents];
    agents.sort((a, b) => {
      const teamA = agentTeamMap.get(a.id);
      const teamB = agentTeamMap.get(b.id);
      if (teamA && !teamB) return -1;
      if (!teamA && teamB) return 1;
      if (teamA && teamB && teamA !== teamB) return teamNames.indexOf(teamA) - teamNames.indexOf(teamB);
      return (AGENT_STATUS_ORDER[a.status] ?? 9) - (AGENT_STATUS_ORDER[b.status] ?? 9)
        || Number(teamLeadSet.has(b.id)) - Number(teamLeadSet.has(a.id))
        || (teamA ? a.name.localeCompare(b.name) : 0);
    });
    return agents;
  }, [liveAgents, agentTeamMap, teamNames, teamLeadSet]);

  const selectedAgent = sortedAgents[agentSelectedIndex] as Agent | undefined;

  // Sorted goals
  const sortedGoals = useMemo(
    () => [...liveGoals].sort((a, b) => (GOAL_STATUS_ORDER[a.status] ?? 9) - (GOAL_STATUS_ORDER[b.status] ?? 9)),
    [liveGoals],
  );
  const selectedGoal = sortedGoals[goalSelectedIndex] as Goal | undefined;

  // Tasks linked to the selected goal (filtered in-memory — no I/O)
  const selectedGoalTasks = useMemo(
    () => selectedGoal ? liveTasks.filter(t => t.goalId === selectedGoal.id) : [],
    [selectedGoal, liveTasks],
  );

  // Fetch goal progress report when selected goal changes
  // onGetGoalProgress is stable by contract (defined once in tui.ts command handler)
  const onGetGoalProgressRef = useRef(onGetGoalProgress);
  onGetGoalProgressRef.current = onGetGoalProgress;
  useEffect(() => {
    if (!selectedGoal || !onGetGoalProgressRef.current) { setGoalProgressReport(undefined); return; }
    let cancelled = false;
    onGetGoalProgressRef.current(selectedGoal.id).then((report) => {
      if (!cancelled) setGoalProgressReport(report);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [selectedGoal?.id]);

  // Build runId → agentId and runId → taskId maps from state.running
  // Use refs so dynamic .set() calls from events persist across re-renders
  // Capped at MAX_RUN_MAP_SIZE to prevent unbounded growth in long sessions
  const runIdToAgentId = useRef(new Map<string, string>());
  const runIdToTaskId = useRef(new Map<string, string>());
  // Seed from liveState.running on every change; prune if maps grow too large
  useEffect(() => {
    for (const [taskId, entry] of Object.entries(liveState.running)) {
      runIdToAgentId.current.set(entry.run_id, entry.agent_id);
      runIdToTaskId.current.set(entry.run_id, taskId);
    }
    // Evict oldest entries if maps exceed cap (Map preserves insertion order)
    if (runIdToAgentId.current.size > MAX_RUN_MAP_SIZE) {
      const excess = runIdToAgentId.current.size - MAX_RUN_MAP_SIZE;
      let i = 0;
      for (const key of runIdToAgentId.current.keys()) {
        if (i++ >= excess) break;
        runIdToAgentId.current.delete(key);
        runIdToTaskId.current.delete(key);
      }
    }
  }, [liveState.running]);

  // Batched message queue — accumulate messages and flush at most every 80ms
  // to avoid creating a new React state array on every single event
  const pendingMessages = useRef<StatusMessage[]>([]);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushMessages = useCallback(() => {
    flushTimer.current = null;
    if (pendingMessages.current.length === 0) return;
    const batch = pendingMessages.current;
    pendingMessages.current = [];
    setMessages((prev) => {
      if (batch.length >= MAX_MESSAGES) return batch.slice(-MAX_MESSAGES);
      const keep = MAX_MESSAGES - batch.length;
      const trimmed = prev.length > keep ? prev.slice(-keep) : prev;
      return trimmed.concat(batch);
    });
  }, []);

  // Cleanup flush timer on unmount
  useEffect(() => {
    return () => { if (flushTimer.current) clearTimeout(flushTimer.current); };
  }, []);

  const addMessage = useCallback((text: string, color: string, opts?: Omit<StatusMessage, 'text' | 'color' | 'time' | 'ts'>) => {
    const now = new Date();
    const time = now.toLocaleTimeString('en-US', {
      hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    // Truncate detail to cap memory usage
    const detail = opts?.detail && opts.detail.length > MAX_DETAIL_LEN
      ? opts.detail.slice(0, MAX_DETAIL_LEN) + '…[truncated]'
      : opts?.detail;
    pendingMessages.current.push({ text, color, time, ts: now.getTime(), ...opts, detail });
    // Align staging buffer with display limit — no point carrying messages
    // that will be trimmed on the next flush anyway
    if (pendingMessages.current.length > MAX_MESSAGES) {
      pendingMessages.current = pendingMessages.current.slice(-MAX_MESSAGES);
    }
    // Schedule flush if not already pending
    if (messageBatchMs === 0) {
      // Immediate mode (tests) — flush synchronously
      flushMessages();
    } else if (!flushTimer.current) {
      flushTimer.current = setTimeout(flushMessages, messageBatchMs);
    }
  }, [flushMessages]);

  // Show watch mode error or observer mode info on mount
  useEffect(() => {
    if (observerMode) {
      addMessage('Observer mode: watching external orchestrator via disk polling.', tuiColors.amber);
    } else if (watchError) {
      addMessage(`Watch mode failed: ${watchError}. Tasks will not auto-dispatch.`, tuiColors.red);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Periodic refresh for external changes (task/goal creates from other processes)
  // not visible through in-process EventBus or JSONL tailing.
  // Runs in both modes: observer (3s) and watch (5s).
  // Skips if an event-driven refresh ran recently.
  useEffect(() => {
    const INTERVAL = observerMode ? 3_000 : 5_000;
    const timer = setInterval(() => {
      if (Date.now() - lastRefreshAt.current >= INTERVAL) {
        refreshAll().catch(() => {});
      }
    }, INTERVAL);
    return () => clearInterval(timer);
  }, [observerMode, refreshAll]);

  // ── Soft-delete with undo ──────────────────────────────

  /** Schedule a deletion: adds to pending queue, executes after UNDO_TIMEOUT_MS */
  const scheduleDeletion = useCallback((entityType: PendingDeletion['entityType'], entityId: string, entityName: string, opts?: { needsForceStop?: boolean }) => {
    const entry: PendingDeletion = {
      key: ++pendingDeletionSeq,
      entityType,
      entityId,
      entityName,
      expiresAt: Date.now() + UNDO_TIMEOUT_MS,
      needsForceStop: opts?.needsForceStop,
    };
    setPendingDeletions((prev) => [...prev, entry]);
    addMessage(`\u2717 "${entityName}" will be deleted in ${Math.round(UNDO_TIMEOUT_MS / 1000)}s — press Z to undo`, tuiColors.yellow);
  }, [addMessage]);

  /** Cancel the most recent pending deletion */
  const undoLastDeletion = useCallback(() => {
    setPendingDeletions((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1]!;
      addMessage(`\u21B6 Undo: "${last.entityName}" restored`, tuiColors.green);
      return prev.slice(0, -1);
    });
  }, [addMessage]);

  /** Execute a single deletion (called when timer expires) */
  const executeDeletion = useCallback(async (entry: PendingDeletion) => {
    try {
      if (entry.entityType === 'task' && onDeleteTask) {
        await onDeleteTask(entry.entityId);
      } else if (entry.entityType === 'agent') {
        if (entry.needsForceStop && onForceStopAgent) {
          await onForceStopAgent(entry.entityId);
        }
        if (onDeleteAgent) await onDeleteAgent(entry.entityId);
      } else if (entry.entityType === 'goal' && onDeleteGoal) {
        await onDeleteGoal(entry.entityId);
      }
      addMessage(`\u2713 Deleted "${entry.entityName}"`, tuiColors.green);
      refreshAll();
    } catch (err) {
      addMessage(`Failed to delete "${entry.entityName}": ${err instanceof Error ? err.message : String(err)}`, tuiColors.red);
    }
  }, [onDeleteTask, onDeleteAgent, onDeleteGoal, onForceStopAgent, addMessage, refreshAll]);

  // Process expired pending deletions (check every 1s)
  // Uses updater to atomically collect expired entries — avoids stale closure race
  const executeDeletionRef = useRef(executeDeletion);
  executeDeletionRef.current = executeDeletion;

  useEffect(() => {
    if (pendingDeletions.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      const expired: PendingDeletion[] = [];
      setPendingDeletions((prev) => {
        const remaining = prev.filter((d) => {
          if (d.expiresAt <= now) { expired.push(d); return false; }
          return true;
        });
        return expired.length > 0 ? remaining : prev;
      });
      for (const entry of expired) executeDeletionRef.current(entry);
    }, 1000);
    return () => clearInterval(timer);
  }, [pendingDeletions.length > 0]); // only subscribe/unsubscribe on empty↔non-empty transitions

  // Load history progressively from disk on mount
  useEffect(() => {
    if (!onLoadHistory) return;
    const seenRunErrors = new Set<string>();
    const historyEntryToMsg = (entry: HistoryEntry): StatusMessage | null => {
        const time = new Date(entry.timestamp).toLocaleTimeString('en-US', {
          hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit',
        });
        const raw = typeof entry.data === 'string' ? entry.data : JSON.stringify(entry.data);
        let text: string;
        let detail: string | undefined;
        let color: string = tuiColors.silver;
        let msgType: MsgType = 'output';

        if (entry.type === 'error') {
          const formatted = formatAgentError(raw);
          text = formatted.summary;
          detail = formatted.detail;
          if (isModelMetadataWarning(text)) {
            text = `\u26A0 ${text}`;
            color = tuiColors.yellow;
            msgType = 'info';
          } else {
            const errorKey = entry.runId ? `${entry.runId}\0${text}` : null;
            if (errorKey && seenRunErrors.has(errorKey)) return null;
            if (errorKey) seenRunErrors.add(errorKey);
            color = tuiColors.red;
            msgType = 'error';
          }
        } else if (entry.type === 'file_changed') {
          text = String(entry.data);
          color = tuiColors.purple;
          msgType = 'file';
        } else if (entry.type === 'done') {
          text = 'Completed';
          color = tuiColors.green;
          msgType = 'lifecycle';
        } else if (entry.type === 'tool_call') {
          const d = entry.data as Record<string, unknown> | undefined;
          text = `\u2699 ${d?.name ?? 'tool'}()`;
          color = tuiColors.cyan;
          msgType = 'tool';
        } else {
          const { summary } = formatAgentOutput(raw);
          if (!summary) return null; // skip empty assistant messages
          text = summary;
          const cls = classifyAgentSummary(text);
          msgType = entry.type === 'command_run' ? 'tool' : cls.msgType;
          color = cls.color;
        }

      return {
        text,
        color,
        time,
        ts: new Date(entry.timestamp).getTime(),
        agentId: entry.agentId,
        runId: entry.runId,
        taskId: entry.taskId,
        detail,
        msgType,
      };
    };

    onLoadHistory((batch) => {
      if (batch.length === 0) return;
      const histMsgs = batch.map(historyEntryToMsg).filter((m): m is StatusMessage => m !== null);
      setMessages((prev) => {
        const combined = [...histMsgs, ...prev];
        return combined.length > MAX_MESSAGES ? combined.slice(-MAX_MESSAGES) : combined;
      });
    }).catch((err) => {
      process.stderr.write(`[TUI] onLoadHistory error: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load teams and goals on mount — tasks/agents/state are already in props
  useEffect(() => {
    onListTeams?.().then(setLiveTeams).catch(() => {});
    onRefreshGoals?.().then(setLiveGoals).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load model choices in the background and apply each adapter as it resolves.
  useEffect(() => {
    let cancelled = false;
    const applyCatalog = (catalog: ModelCatalog) => {
      if (!cancelled) setModelCatalog((current) => ({ ...current, ...catalog }));
    };
    onLoadModelCatalog?.(applyCatalog).then((catalog) => {
      if (!cancelled) setModelCatalog(catalog);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [onLoadModelCatalog]);

  // Wizard launchers
  const launchAgentWizard = useCallback((defaults?: { name?: string; adapter?: string }) => {
    const adapter = defaults?.adapter ?? defaultAdapter;
    const steps = getAgentWizardSteps(liveAgents, liveTeamsRef.current, modelCatalog, adapter).map((step) => {
      if (step.id === 'name' && defaults?.name) return { ...step, defaultValue: defaults.name };
      return step;
    });
    setWizardConfig({
      title: 'NEW AGENT',
      steps,
      kind: 'agent',
    });
    setInputMode('wizard');
  }, [defaultAdapter, liveAgents, modelCatalog]);

  const launchShopWizard = useCallback(() => {
    if (defaultAdapter === 'shell') {
      addMessage('Agent Shop requires an AI provider. Press N to create a Shell agent.', tuiColors.yellow);
      return;
    }
    setWizardConfig({
      title: 'AGENT SHOP',
      steps: getShopWizardSteps(),
      kind: 'agent_shop',
    });
    setInputMode('wizard');
  }, [addMessage, defaultAdapter]);

  const launchTaskWizard = useCallback(() => {
    setPendingAttachments([]);
    setWizardConfig({
      title: 'NEW TASK',
      steps: getTaskWizardSteps(liveAgents),
      kind: 'task',
    });
    setInputMode('wizard');
  }, [liveAgents]);

  /** Ctrl+I handler: detect clipboard type, save image to temp file if present. Returns clipboard content type. */
  const handlePasteImage = useCallback(async (): Promise<'image' | 'text' | 'empty'> => {
    try {
      const { detectClipboardType, getClipboardImage } = await import('../infrastructure/clipboard-service.js');
      const clipType = await detectClipboardType();
      if (clipType !== 'image') {
        addMessage(clipType === 'text' ? 'Clipboard has text, not image' : 'Clipboard is empty', tuiColors.dim);
        return clipType;
      }
      const img = await getClipboardImage();
      if (!img) {
        addMessage('Failed to read clipboard image', tuiColors.red);
        return 'empty';
      }
      // Save to temp file
      const { mkdtemp, writeFile } = await import('node:fs/promises');
      const { tmpdir } = await import('node:os');
      const { join } = await import('node:path');
      const dir = await mkdtemp(join(tmpdir(), 'orch-paste-'));
      const filePath = join(dir, `clipboard-${Date.now()}.${img.ext}`);
      await writeFile(filePath, img.data);
      setPendingAttachments((prev) => [...prev, filePath]);
      addMessage(`\uD83D\uDCCE Image attached (${Math.round(img.data.length / 1024)}KB)`, tuiColors.green);
      return 'image';
    } catch {
      addMessage('Clipboard paste failed', tuiColors.red);
      return 'empty';
    }
  }, [addMessage]);

  const launchEditTaskWizard = useCallback((task: Task) => {
    setWizardConfig({
      title: 'EDIT TASK',
      steps: getEditTaskWizardSteps(task, liveAgents),
      kind: 'edit_task',
      targetId: task.id,
    });
    setInputMode('wizard');
  }, [liveAgents]);

  const launchTeamWizard = useCallback(() => {
    setWizardConfig({
      title: 'NEW TEAM',
      steps: getTeamWizardSteps(liveAgents, liveTeams),
      kind: 'team',
    });
    setInputMode('wizard');
  }, [liveAgents]);

  const launchEditAgentWizard = useCallback((agent: Agent) => {
    setWizardConfig({
      title: 'EDIT AGENT',
      steps: getEditAgentWizardSteps(agent, liveAgents, liveTeams, modelCatalog),
      kind: 'edit_agent',
      targetId: agent.id,
    });
    setInputMode('wizard');
  }, [liveAgents, liveTeams, modelCatalog]);

  // Keep model options live when discovery completes after a wizard was opened.
  useEffect(() => {
    setWizardConfig((current) => {
      if (!current) return current;
      if (current.kind === 'agent') {
        const adapter = current.steps.find((step) => step.id === 'adapter')?.defaultValue ?? defaultAdapter;
        const name = current.steps.find((step) => step.id === 'name')?.defaultValue;
        const steps = getAgentWizardSteps(
          liveAgentsRef.current,
          liveTeamsRef.current,
          modelCatalog,
          adapter,
        ).map((step) => step.id === 'name' && name ? { ...step, defaultValue: name } : step);
        return {
          ...current,
          steps,
        };
      }
      if (current.kind === 'edit_agent' && current.targetId) {
        const agent = liveAgentsRef.current.find((candidate) => candidate.id === current.targetId);
        if (agent) {
          return {
            ...current,
            steps: getEditAgentWizardSteps(agent, liveAgentsRef.current, liveTeamsRef.current, modelCatalog),
          };
        }
      }
      if (current.kind === 'agent_from_shop' && current.templateKey) {
        const template = getShopTemplateByKey(current.templateKey);
        if (template) {
          const baseSteps = getAgentWizardSteps(liveAgentsRef.current, liveTeamsRef.current, modelCatalog, defaultAdapter);
          return { ...current, steps: applyShopTemplate(baseSteps, template, defaultAdapter) };
        }
      }
      return current;
    });
  }, [defaultAdapter, modelCatalog]);

  const launchConfigWizard = useCallback((setting: ConfigSetting) => {
    const steps = getConfigWizardSteps(setting, palette, activityFilterLabel, maxConcurrent, notifications);
    setWizardConfig({
      title: `SETTINGS — ${setting.replaceAll('-', ' ').toUpperCase()}`,
      steps,
      kind: 'config',
    });
    setInputMode('wizard');
  }, [activityFilterLabel, maxConcurrent, notifications, palette]);

  const handleWizardComplete = useCallback((values: Record<string, string>) => {
    setInputMode('none');
    const kind = wizardConfig?.kind;
    const targetId = wizardConfig?.targetId;
    setWizardConfig(null);

    if (kind === 'agent_shop') {
      // Phase 1 complete — user selected a template, now launch pre-filled agent wizard
      const templateKey = values.shop_template;
      const template = templateKey ? getShopTemplateByKey(templateKey) : undefined;
      if (template) {
        const baseSteps = getAgentWizardSteps(liveAgents, liveTeamsRef.current, modelCatalog, defaultAdapter);
        const prefilledSteps = applyShopTemplate(baseSteps, template, defaultAdapter);
        setWizardConfig({
          title: `NEW AGENT \u2014 ${template.name}`,
          steps: prefilledSteps,
          kind: 'agent_from_shop',
          templateKey: template.key,
        });
        setInputMode('wizard');
      } else {
        addMessage('No template selected', tuiColors.yellow);
      }
      return;
    }

    if ((kind === 'agent' || kind === 'agent_from_shop') && onAddAgent) {
      const input = agentWizardToInput(values, defaultAdapter);
      addMessage(`Creating agent "${input.name}"...`, tuiColors.amber);
      onAddAgent(input.name, input.adapter, {
        command: input.command,
        model: input.model,
        effort: input.effort,
        role: input.role,
        approval_policy: input.approval_policy,
        skills: input.skills,
      }).then(
        (agent) => {
          addMessage(createdAgentMessage(agent), tuiColors.green);
          // Auto-join team if selected in wizard
          if (input.team_id && onJoinTeam) {
            onJoinTeam(input.team_id, agent.id).then(
              (t) => { addMessage(`\u2713 Joined team "${t.name}"`, tuiColors.green); refreshAll({ includeTeams: true }); },
              (err) => addMessage(`Failed to join team: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
            );
          } else {
            refreshAll();
          }
        },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
    } else if (kind === 'team' && onCreateTeam) {
      const input = teamWizardToInput(values);
      addMessage(`Creating team "${input.name}"...`, tuiColors.amber);
      onCreateTeam(input).then(
        (team) => {
          addMessage(`\u2713 Created team "${team.name}" (${team.id}, ${team.members.length} members)`, tuiColors.green);
          refreshAll({ includeTeams: true });
        },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
    } else if (kind === 'task' && onCreateTask) {
      const input = taskWizardToInput(values);
      const attachments = pendingAttachments.length > 0 ? [...pendingAttachments] : undefined;
      setPendingAttachments([]);
      addMessage(`Creating "${input.title}"...`, tuiColors.amber);
      onCreateTask(input.title, {
        priority: input.priority,
        description: input.description,
        attachments,
      }).then(
        (task) => {
          addMessage(`\u2713 Created "${task.title}" (${task.id})${attachments ? ` \uD83D\uDCCE${attachments.length}` : ''}`, tuiColors.green);
          if (input.assignee && onAssignTask) {
            onAssignTask(task.id, input.assignee).catch(() => {});
          }
          refreshAll();
        },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
    } else if (kind === 'edit_task' && targetId && onUpdateTask) {
      const fields = editTaskWizardToFields(values);
      const attachments = pendingAttachments.length > 0 ? [...pendingAttachments] : undefined;
      setPendingAttachments([]);
      addMessage(`Updating task...`, tuiColors.amber);
      onUpdateTask(targetId, { ...fields, attachments }).then(
        (task) => {
          addMessage(`\u2713 Updated "${task.title}"${attachments ? ` \uD83D\uDCCE${attachments.length}` : ''}`, tuiColors.green);
          // Re-assign if changed
          if (fields.assignee && onAssignTask) {
            onAssignTask(targetId, fields.assignee).catch(() => {});
          }
          refreshAll();
        },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
    } else if (kind === 'edit_agent' && targetId && onUpdateAgent) {
      const fields = editAgentWizardToFields(values);
      const oldTeamId = liveTeams.find(t => t.members.some(m => m.agent_id === targetId))?.id ?? '';
      // A skipped Team step means "unchanged", not "leave the current team".
      const newTeamId = values.team === undefined ? oldTeamId : fields.team_id ?? '';
      addMessage(`Updating agent...`, tuiColors.amber);
      onUpdateAgent(targetId, { name: fields.name, adapter: fields.adapter, role: fields.role, command: fields.command, model: fields.model, effort: fields.effort }).then(
        (agent) => {
          addMessage(`\u2713 Updated agent "${agent.name}"`, tuiColors.green);
          // Handle team change
          const teamOps: Promise<unknown>[] = [];
          if (oldTeamId && oldTeamId !== newTeamId && onLeaveTeam) {
            teamOps.push(
              onLeaveTeam(oldTeamId, targetId).then(
                (t) => addMessage(`\u2713 Left team "${t.name}"`, tuiColors.green),
                (err) => addMessage(`Failed to leave team: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
              ),
            );
          }
          if (newTeamId && newTeamId !== oldTeamId && onJoinTeam) {
            teamOps.push(
              onJoinTeam(newTeamId, targetId).then(
                (t) => addMessage(`\u2713 Joined team "${t.name}"`, tuiColors.green),
                (err) => addMessage(`Failed to join team: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
              ),
            );
          }
          Promise.all(teamOps).then(() => refreshAll({ includeTeams: teamOps.length > 0 }));
        },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
    } else if (kind === 'config') {
      if (isTuiPaletteName(values.palette)) {
        changePalette(values.palette);
      }
      if (values.activity_filter) {
        const preset = ACTIVITY_PRESETS.find((p) => p.label === values.activity_filter);
        if (preset) {
          setActivityFilter(new Set(preset.types));
          onSaveActivityFilter?.(preset.label);
        }
      }
      if (values.max_concurrent) {
        const num = parseInt(values.max_concurrent, 10);
        if (num > 0) {
          setMaxConcurrent(num);
          onSaveMaxConcurrent?.(num);
        }
      }
      if (values.notifications_toast !== undefined) {
        const updated = { ...notifications, toast: values.notifications_toast === 'true' };
        setNotifications(updated);
        onSaveNotifications?.(updated);
      }
      if (values.notifications_bell !== undefined) {
        const updated = { ...notifications, bell: values.notifications_bell === 'true' };
        setNotifications(updated);
        onSaveNotifications?.(updated);
      }
      addMessage('Settings saved', tuiColors.green);
    } else if (kind === 'goal' && onCreateGoal) {
      const input = goalWizardToInput(values);
      addMessage(`Creating goal "${input.title}"...`, tuiColors.amber);
      onCreateGoal(input).then(
        (goal) => { addMessage(`\u2713 Created goal "${goal.title}" (${goal.id})`, tuiColors.green); refreshAll(); },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
    } else if (kind === 'edit_goal' && targetId && onUpdateGoal) {
      const fields = editGoalWizardToFields(values);
      addMessage(`Updating goal...`, tuiColors.amber);
      onUpdateGoal(targetId, fields).then(
        (goal) => { addMessage(`\u2713 Updated goal "${goal.title}"`, tuiColors.green); refreshAll(); },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
    }
  }, [wizardConfig, onAddAgent, onCreateTask, onCreateTeam, onJoinTeam, onLeaveTeam, onAssignTask, onUpdateTask, onUpdateAgent, onToggleAutonomous, onCreateGoal, onUpdateGoal, addMessage, refreshAll, onSaveActivityFilter, onSaveMaxConcurrent, notifications, onSaveNotifications, changePalette, launchConfigWizard, liveAgents, liveTeams, pendingAttachments, modelCatalog, defaultAdapter]);

  const handleWizardCancel = useCallback(() => {
    setInputMode('none');
    setWizardConfig(null);
    setPendingAttachments([]);
  }, []);

  /** Handle template selection from inline suggestion list in agent wizard name step */
  const handleSuggestionSelected = useCallback((templateKey: string) => {
    if (defaultAdapter === 'shell') {
      addMessage('Agent Shop requires an AI provider. Choose Shell and enter a command instead.', tuiColors.yellow);
      return;
    }
    const template = getShopTemplateByKey(templateKey);
    if (!template) return;
    const baseSteps = getAgentWizardSteps(liveAgents, liveTeamsRef.current, modelCatalog, defaultAdapter);
    const prefilledSteps = applyShopTemplate(baseSteps, template, defaultAdapter);
    setWizardConfig({
      title: `NEW AGENT \u2014 ${template.name}`,
      steps: prefilledSteps,
      kind: 'agent_from_shop',
      templateKey: template.key,
    });
    setInputMode('wizard');
  }, [addMessage, liveAgents, modelCatalog, defaultAdapter]);

  // Live event subscription — update activity feed AND refresh data
  useEffect(() => {
    if (!onSubscribeEvents) return;
    // Debounce refresh to avoid hammering disk on rapid events
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        refreshAll().catch(() => {});
      }, 150);
    };

    const unsubscribe = onSubscribeEvents((event) => {
      // Track runId → agentId/taskId BEFORE formatting so output events resolve correctly
      if (event.type === 'agent:started') {
        runIdToAgentId.current.set(event.runId, event.agentId);
        runIdToTaskId.current.set(event.runId, event.taskId);
      }
      formatEvent(event, addMessage, runIdToAgentId.current, runIdToTaskId.current);

      // ── Onboarding transitions ──
      if (event.type === 'task:created') {
        setOnboardingStep((prev) => prev === 'welcome' ? 'task_created' : prev);
      } else if (event.type === 'agent:started') {
        setOnboardingStep((prev) => prev === 'task_created' ? 'run_started' : prev);
      } else if (event.type === 'task:status_changed' && event.to === 'done') {
        setOnboardingStep((prev) => prev === 'run_started' ? 'completed' : prev);
      }

      // ── Toast notifications on task completion ──
      if (event.type === 'task:status_changed') {
        if (event.to === 'done') addToast('done', event.taskId);
        else if (event.to === 'failed') addToast('failed', event.taskId);
        else if (event.to === 'review') addToast('review', event.taskId);

        // ── Tab flash: blink TASKS pill when on another tab ──
        if (notificationsRef.current.toast && activeViewRef.current !== 'tasks') {
          const fc = event.to === 'done' ? tuiColors.green
            : event.to === 'failed' ? tuiColors.red
            : event.to === 'review' ? tuiColors.blue
            : undefined;
          if (fc) setFlashTab({ tab: 'tasks', color: fc });
        }
      }

      // Refresh on state-changing events
      if (event.type === 'task:status_changed' ||
          event.type === 'task:created' ||
          event.type === 'task:assigned' ||
          event.type === 'agent:started' ||
          event.type === 'agent:completed' ||
          event.type === 'run:retry' ||
          event.type === 'goal:created' ||
          event.type === 'goal:status_changed' ||
          event.type === 'goal:updated' ||
          event.type === 'goal:deleted') {
        scheduleRefresh();
      }
    });
    return () => {
      unsubscribe();
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [onSubscribeEvents, addMessage, refreshAll, addToast]);

  // Layout (computed before useInput — mainH needed for scroll)
  const mode = observerMode ? 'observing' : watchActive ? 'watching' : 'idle';
  const uptime = liveState.started_at ? formatDurationSince(liveState.started_at) : undefined;
  const totalTokens = liveState.stats.total_tokens.total;

  // Header stats aggregate — single pass over tasks, memoized
  const headerStats: HeaderStats = useMemo(() => {
    const counts = { running: 0, retrying: 0, review: 0, todo: 0, done: 0, failed: 0, cancelled: 0 };
    for (const t of liveTasks) {
      if (t.status === 'in_progress') counts.running++;
      else if (t.status === 'retrying') counts.retrying++;
      else if (t.status === 'review') counts.review++;
      else if (t.status === 'todo') counts.todo++;
      else if (t.status === 'done') counts.done++;
      else if (t.status === 'failed') counts.failed++;
      else if (t.status === 'cancelled') counts.cancelled++;
    }
    return { ...counts, teams: activeTeamCount };
  }, [liveTasks, activeTeamCount]);
  const headerTokens: HeaderTokens = useMemo(() => ({
    input: liveState.stats.total_tokens.input ?? 0,
    output: liveState.stats.total_tokens.output ?? 0,
    reasoning: liveState.stats.total_tokens.reasoning ?? 0,
    total: totalTokens,
    cache_read: liveState.stats.total_tokens.cache_read ?? 0,
    cache_write: liveState.stats.total_tokens.cache_write ?? 0,
  }), [liveState.stats.total_tokens, totalTokens]);

  const logs = useMemo(() => messages.filter(message =>
    (!logAgentFilter.size || !message.agentId || logAgentFilter.has(message.agentId))
      && logTypeFilter.has(message.msgType ?? 'info'),
  ), [messages, logAgentFilter, logTypeFilter]);
  const logPreset = ACTIVITY_PRESETS.find(p => p.types.length === logTypeFilter.size && p.types.every(t => logTypeFilter.has(t)));
  const pad = W >= 96 ? 2 : 1;
  const inner = Math.max(1, W - 2 * pad);
  const roomy = H >= 28;
  const headerH = (inner < 78 ? 4 : 3) + (roomy ? 3 : 1);
  const undoRows = Math.min(3, pendingDeletions.length);
  const banners = Math.min(toasts.length, 2) + undoRows;
  const contentH = Math.max(1, H - headerH - 2 - banners);
  const gutter = W >= 100 ? 5 : 3;
  const wide = W >= 80;
  const baseList = wide
    ? Math.min(Math.round(inner * 0.64), inner - gutter - Math.min(34, Math.floor(inner * 0.39)))
    : Math.round(contentH * 0.58);
  const minSplitOffset = Math.min(0, (wide ? 30 : 3) - baseList);
  const maxSplitOffset = Math.max(0, (wide ? inner - gutter - 27 : contentH - 4) - baseList);
  useEffect(() => {
    setSplitOffset(offset => Math.min(maxSplitOffset, Math.max(minSplitOffset, offset)));
  }, [minSplitOffset, maxSplitOffset]);

  // Suggestions for command mode
  const suggestions = useMemo(
    () => inputMode === 'command' ? resolveSuggestions(inputValue).filter(s => s.cmd) : [],
    [inputMode, inputValue],
  );

  // Clamp the cursor after refreshes, deletions and changes to the log filters.
  useEffect(() => {
    setTaskSelectedIndex(i => Math.min(i, Math.max(0, visibleTasks.length + Number(!!onCreateTask) + Number(hiddenTaskCount > 0) - 1)));
    setAgentSelectedIndex(i => Math.min(i, Math.max(0, sortedAgents.length + Number(!!onAddAgent) - 1)));
    setGoalSelectedIndex(i => Math.min(i, Math.max(0, sortedGoals.length + Number(!!onCreateGoal) - 1)));
    setLogSelectedIndex(i => Math.min(i, logs.length - 1));
  }, [visibleTasks.length, hiddenTaskCount, sortedAgents.length, sortedGoals.length, logs.length, onCreateTask, onCreateGoal, onAddAgent]);

  // Command dispatcher for "/" command bar
  const executeCommand = useCallback((raw: string) => {
    const stripped = raw.trim().replace(/^\//, ''); // strip leading /
    const parts = stripped.split(/\s+/);
    const cmd = parts[0]?.toLowerCase();
    if (!cmd) return;

    const errMsg = (err: unknown) => err instanceof Error ? err.message : String(err);

    switch (cmd) {
      // ── Legacy shortcuts (backward compat) ──
      case 'cancel': {
        if (!selectedTask) { addMessage('No task selected', tuiColors.yellow); return; }
        if (!onCancelTask) return;
        addMessage(`Cancelling "${selectedTask.title}"...`, tuiColors.amber);
        onCancelTask(selectedTask.id).then(
          () => { addMessage(`\u2713 Cancelled "${selectedTask.title}"`, tuiColors.green); refreshAll(); },
          (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
        );
        return;
      }
      case 'retry': {
        if (!selectedTask) { addMessage('No task selected', tuiColors.yellow); return; }
        if (!onRetryTask) return;
        addMessage(`Retrying "${selectedTask.title}"...`, tuiColors.amber);
        onRetryTask(selectedTask.id).then(
          () => { addMessage(`\u2713 Retried "${selectedTask.title}"`, tuiColors.green); refreshAll(); },
          (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
        );
        return;
      }
      case 'assign': {
        if (!selectedTask) { addMessage('No task selected', tuiColors.yellow); return; }
        if (!onAssignTask || !parts[1]) { addMessage('Usage: assign <agent>', tuiColors.yellow); return; }
        addMessage(`Assigning "${selectedTask.title}" to ${parts[1]}...`, tuiColors.amber);
        onAssignTask(selectedTask.id, parts[1]).then(
          () => { addMessage(`\u2713 Assigned "${selectedTask.title}" to ${parts[1]}`, tuiColors.green); refreshAll(); },
          (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
        );
        return;
      }

      // ── /task group ──
      case 'task': {
        const sub = parts[1]?.toLowerCase();
        if (sub === 'add') {
          const title = parts.slice(2).join(' ');
          if (!title) { launchTaskWizard(); return; }
          if (!onCreateTask) { addMessage('Create not available', tuiColors.yellow); return; }
          addMessage(`Creating "${title}"...`, tuiColors.amber);
          onCreateTask(title).then(
            (task) => { addMessage(`\u2713 Created "${task.title}" (${task.id})`, tuiColors.green); refreshAll(); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'list') {
          const lines = sortedTasks.map((t) => `  ${t.id}  ${t.status.padEnd(11)} ${t.title}`);
          if (lines.length === 0) addMessage('No tasks', tuiColors.dim);
          else for (const line of lines) addMessage(line, tuiColors.cyan);
        } else if (sub === 'show') {
          const t = parts[2] ? sortedTasks.find((x) => x.id === parts[2]) : selectedTask;
          if (!t) { addMessage('No task selected or id given', tuiColors.yellow); return; }
          addMessage(`${t.id}  ${t.status}  P${t.priority}  "${t.title}"`, tuiColors.cyan);
          if (t.assignee) addMessage(`  agent: ${t.assignee}`, tuiColors.dim);
          if (t.description) addMessage(`  ${t.description.slice(0, 100)}`, tuiColors.dim);
        } else if (sub === 'cancel') {
          const t = parts[2] ? sortedTasks.find((x) => x.id === parts[2]) : selectedTask;
          if (!t) { addMessage('No task selected or id given', tuiColors.yellow); return; }
          if (!onCancelTask) return;
          addMessage(`Cancelling "${t.title}"...`, tuiColors.amber);
          onCancelTask(t.id).then(
            () => { addMessage(`\u2713 Cancelled "${t.title}"`, tuiColors.green); refreshAll(); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'retry') {
          const t = parts[2] ? sortedTasks.find((x) => x.id === parts[2]) : selectedTask;
          if (!t) { addMessage('No task selected or id given', tuiColors.yellow); return; }
          if (!onRetryTask) return;
          addMessage(`Retrying "${t.title}"...`, tuiColors.amber);
          onRetryTask(t.id).then(
            () => { addMessage(`\u2713 Retried "${t.title}"`, tuiColors.green); refreshAll(); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'assign') {
          const foundByParts2 = parts[2] ? sortedTasks.find((x) => x.id === parts[2]) : undefined;
          const t = foundByParts2 ?? selectedTask;
          const agentArg = foundByParts2 ? parts[3] : parts[2];
          if (!t) { addMessage('No task selected or id given', tuiColors.yellow); return; }
          if (!agentArg) { addMessage('Usage: /task assign [id] <agent>', tuiColors.yellow); return; }
          if (!onAssignTask) return;
          addMessage(`Assigning "${t.title}" to ${agentArg}...`, tuiColors.amber);
          onAssignTask(t.id, agentArg).then(
            () => { addMessage(`\u2713 Assigned "${t.title}" to ${agentArg}`, tuiColors.green); refreshAll(); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'approve') {
          const t = parts[2] ? sortedTasks.find((x) => x.id === parts[2]) : selectedTask;
          if (!t) { addMessage('No task selected or id given', tuiColors.yellow); return; }
          if (t.status !== 'review') { addMessage(`Cannot approve \u2014 status is ${t.status}`, tuiColors.yellow); return; }
          if (!onApproveTask) return;
          addMessage(`Approving "${t.title}"...`, tuiColors.amber);
          onApproveTask(t.id).then(
            () => { addMessage(`\u2713 Approved "${t.title}"`, tuiColors.green); refreshAll(); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'reject') {
          const t = parts[2] ? sortedTasks.find((x) => x.id === parts[2]) : selectedTask;
          if (!t) { addMessage('No task selected or id given', tuiColors.yellow); return; }
          if (t.status !== 'review') { addMessage(`Cannot reject \u2014 status is ${t.status}`, tuiColors.yellow); return; }
          if (!onRejectTask) return;
          const feedback = parts.slice(parts[2] && sortedTasks.find((x) => x.id === parts[2]) ? 3 : 2).join(' ').trim() || undefined;
          addMessage(`Rejecting "${t.title}"${feedback ? ' with feedback' : ''}...`, tuiColors.amber);
          onRejectTask(t.id, feedback).then(
            () => { addMessage(`\u2713 Rejected "${t.title}" \u2192 todo`, tuiColors.green); refreshAll(); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'delete') {
          const t = parts[2] ? sortedTasks.find((x) => x.id === parts[2]) : selectedTask;
          if (!t) { addMessage('No task selected or id given', tuiColors.yellow); return; }
          if (t.status === 'in_progress') { addMessage(`Cannot delete \u2014 task is running`, tuiColors.yellow); return; }
          if (!onDeleteTask) return;
          scheduleDeletion('task', t.id, t.title);
        } else {
          addMessage('Usage: /task add|list|show|cancel|retry|assign|approve|reject|delete', tuiColors.yellow);
        }
        return;
      }

      // ── /agent group ──
      case 'agent': {
        const sub = parts[1]?.toLowerCase();
        if (sub === 'add') {
          const name = parts[2];
          if (!name) { launchAgentWizard(); return; }
          if (!onAddAgent) { addMessage('Agent creation not available', tuiColors.yellow); return; }
          const adapter = parts[3] ?? defaultAdapter;
          const command = adapter === 'shell' ? parts.slice(4).join(' ').trim() : '';
          if (adapter === 'shell' && !command) {
            launchAgentWizard({ name, adapter: 'shell' });
            return;
          }
          addMessage(`Creating agent "${name}"...`, tuiColors.amber);
          onAddAgent(name, adapter, adapter === 'shell' ? { command, approval_policy: 'auto' } : undefined).then(
            (agent) => {
              addMessage(createdAgentMessage(agent), tuiColors.green);
              refreshAll();
            },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'list') {
          const lines = sortedAgents.map((a) => `  ${a.id}  ${a.status.padEnd(8)} ${a.name} (${a.adapter})`);
          if (lines.length === 0) addMessage('No agents', tuiColors.dim);
          else for (const line of lines) addMessage(line, tuiColors.cyan);
        } else if (sub === 'disable') {
          const a = parts[2] ? sortedAgents.find((x) => x.id === parts[2] || x.name === parts[2]) : selectedAgent;
          if (!a) { addMessage('No agent selected or id given', tuiColors.yellow); return; }
          if (!onDisableAgent) return;
          addMessage(`Disabling ${a.name}...`, tuiColors.amber);
          onDisableAgent(a.id).then(
            () => { addMessage(`\u2713 Disabled ${a.name}`, tuiColors.green); refreshAll(); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'enable') {
          const a = parts[2] ? sortedAgents.find((x) => x.id === parts[2] || x.name === parts[2]) : selectedAgent;
          if (!a) { addMessage('No agent selected or id given', tuiColors.yellow); return; }
          if (!onEnableAgent) return;
          addMessage(`Enabling ${a.name}...`, tuiColors.amber);
          onEnableAgent(a.id).then(
            () => { addMessage(`\u2713 Enabled ${a.name}`, tuiColors.green); refreshAll(); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'delete' || sub === 'remove') {
          const a = parts[2] ? sortedAgents.find((x) => x.id === parts[2] || x.name === parts[2]) : selectedAgent;
          if (!a) { addMessage('No agent selected or id given', tuiColors.yellow); return; }
          if (a.status === 'running') { addMessage('Cannot delete — agent is running', tuiColors.yellow); return; }
          if (!onDeleteAgent) { addMessage('Agent deletion not available', tuiColors.yellow); return; }
          scheduleDeletion('agent', a.id, a.name);
        } else if (sub === 'autonomous' || sub === 'auto') {
          const a = parts[2] ? sortedAgents.find((x) => x.id === parts[2] || x.name === parts[2]) : selectedAgent;
          if (!a) { addMessage('No agent selected or id given', tuiColors.yellow); return; }
          if (!onToggleAutonomous) { addMessage('Autonomous toggle not available', tuiColors.yellow); return; }
          if (a.autonomous) {
            addMessage(`Disabling autonomous mode for "${a.name}"...`, tuiColors.amber);
            onToggleAutonomous(a.id, false).then(
              () => { addMessage(`${LOOP} ${a.name} autonomous OFF`, tuiColors.cyan); refreshAll(); },
              (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
            );
          } else {
            addMessage(`Enabling autonomous mode for "${a.name}"...`, tuiColors.amber);
            onToggleAutonomous(a.id, true).then(
              () => { addMessage(`${LOOP} ${a.name} autonomous ON`, tuiColors.cyan); refreshAll(); },
              (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
            );
          }
        } else if (sub === 'shop') {
          launchShopWizard();
        } else {
          addMessage('Usage: /agent add|list|disable|enable|delete|autonomous|shop', tuiColors.yellow);
        }
        return;
      }

      // ── /team group ──
      case 'team': {
        const sub = parts[1]?.toLowerCase();
        if (sub === 'create' || sub === 'add') {
          launchTeamWizard();
        } else if (sub === 'list') {
          const teams = liveTeamsRef.current;
          if (teams.length === 0) { addMessage('No teams', tuiColors.dim); }
          else for (const t of teams) {
            addMessage(`  ${t.id}  ${t.status.padEnd(8)} ${t.name} (${t.members.length} members)`, tuiColors.cyan);
          }
        } else if (sub === 'join') {
          if (!onJoinTeam) { addMessage('Join not available', tuiColors.yellow); return; }
          const teamArg = parts[2];
          const agentArg = parts[3] ?? selectedAgent?.id;
          if (!teamArg || !agentArg) { addMessage('Usage: /team join <teamId> [agentId]', tuiColors.yellow); return; }
          addMessage(`Joining team ${teamArg}...`, tuiColors.amber);
          onJoinTeam(teamArg, agentArg).then(
            (t) => { addMessage(`\u2713 Agent joined team "${t.name}"`, tuiColors.green); refreshAll({ includeTeams: true }); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'leave') {
          if (!onLeaveTeam) { addMessage('Leave not available', tuiColors.yellow); return; }
          const teamArg = parts[2];
          const agentArg = parts[3] ?? selectedAgent?.id;
          if (!teamArg || !agentArg) { addMessage('Usage: /team leave <teamId> [agentId]', tuiColors.yellow); return; }
          addMessage(`Leaving team ${teamArg}...`, tuiColors.amber);
          onLeaveTeam(teamArg, agentArg).then(
            (t) => { addMessage(`\u2713 Agent left team "${t.name}"`, tuiColors.green); refreshAll({ includeTeams: true }); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'disband') {
          if (!onDisbandTeam) { addMessage('Disband not available', tuiColors.yellow); return; }
          const teamArg = parts[2];
          if (!teamArg) { addMessage('Usage: /team disband <teamId>', tuiColors.yellow); return; }
          addMessage(`Disbanding team ${teamArg}...`, tuiColors.amber);
          onDisbandTeam(teamArg).then(
            () => { addMessage(`\u2713 Team disbanded`, tuiColors.green); refreshAll({ includeTeams: true }); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'set-lead') {
          if (!onSetTeamLead) { addMessage('Set-lead not available', tuiColors.yellow); return; }
          const teamArg = parts[2];
          const agentArg = parts[3];
          if (!teamArg || !agentArg) { addMessage('Usage: /team set-lead <teamId> <agentId>', tuiColors.yellow); return; }
          addMessage(`Setting lead for team ${teamArg}...`, tuiColors.amber);
          onSetTeamLead(teamArg, agentArg).then(
            (t) => { addMessage(`\u2713 New lead for team "${t.name}"`, tuiColors.green); refreshAll({ includeTeams: true }); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else {
          addMessage('Usage: /team create|list|join|leave|disband|set-lead', tuiColors.yellow);
        }
        return;
      }

      // ── /goal group ──
      case 'goal': {
        const sub = parts[1]?.toLowerCase();
        if (sub === 'add' || sub === 'create') {
          const title = parts.slice(2).join(' ').trim();
          if (!title) {
            const steps = getGoalWizardSteps(liveAgents);
            setWizardConfig({ title: 'New Goal', steps, kind: 'goal' });
            setInputMode('wizard');
            return;
          }
          if (!onCreateGoal) { addMessage('Goal creation not available', tuiColors.yellow); return; }
          addMessage(`Creating goal "${title}"...`, tuiColors.amber);
          onCreateGoal({ title }).then(
            (goal) => { addMessage(`\u2713 Created goal "${goal.title}" (${goal.id})`, tuiColors.green); refreshAll(); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'list') {
          const lines = sortedGoals.map((g) => `  ${g.id}  ${g.status.padEnd(8)} ${g.title}`);
          if (lines.length === 0) addMessage('No goals', tuiColors.dim);
          else for (const line of lines) addMessage(line, tuiColors.cyan);
        } else if (sub === 'show') {
          const g = parts[2] ? sortedGoals.find((x) => x.id === parts[2]) : selectedGoal;
          if (!g) { addMessage('No goal selected or id given', tuiColors.yellow); return; }
          addMessage(`${g.id}  ${g.status}  "${g.title}"`, tuiColors.cyan);
          if (g.description) addMessage(`  ${g.description.slice(0, 100)}`, tuiColors.dim);
        } else if (sub === 'status') {
          const resolved = parts[2] ? sortedGoals.find((x) => x.id === parts[2]) : undefined;
          const g = resolved ?? selectedGoal;
          if (!g) { addMessage('No goal selected or id given', tuiColors.yellow); return; }
          const statusArg: string | undefined = parts[resolved ? 3 : 2];
          if (!statusArg || !(GOAL_STATUSES as readonly string[]).includes(statusArg)) {
            addMessage('Usage: /goal status [id] <active|paused|achieved|abandoned>', tuiColors.yellow);
            return;
          }
          const newStatus = statusArg as GoalStatus;
          if (!onUpdateGoalStatus) { addMessage('Status update not available', tuiColors.yellow); return; }
          addMessage(`Updating goal status to ${newStatus}...`, tuiColors.amber);
          onUpdateGoalStatus(g.id, newStatus).then(
            (goal) => { addMessage(`\u2713 Goal "${goal.title}" → ${newStatus}`, tuiColors.green); refreshAll(); },
            (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
          );
        } else if (sub === 'delete') {
          const g = parts[2] ? sortedGoals.find((x) => x.id === parts[2]) : selectedGoal;
          if (!g) { addMessage('No goal selected or id given', tuiColors.yellow); return; }
          if (!onDeleteGoal) { addMessage('Goal deletion not available', tuiColors.yellow); return; }
          scheduleDeletion('goal', g.id, g.title);
        } else {
          addMessage('Usage: /goal add|list|show|status|delete', tuiColors.yellow);
        }
        return;
      }

      // ── /run, /run-all ──
      case 'run': {
        const idArg = parts[1] ?? selectedTask?.id;
        if (!idArg) { addMessage('No task selected or id given', tuiColors.yellow); return; }
        if (!onRunTask) { addMessage('Run not available', tuiColors.yellow); return; }
        const t = sortedTasks.find((x) => x.id === idArg);
        if (t && !RUNNABLE.has(t.status)) { addMessage(`Cannot run \u2014 status is ${t.status}`, tuiColors.yellow); return; }
        addMessage(`Running ${idArg}...`, tuiColors.amber);
        onRunTask(idArg).then(
          () => { addMessage(`\u2713 Dispatched ${idArg}`, tuiColors.green); refreshAll(); },
          (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
        );
        return;
      }
      case 'run-all': {
        if (!onRunAll) { addMessage('Run-all not available', tuiColors.yellow); return; }
        addMessage('Running all todo tasks...', tuiColors.amber);
        onRunAll().then(
          () => { addMessage('\u2713 Dispatched all todo tasks', tuiColors.green); refreshAll(); },
          (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
        );
        return;
      }

      // ── /watch, /pause ──
      case 'watch': {
        if (watchActive) { addMessage('Watch mode already active', tuiColors.yellow); return; }
        if (!onStartWatch) { addMessage('Watch not available', tuiColors.yellow); return; }
        addMessage('Starting watch mode...', tuiColors.amber);
        onStartWatch().then(
          () => { setWatchActive(true); addMessage('\u2713 Watch mode started', tuiColors.green); },
          (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
        );
        return;
      }
      case 'pause': {
        if (!watchActive) { addMessage('Watch mode not active', tuiColors.yellow); return; }
        if (!onStopWatch) { addMessage('Pause not available', tuiColors.yellow); return; }
        addMessage('Pausing watch mode...', tuiColors.amber);
        onStopWatch().then(
          () => { setWatchActive(false); addMessage('\u2713 Watch mode paused', tuiColors.green); },
          (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
        );
        return;
      }

      // ── /config ──
      case 'config': {
        const sub = parts[1]?.toLowerCase();
        if (sub === 'palette' && parts[2]) {
          const requested = parts[2].toLowerCase();
          if (!isTuiPaletteName(requested)) {
            addMessage(`Unknown palette: ${requested}. Available: ${TUI_PALETTE_NAMES.join(', ')}`, tuiColors.yellow);
            return;
          }
          changePalette(requested);
          addMessage(`Palette: ${requested}`, tuiColors.amber);
        } else if (isConfigSetting(sub)) {
          launchConfigWizard(sub);
        } else if (!sub) {
          addMessage(`Choose a setting: ${CONFIG_SETTINGS.join(', ')}`, tuiColors.cyan);
        } else {
          addMessage(`Unknown setting: ${sub}. Available: ${CONFIG_SETTINGS.join(', ')}`, tuiColors.yellow);
        }
        return;
      }

      // ── /status ──
      case 'status': {
        const running = liveTasks.filter((t) => t.status === 'in_progress').length;
        addMessage(`${mode} · ${running} running  ${liveTasks.length} tasks  ${sortedAgents.length} agents`, tuiColors.cyan);
        return;
      }

      // ── /help ──
      case 'help': {
        for (const [verb, spec] of Object.entries(COMMAND_REGISTRY)) {
          const subs = spec.sub ? ' ' + spec.sub.join('|') : spec.args ? ' ' + spec.args : '';
          addMessage(`  /${verb}${subs}  \u2014 ${spec.help}`, tuiColors.silver, { commandHelp: { verb, description: spec.help } });
        }
        return;
      }

      // ── /quit ──
      case 'quit': {
        exit();
        return;
      }

      // ── /disable, /enable (agent shortcuts) ──
      case 'disable': {
        if (!selectedAgent) { addMessage('No agent selected', tuiColors.yellow); return; }
        if (!onDisableAgent) return;
        addMessage(`Disabling ${selectedAgent.name}...`, tuiColors.amber);
        onDisableAgent(selectedAgent.id).then(
          () => { addMessage(`\u2713 Disabled ${selectedAgent.name}`, tuiColors.green); refreshAll(); },
          (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
        );
        return;
      }
      case 'enable': {
        if (!selectedAgent) { addMessage('No agent selected', tuiColors.yellow); return; }
        if (!onEnableAgent) return;
        addMessage(`Enabling ${selectedAgent.name}...`, tuiColors.amber);
        onEnableAgent(selectedAgent.id).then(
          () => { addMessage(`\u2713 Enabled ${selectedAgent.name}`, tuiColors.green); refreshAll(); },
          (err) => addMessage(`Failed: ${errMsg(err)}`, tuiColors.red),
        );
        return;
      }

      default:
        addMessage(`Unknown: ${cmd}. Type /help for commands`, tuiColors.yellow);
    }
  }, [selectedTask, selectedAgent, sortedTasks, sortedAgents, liveTasks, mode, watchActive,
      onCancelTask, onRetryTask, onAssignTask, onRunAll, onRunTask, onCreateTask,
      onDisableAgent, onEnableAgent, onAddAgent, onApproveTask, onRejectTask, onDeleteTask,
      onJoinTeam, onLeaveTeam, onDisbandTeam, onSetTeamLead,
      onStartWatch, onStopWatch, addMessage, exit, refreshAll, launchTaskWizard, launchAgentWizard, launchTeamWizard, launchConfigWizard, changePalette, defaultAdapter]);

  useInput((input, key) => {
    // ── Help overlay dismiss: any key closes it ──
    if (showHelpOverlay) {
      setShowHelpOverlay(false);
      // ?, Esc, F1 only dismiss — don't pass through
      if (input === '?' || key.escape || input === '\x1bOP') return;
      // Other keys: dismiss AND execute their action (fall through)
    }

    // ── Agent filter picker open: block App keys ──
    if (showAgentPicker || showTypePicker) return;

    // ── Ctrl+S / Cmd+S: open Agent Shop from agent wizard ──
    if ((key.ctrl || key.meta) && input === 's' && inputMode === 'wizard' && wizardConfig?.kind === 'agent') {
      launchShopWizard();
      return;
    }

    // ── Input mode: all keys go to the text buffer ──
    // FormWizard owns Esc (back one step), text editing and confirmation.
    if (inputMode === 'wizard') return;
    if (inputMode !== 'none') {
      if (key.escape) {
        setInputMode('none');
        inputHook.reset('');
        cmdHistory.reset();
        return;
      }
      if (key.return) {
        const value = inputValue.trim();
        if (!value) return;

        if (inputMode === 'new_task') {
          if (!onCreateTask) return;
          setInputMode('none');
          inputHook.reset('');
          addMessage(`Creating "${value}"...`, tuiColors.amber);
          onCreateTask(value).then(
            (task) => {
              addMessage(`\u2713 Created "${task.title}" (${task.id})`, tuiColors.green);
              refreshAll();
            },
            (err) => addMessage(`Failed to create: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
          );
        } else if (inputMode === 'command') {
          // If a suggestion is highlighted, use it instead of raw input
          let cmdToRun = value;
          if (suggestions.length > 0 && suggestions[suggestionIndex]) {
            const sel = suggestions[suggestionIndex];
            const cmdPart = sel.cmd.replace(/\s+\[.*\]$/, '');
            // Only use suggestion if input is a prefix (user hasn't typed something different)
            if (cmdPart.startsWith(value) || value === '/') {
              cmdToRun = cmdPart;
            }
            // If the suggestion has subcommands and no subcommand is chosen yet,
            // fill input and show sub-suggestions instead of executing
            if (sel.subs && !cmdPart.includes(' ')) {
              inputHook.setValue(cmdPart + ' ');
              setSuggestionIndex(0);
              return;
            }
          }
          setInputMode('none');
          inputHook.reset('');
          setSuggestionIndex(0);
          cmdHistory.push(cmdToRun);
          executeCommand(cmdToRun);
        }
        return;
      }
      // Tab: fill from suggestion or ghost completion (command mode only)
      if (key.tab && inputMode === 'command') {
        if (suggestions.length > 0) {
          const sel = suggestions[suggestionIndex];
          if (sel) {
            const cmdPart = sel.cmd.replace(/\s+\[.*\]$/, '');
            inputHook.setValue(cmdPart + (sel.subs ? ' ' : ''));
            setSuggestionIndex(0);
          }
        } else {
          const suffix = resolveCompletion(inputValue);
          if (suffix) inputHook.setValue(inputValue + suffix);
        }
        return;
      }
      // ↑↓: navigate suggestions when visible, otherwise history
      if (key.upArrow && inputMode === 'command') {
        if (suggestions.length > 0) {
          setSuggestionIndex((i) => Math.max(0, i - 1));
        } else {
          const prev = cmdHistory.prev();
          if (prev !== null) inputHook.setValue(prev);
        }
        return;
      }
      if (key.downArrow && inputMode === 'command') {
        if (suggestions.length > 0) {
          setSuggestionIndex((i) => Math.min(suggestions.length - 1, i + 1));
        } else {
          const next = cmdHistory.next();
          inputHook.setValue(next ?? '');
        }
        return;
      }
      // Delegate text editing to unified handler (grapheme-aware cursor + undo)
      const consumed = inputHook.handleInput(input, key);
      if (consumed) {
        setSuggestionIndex(0);
      }
      return;
    }

    // ── Normal mode ──

    // Quit
    if (input.toLowerCase() === 'q') {
      exit();
      return;
    }

    // Escape: close detail panel or deselect (never quit — use Q to quit)
    if (key.escape) {
      if (detailOpen) {
        setDetailOpen(false);
        setGoalDetailScroll(0);
        return;
      }
      if (activityMaximized) {
        setActivityMaximized(false);
        return;
      }
      if (activeView === 'logs' && logSelectedIndex >= 0) {
        // Return to tail mode
        setLogSelectedIndex(-1);

        return;
      }
      return;
    }

    const setMaximized = detailOpen ? setIsDetailMaximized : setActivityMaximized;
    // +/- adjust the column split, or the row split in a narrow terminal.
    if ((input === '+' || input === '=') && activeView !== 'logs') {
      if (maximized) {
        setMaximized(false);
        setSplitOffset(Math.floor(minSplitOffset / 2)); // start with large detail
      } else {
        setSplitOffset((o) => Math.max(minSplitOffset, o - 3));
      }
      return;
    }
    // -: shrink detail panel (expand list by 3 rows)
    if (input === '-' && activeView !== 'logs') {
      if (maximized) {
        setMaximized(false);
        setSplitOffset(Math.floor(maxSplitOffset / 2)); // start with large list
      } else {
        setSplitOffset((o) => Math.min(maxSplitOffset, o + 3));
      }
      return;
    }
    // M (shift+m): toggle fullscreen detail panel
    if (input === 'M' && activeView !== 'logs') {
      setMaximized((v) => !v);
      return;
    }

    // ?: toggle help overlay
    if (input === '?') {
      setShowHelpOverlay(true);
      return;
    }

    // F1 (escape sequence \x1bOP): toggle help overlay
    if (input === '\x1bOP') {
      setShowHelpOverlay(true);
      return;
    }

    // /: command bar (from any view, when not in detail)
    if (input === '/' && !detailOpen) {
      setInputMode('command');
      inputHook.setValue('/');
      setSuggestionIndex(0);
      return;
    }

    // a: open agent filter picker in Logs view (US-9.9)
    if ((input === 'a' || input === 'A') && activeView === 'logs' && !detailOpen && !showAgentPicker && !showTypePicker) {
      setShowAgentPicker(true);
      return;
    }

    // f: open type filter picker popup in Logs view
    if (input === 'f' && activeView === 'logs' && !detailOpen && !showAgentPicker && !showTypePicker) {
      setShowTypePicker(true);
      return;
    }

    // F (uppercase): quick cycle type filter presets (backward compat)
    if (input === 'F' && activeView === 'logs' && !detailOpen && !showAgentPicker && !showTypePicker) {
      setLogTypeFilter((prev) => new Set(cyclePreset(prev).types));
      setLogSelectedIndex(-1);
      return;
    }

    // Z or Ctrl+Z: undo last pending deletion
    if ((input === 'z' || input === 'Z') && pendingDeletions.length > 0) {
      undoLastDeletion();
      return;
    }

    // F: cycle activity feed filter on tasks/agents views
    if ((input === 'f' || input === 'F') && (activeView === 'tasks' || activeView === 'agents' || activeView === 'goals') && !detailOpen) {
      setActivityFilter((prev) => {
        const next = cyclePreset(prev);
        onSaveActivityFilter?.(next.label);
        return new Set(next.types);
      });
      return;
    }

    // N: new task wizard (only in tasks view, not in detail mode)
    if ((input === 'n' || input === 'N') && activeView === 'tasks' && !detailOpen && onCreateTask) {
      launchTaskWizard();
      return;
    }

    // N: new agent wizard (only in agents view, not in detail mode)
    if ((input === 'n' || input === 'N') && activeView === 'agents' && !detailOpen && onAddAgent) {
      launchAgentWizard();
      return;
    }

    // N: new goal wizard (only in goals view)
    if ((input === 'n' || input === 'N') && activeView === 'goals' && !detailOpen && onCreateGoal) {
      const steps = getGoalWizardSteps(liveAgents);
      setWizardConfig({ title: 'New Goal', steps, kind: 'goal' });
      setInputMode('wizard');
      return;
    }

    // E: edit selected goal
    if ((input === 'e' || input === 'E') && activeView === 'goals' && selectedGoal && onUpdateGoal) {
      const steps = getEditGoalWizardSteps(selectedGoal, liveAgents);
      setWizardConfig({ title: `Edit Goal: ${selectedGoal.title}`, steps, kind: 'edit_goal', targetId: selectedGoal.id });
      setInputMode('wizard');
      return;
    }

    // D: soft-delete selected goal (with undo)
    if ((input === 'd' || input === 'D') && activeView === 'goals' && selectedGoal && onDeleteGoal) {
      scheduleDeletion('goal', selectedGoal.id, selectedGoal.title);
      return;
    }

    // C: mark goal as achieved (force: cancel cancellable pending tasks)
    if ((input === 'c' || input === 'C') && activeView === 'goals' && selectedGoal && onUpdateGoalStatus) {
      if (selectedGoal.status === 'active' || selectedGoal.status === 'paused') {
        addMessage(`Marking goal "${selectedGoal.title}" as achieved (pending tasks will be cancelled)...`, tuiColors.amber);
        onUpdateGoalStatus(selectedGoal.id, 'achieved', { force: true }).then(
          () => { addMessage(`\u2713 Goal "${selectedGoal.title}" achieved`, tuiColors.green); refreshAll(); },
          (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
        );
      }
      return;
    }

    // X: abandon goal
    if ((input === 'x' || input === 'X') && activeView === 'goals' && selectedGoal && onUpdateGoalStatus) {
      if (selectedGoal.status === 'active' || selectedGoal.status === 'paused') {
        addMessage(`Abandoning goal "${selectedGoal.title}"...`, tuiColors.amber);
        onUpdateGoalStatus(selectedGoal.id, 'abandoned').then(
          () => { addMessage(`\u2713 Goal "${selectedGoal.title}" abandoned`, tuiColors.dim); refreshAll(); },
          (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
        );
      }
      return;
    }

    // P: pause/resume goal
    if ((input === 'p' || input === 'P') && activeView === 'goals' && selectedGoal && onUpdateGoalStatus) {
      const newStatus = selectedGoal.status === 'paused' ? 'active' : 'paused';
      if (selectedGoal.status === 'active' || selectedGoal.status === 'paused') {
        onUpdateGoalStatus(selectedGoal.id, newStatus).then(
          () => { addMessage(`Goal "${selectedGoal.title}" ${newStatus}`, tuiColors.cyan); refreshAll(); },
          (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
        );
      }
      return;
    }

    // A: approve selected task in review (tasks view only, before view switch)
    if ((input === 'a' || input === 'A') && activeView === 'tasks' && selectedTask?.status === 'review' && onApproveTask) {
      addMessage(`Approving "${selectedTask.title}"...`, tuiColors.amber);
      onApproveTask(selectedTask.id).then(
        () => { addMessage(`\u2713 Approved "${selectedTask.title}"`, tuiColors.green); refreshAll(); },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
      return;
    }

    // X: reject selected task in review (tasks view only)
    if ((input === 'x' || input === 'X') && activeView === 'tasks' && selectedTask?.status === 'review' && onRejectTask) {
      addMessage(`Rejecting "${selectedTask.title}"...`, tuiColors.amber);
      onRejectTask(selectedTask.id).then(
        () => { addMessage(`\u2713 Rejected "${selectedTask.title}" \u2192 todo`, tuiColors.green); refreshAll(); },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
      return;
    }

    // C: cancel selected task (running or non-terminal)
    if ((input === 'c' || input === 'C') && activeView === 'tasks' && selectedTask && onCancelTask) {
      if (selectedTask.status === 'done' || selectedTask.status === 'failed' || selectedTask.status === 'cancelled') {
        addMessage(`Cannot cancel — status is ${selectedTask.status}`, tuiColors.yellow);
        return;
      }
      addMessage(`Cancelling "${selectedTask.title}"...`, tuiColors.amber);
      onCancelTask(selectedTask.id).then(
        () => { addMessage(`\u2713 Cancelled "${selectedTask.title}"`, tuiColors.green); refreshAll(); },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
      return;
    }

    // E: edit selected task or agent
    if ((input === 'e' || input === 'E') && activeView === 'tasks' && selectedTask && onUpdateTask) {
      launchEditTaskWizard(selectedTask);
      return;
    }
    if ((input === 'e' || input === 'E') && activeView === 'agents' && selectedAgent && onUpdateAgent) {
      launchEditAgentWizard(selectedAgent);
      return;
    }

    // S: toggle "Show All" tasks in tasks view
    if ((input === 's' || input === 'S') && activeView === 'tasks') {
      setShowAllTasks((v) => !v);
      setTaskSelectedIndex(0);

      return;
    }

    // G: toggle group-by-goal in tasks view
    if ((input === 'g' || input === 'G') && activeView === 'tasks' && !detailOpen) {
      setGroupByGoal((v) => !v);
      setTaskSelectedIndex(0);

      return;
    }

    // S: force-stop a running agent (kill process + clean state)
    if ((input === 's' || input === 'S') && activeView === 'agents' && selectedAgent && onForceStopAgent) {
      const isActuallyRunning = Object.values(liveState.running).some((e) => e.agent_id === selectedAgent.id);
      if (!isActuallyRunning && selectedAgent.status !== 'running') {
        addMessage(`Agent "${selectedAgent.name}" is not running`, tuiColors.yellow);
        return;
      }
      addMessage(`Force-stopping agent "${selectedAgent.name}"...`, tuiColors.amber);
      onForceStopAgent(selectedAgent.id).then(
        () => { addMessage(`\u2713 Stopped agent "${selectedAgent.name}"`, tuiColors.green); refreshAll(); },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
      return;
    }

    // D: soft-delete selected task (with undo) — not running
    if ((input === 'd' || input === 'D') && activeView === 'tasks' && selectedTask && selectedTask.status !== 'in_progress' && onDeleteTask) {
      scheduleDeletion('task', selectedTask.id, selectedTask.title);
      return;
    }
    // D: soft-delete selected agent (with undo) — force-stop if running
    if ((input === 'd' || input === 'D') && activeView === 'agents' && selectedAgent && onDeleteAgent) {
      const isActuallyRunning = Object.values(liveState.running).some((e) => e.agent_id === selectedAgent.id);
      if (isActuallyRunning && !onForceStopAgent) {
        addMessage(`Cannot delete \u2014 agent "${selectedAgent.name}" is running. Press S to stop first.`, tuiColors.yellow);
        return;
      }
      scheduleDeletion('agent', selectedAgent.id, selectedAgent.name, { needsForceStop: isActuallyRunning });
      return;
    }

    // U: toggle autonomous mode on selected agent (agents view)
    if ((input === 'u' || input === 'U') && activeView === 'agents' && selectedAgent && onToggleAutonomous) {
      const newAuto = !selectedAgent.autonomous;
      addMessage(`${newAuto ? 'Enabling' : 'Disabling'} autonomous mode for "${selectedAgent.name}"...`, tuiColors.amber);
      onToggleAutonomous(selectedAgent.id, newAuto).then(
        () => { addMessage(`${LOOP} ${selectedAgent.name} autonomous ${newAuto ? 'ON' : 'OFF'}`, tuiColors.cyan); refreshAll(); },
        (err) => addMessage(`Failed: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
      return;
    }

    // View switching: T/A/L keys (only when detail panel is closed)
    if (!detailOpen) {
      if (input === 'g' || input === 'G') { setActiveView('goals'); return; }
      if (input === 't' || input === 'T') { setActiveView('tasks'); return; }
      if (input === 'a' || input === 'A') { setActiveView('agents'); return; }
      if (input === 'l' || input === 'L') { setActiveView('logs'); return; }
    }

    // Tab / ←→: cycle views (when not in detail)
    if (!detailOpen) {
      const viewOrder = TABS.map((t) => t.id);
      const idx = viewOrder.indexOf(activeView);
      if (key.tab || key.rightArrow) {
        setActiveView(viewOrder[(idx + 1) % viewOrder.length]!);
        return;
      }
      if (key.leftArrow) {
        setActiveView(viewOrder[(idx + viewOrder.length - 1) % viewOrder.length]!);
        return;
      }
    }

    // Enter: toggle detail panel OR open add input
    if (key.return) {
      // Enter on "Show All" row → toggle show all
      const showAllRowIdx = hiddenTaskCount > 0 ? visibleTasks.length : -1;
      if (activeView === 'tasks' && taskSelectedIndex === showAllRowIdx) {
        setShowAllTasks((v) => !v);
        setTaskSelectedIndex(0);

        return;
      }
      // Enter on "+ add task..." row → open task wizard
      const addRowIdx = visibleTasks.length + (hiddenTaskCount > 0 ? 1 : 0);
      if (activeView === 'tasks' && taskSelectedIndex === addRowIdx && onCreateTask) {
        launchTaskWizard();
        return;
      }
      // Enter on "+ add goal..." row → open goal wizard
      if (activeView === 'goals' && goalSelectedIndex === sortedGoals.length && onCreateGoal) {
        const steps = getGoalWizardSteps(liveAgents);
        setWizardConfig({ title: 'New Goal', steps, kind: 'goal' });
        setInputMode('wizard');
        return;
      }
      // Enter on "+ add agent..." row → open agent wizard
      if (activeView === 'agents' && agentSelectedIndex === sortedAgents.length && onAddAgent) {
        launchAgentWizard();
        return;
      }
      if (activeView === 'goals' && selectedGoal) {
        setDetailOpen((prev) => !prev);
        setGoalDetailScroll(0);
        return;
      }
      if (activeView === 'tasks' && selectedTask) {
        setDetailOpen((prev) => !prev);
        return;
      }
      if (activeView === 'agents' && selectedAgent) {
        setDetailOpen((prev) => !prev);
        return;
      }
      if (activeView === 'logs' && logs.length) {
        if (logSelectedIndex < 0) setLogSelectedIndex(logs.length - 1);
        setDetailOpen((prev) => !prev);
        return;
      }
    }

    // R: run selected task (only in tasks view)
    if ((input === 'r' || input === 'R') && activeView === 'tasks' && selectedTask && onRunTask) {
      if (!RUNNABLE.has(selectedTask.status)) {
        addMessage(`Cannot run "${selectedTask.title}" \u2014 status is ${selectedTask.status}`, tuiColors.yellow);
        return;
      }
      addMessage(`Running "${selectedTask.title}"...`, tuiColors.green);
      onRunTask(selectedTask.id).then(
        () => { addMessage(`Dispatched "${selectedTask.title}"`, tuiColors.green); refreshAll(); },
        (err) => addMessage(`Failed to run: ${err instanceof Error ? err.message : String(err)}`, tuiColors.red),
      );
      return;
    }

    const delta = key.upArrow || input === 'k' ? -1 : key.downArrow || input === 'j' ? 1 : 0;
    if (!delta) return;
    const move = (length: number) => (index: number) => Math.max(0, Math.min(length - 1, index + delta));
    if (activeView === 'goals' && detailOpen) setGoalDetailScroll(i => Math.max(0, i + delta));
    else if (activeView === 'goals') setGoalSelectedIndex(move(sortedGoals.length + Number(!!onCreateGoal)));
    else if (activeView === 'tasks') setTaskSelectedIndex(move(visibleTasks.length + Number(!!onCreateTask) + Number(hiddenTaskCount > 0)));
    else if (activeView === 'agents') setAgentSelectedIndex(move(sortedAgents.length + Number(!!onAddAgent)));
    else setLogSelectedIndex(i => {
      if (i === -1) return delta < 0 ? logs.length - 1 : -1;
      return i + delta >= logs.length ? -1 : Math.max(0, i + delta);
    });
  });

  const inInput = inputMode !== 'none';
  const selectedLog = logSelectedIndex >= 0 ? logs[logSelectedIndex] : logs.at(-1);
  const detailResizeHint = isDetailMaximized ? '+/- exit max'
    : wide && inner - gutter - (baseList + splitOffset) < 30 ? '+/- · M max' : '+/- resize \u2502 M max';
  const showTaskDetail = !inInput && detailOpen && activeView === 'tasks' && selectedTask;
  const showAgentDetail = !inInput && detailOpen && activeView === 'agents' && selectedAgent;
  const showGoalDetail = !inInput && detailOpen && activeView === 'goals' && selectedGoal;
  const showLogDetail = !inInput && detailOpen && activeView === 'logs' && selectedLog;

  // Only collect related events when the matching detail is visible.
  const detailTaskId = showTaskDetail ? selectedTask.id : undefined;
  const detailAgentId = showAgentDetail ? selectedAgent.id : undefined;
  const relatedEvents = useMemo(() => {
    if (detailTaskId) return messages.filter(m => m.taskId === detailTaskId);
    if (detailAgentId) return messages.filter(m => m.agentId === detailAgentId);
    return [];
  }, [messages, detailTaskId, detailAgentId]);

  const canRun = !inInput && activeView === 'tasks' && selectedTask && RUNNABLE.has(selectedTask.status) && !!onRunTask;
  const canNew = !inInput && !detailOpen && (
    (activeView === 'goals' && !!onCreateGoal) ||
    (activeView === 'tasks' && !!onCreateTask) ||
    (activeView === 'agents' && !!onAddAgent)
  );
  const canApprove = !inInput && activeView === 'tasks' && selectedTask?.status === 'review' && !!onApproveTask;
  const canReject = !inInput && activeView === 'tasks' && selectedTask?.status === 'review' && !!onRejectTask;
  const agentActuallyRunning = selectedAgent ? Object.values(liveState.running).some((e) => e.agent_id === selectedAgent.id) : false;
  const canDelete = !inInput && (
    (activeView === 'goals' && selectedGoal && !!onDeleteGoal) ||
    (activeView === 'tasks' && selectedTask && selectedTask.status !== 'in_progress' && !!onDeleteTask) ||
    (activeView === 'agents' && selectedAgent && !!onDeleteAgent)
  );
  const canEdit = !inInput && !detailOpen && (
    (activeView === 'goals' && !!selectedGoal && !!onUpdateGoal) ||
    (activeView === 'tasks' && !!selectedTask && !!onUpdateTask) ||
    (activeView === 'agents' && !!selectedAgent && !!onUpdateAgent)
  );
  const canForceStop = !inInput && activeView === 'agents' && selectedAgent &&
    (agentActuallyRunning || selectedAgent.status === 'running') && !!onForceStopAgent;
  const canToggleAuto = !inInput && activeView === 'agents' && !!selectedAgent && !!onToggleAutonomous;
  const canPause = !inInput && activeView === 'goals' && !!selectedGoal &&
    (selectedGoal.status === 'active' || selectedGoal.status === 'paused') && !!onUpdateGoalStatus;
  const canUndo = !inInput && pendingDeletions.length > 0;

  const showSuggestions = inputMode === 'command' && suggestions.length > 0;
  const isPasteCapable = wizardConfig?.kind === 'task' || wizardConfig?.kind === 'edit_task';

  // On wide terminals the same panel hosts activity, details and input.
  // Leave the entire row available to the editor on small terminals.
  const picker = showAgentPicker || showTypePicker;
  const fullscreen = (maximized && activeView !== 'logs')
    || (picker && W < 100) || (inputMode === 'wizard' && W < 110)
    || (W < 80 && (inInput || detailOpen));
  const split = wide && !fullscreen;
  const panelMin = picker ? 55 : inputMode === 'wizard' ? 61 : inputMode === 'command' ? 40 : 27;
  const adjustedList = baseList + (activeView === 'logs' ? 0 : splitOffset);
  const listW = split ? Math.max(30, Math.min(inner - gutter - panelMin, adjustedList)) : inner;
  const panelW = split ? inner - listW - gutter : inner;
  const mainH = fullscreen ? 0 : split ? contentH : Math.max(3, Math.min(contentH - 4, adjustedList));
  const panelH = fullscreen || split ? contentH : Math.max(1, contentH - mainH);
  const feedH = Math.max(1, panelH - 1);
  const nudge = activeView === 'tasks' && (onboardingStep === 'task_created' || onboardingStep === 'run_started');
  const firstDone = activeView === 'tasks' && onboardingStep === 'completed';
  const noticeH = nudge ? 4 : firstDone ? 8 : 0;
  const itemCount = activeView === 'goals' ? sortedGoals.length : activeView === 'tasks' ? visibleTasks.length
    : activeView === 'agents' ? sortedAgents.length : logs.length;
  const position = activeView === 'goals' ? goalSelectedIndex : activeView === 'tasks' ? taskSelectedIndex
    : activeView === 'agents' ? agentSelectedIndex : logSelectedIndex;
  const side = { width: panelW, height: feedH };
  const maps = { agentNameMap, agentColorMap };
  const byGoal = groupByGoal && goalMap.size > 0;
  const logFilter = logPreset?.label ?? logTypeFilter.size + ' types';
  const goalTitles = { active: 'green', paused: 'yellow', achieved: 'amber', abandoned: 'silver' } as const;

  const list = activeView === 'tasks' ? (
    onboardingStep === 'welcome' && !visibleTasks.length ? <WelcomeScreen width={listW} height={mainH} /> :
    <StudioList items={visibleTasks} selected={taskSelectedIndex} height={Math.max(1, mainH - noticeH)} width={listW}
      add={onCreateTask ? 'task' : undefined} hidden={hiddenTaskCount} expanded={showAllTasks && overview.canExpand}
      group={t => byGoal ? t.goalId && goalMap.has(t.goalId) ? t.goalId : '' : overview.sectionFor(t).title}
      heading={(id, task, total, shown) => {
        if (byGoal) {
          const goal = goalMap.get(id);
          const linked = tasksByGoalMap.get(id) ?? [];
          return goal ? <GoalSectionRow width={listW} goalTitle={goal.title} taskCount={linked.length}
            doneCount={linked.filter(t => t.status === 'done').length} />
            : <UngroupedSectionRow width={listW} taskCount={total} />;
        }
        const section = overview.sectionFor(task);
        return <SectionBar title={id} color={tuiColors[section.color]} background={tuiColors[section.background]}
          count={sectionCount(shown, section.count)} />;
      }}
      row={(task, selected) => <TaskRow task={task} selected={selected} width={listW} agentNameMap={agentNameMap}
        startedAt={liveState.running[task.id]?.started_at} goalMap={byGoal ? undefined : goalMap} />} />
  ) : activeView === 'agents' ? (
    <StudioList items={sortedAgents} selected={agentSelectedIndex} width={listW} height={mainH}
      add={onAddAgent ? 'agent' : undefined} group={agent => agentTeamMap.get(agent.id) ?? ''}
      heading={(team, _, total, shown) => {
        const index = teamNames.indexOf(team);
        return <SectionBar title={team.toUpperCase() || (activeTeamCount ? 'UNASSIGNED' : 'AGENTS')}
          color={index < 0 ? tuiColors.silver : [tuiColors.green, tuiColors.pink, tuiColors.amber][index % 3]!}
          background={index < 0 ? tuiColors.neutralBg : [tuiColors.successBg, tuiColors.errorBg, tuiColors.accentBg][index % 3]!}
          count={sectionCount(shown, total)} />;
      }}
      row={(agent, selected) => {
        const job = runningByAgent.get(agent.id);
        return <AgentRow agent={agent} selected={selected} width={listW} runningEntry={job}
          currentTaskTitle={taskTitleMap.get(job?.task_id ?? agent.current_task ?? '')} isLead={teamLeadSet.has(agent.id)} />;
      }} />
  ) : activeView === 'goals' ? (
    <StudioList items={sortedGoals} selected={goalSelectedIndex} width={listW} height={mainH}
      add={onCreateGoal ? 'goal' : undefined} group={g => g.status}
      heading={(id, g, total, shown) => <SectionBar title={id.toUpperCase()} color={tuiColors[goalTitles[g.status]]}
        background={g.status === 'active' ? tuiColors.successBg : g.status === 'paused' ? tuiColors.warnBg : tuiColors.accentBg}
        count={sectionCount(shown, total)} />}
      row={(goal, selected) => <GoalRow goal={goal} selected={selected} width={listW} agentNameMap={agentNameMap} tasksByGoal={tasksByGoalMap.get(goal.id)} />} />
  ) : (
    <LogList messages={logs} total={messages.length} selected={logSelectedIndex} filter={logFilter}
      selectedAgents={logAgentFilter} height={mainH} width={listW} {...maps} />
  );

  const panel = showAgentPicker ? (
    <LogsFilterPicker agents={sortedAgents} selected={logAgentFilter} msgCounts={agentMsgCounts} colorMap={agentColorMap}
      maxHeight={panelH} onConfirm={sel => { setLogAgentFilter(sel); setLogSelectedIndex(-1); setShowAgentPicker(false); }}
      onCancel={() => setShowAgentPicker(false)} />
  ) : showTypePicker ? (
    <LogsTypeFilterPicker selected={logTypeFilter} typeCounts={typeMsgCounts}
      onConfirm={sel => { setLogTypeFilter(sel as Set<MsgType>); setLogSelectedIndex(-1); setShowTypePicker(false); }}
      onCancel={() => setShowTypePicker(false)} />
  ) : inputMode === 'wizard' && wizardConfig ? (
    <FormWizard key={wizardConfig.kind + '-' + wizardConfig.title} title={wizardConfig.title} steps={wizardConfig.steps}
      onComplete={handleWizardComplete} onCancel={handleWizardCancel} width={panelW} height={panelH}
      onPasteImage={isPasteCapable ? handlePasteImage : undefined}
      onSuggestionSelected={wizardConfig.kind === 'agent' ? handleSuggestionSelected : undefined}
      footerExtra={pendingAttachments.length > 0 && isPasteCapable ? '📎' + pendingAttachments.length : undefined} />
  ) : inInput ? (
    <>
      <PanelHeading title={inputMode === 'command' ? 'COMMANDS' : 'NEW TASK'} hint="Esc close" />
      <Box height={1} backgroundColor={tuiColors.neutralBg}>
        <UnifiedTextInput cursor={inputHook.cursor} prefix="" width={panelW} ghost={resolveCompletion(inputValue) ?? undefined} />
      </Box>
      <SuggestionsPanel suggestions={suggestions} selectedIndex={suggestionIndex} width={panelW} height={Math.max(1, feedH - 1)} />
    </>
  ) : showTaskDetail ? (
    <>
      <PanelHeading title="DETAIL" hint={detailResizeHint} />
      <DetailPanel task={selectedTask} {...side} {...maps} taskLogs={relatedEvents} taskTitleMap={taskTitleMap}
        running={liveState.running[selectedTask.id]} goal={goalMap.get(selectedTask.goalId ?? '')} />
    </>
  ) : showGoalDetail ? (
    <>
      <PanelHeading title="GOAL:" hint={detailResizeHint} />
      <GoalDetailPanel goal={selectedGoal} {...side} agentNameMap={agentNameMap} tasks={selectedGoalTasks}
        progressReport={goalProgressReport} scrollOffset={goalDetailScroll} onClampScroll={setGoalDetailScroll} />
    </>
  ) : showAgentDetail ? (
    <>
      <PanelHeading title="AGENT" hint={detailResizeHint} />
      <AgentDetailPanel agent={selectedAgent} {...side} {...maps} events={relatedEvents} running={runningByAgent.get(selectedAgent.id)}
        taskTitle={taskTitleMap.get(runningByAgent.get(selectedAgent.id)?.task_id ?? selectedAgent.current_task ?? '')}
        teamName={agentTeamMap.get(selectedAgent.id)} />
    </>
  ) : activeView === 'logs' ? (
    selectedLog && <EventPanel width={panelW} height={panelH} messages={logs} message={selectedLog}
      detail={!!showLogDetail} taskTitleMap={taskTitleMap} {...maps} />
  ) : messages.length || itemCount ? (
    <>
      <PanelHeading title="ACTIVITY" hint={'F:' + activityFilterLabel.toUpperCase() + ' · ' + activityFilteredMessages.length + '/' + messages.length} />
      {messages.length ? <ActivityFeed messages={activityFilteredMessages} height={Math.max(1, feedH - 1)} width={panelW} {...maps} />
        : <Text color={tuiColors.silver}>Waiting for activity</Text>}
      <Box flexGrow={1} />
      <Box justifyContent="space-between"><Text color={tuiColors.amber}>L actions ›</Text><Text color={tuiColors.silver}>UTC</Text></Box>
    </>
  ) : (
    <OnboardingBox width={panelW} count={itemCount}
      config={activeView === 'goals' ? ONBOARDING_GOALS : activeView === 'agents' ? ONBOARDING_AGENTS : ONBOARDING_TASKS} />
  );

  return (
    <TuiPaletteContext.Provider value={palette}>
      <Box flexDirection="column" width={W} height={H} backgroundColor={tuiColors.canvas} overflow="hidden">
      <Box flexDirection="column" width={W} height={headerH} paddingX={pad} paddingTop={roomy ? 1 : 0} flexShrink={0}>
        <Header projectName={projectName} activeView={activeView} mode={mode} stats={headerStats} tokens={headerTokens}
          uptime={uptime} width={inner} roomy={roomy} version={version} latestVersion={latestVersion} updateInstalled={updateInstalled}
          taskBadge={hiddenTaskCount > 0 ? sortedTasks.length : undefined}
          flashTab={flashTab?.tab} flashColor={flashTab?.color} onFlashComplete={flashTab ? () => setFlashTab(undefined) : undefined} />
      </Box>
      <Box width={W} height={contentH} flexShrink={0} overflow="hidden" paddingX={pad} flexDirection={split ? 'row' : 'column'}>
        {showHelpOverlay ? <HelpOverlay width={inner} height={contentH} /> : <>
          {!fullscreen && <Box flexDirection="column" width={listW} height={mainH} overflow="hidden">
            {list}
            {nudge && <OnboardingNudge step={onboardingStep} width={listW} />}
            {firstDone && <OnboardingToast width={listW} />}
          </Box>}
          {split && <Box width={gutter} justifyContent="center">
            <Text color={tuiColors.rule}>{Array(contentH).fill('│').join('\n')}</Text>
          </Box>}
          <Box key="panel" flexDirection="column" width={panelW} height={panelH} overflow="hidden">
            {panel}
          </Box>
        </>}
      </Box>
      <Box paddingX={pad} height={1} flexShrink={0}><Text color={tuiColors.rule}>{lightRule(inner)}</Text></Box>

      {/* Toast notifications — task completion events */}
      <ToastBanner toasts={toasts} onDismiss={handleDismissToast} />

      {/* Undo banner — shows pending deletions with countdown */}
      {pendingDeletions.length > 0 && (
        <UndoBanner deletions={pendingDeletions.slice(-undoRows)} width={W} />
      )}

      {/* Command bar */}
      <CommandBar
        mode={inputMode === 'command' ? 'command' : 'navigate'}
        editorInPanel
        maximized={maximized && activeView !== 'logs'}
        position={position}
        grouped={groupByGoal}
        inPanel={showHelpOverlay || showAgentPicker || showTypePicker || inputMode === 'wizard'}
        value={inputMode === 'command' ? inputValue : ''}
        completion={inputMode === 'command' ? resolveCompletion(inputValue) : null}
        activeView={activeView}
        canRun={!!canRun}
        canNew={!!canNew}
        canApprove={!!canApprove}
        canReject={!!canReject}
        canCancel={activeView === 'tasks' && !!selectedTask && selectedTask.status === 'in_progress' && !!onCancelTask}
        canDelete={!!canDelete}
        canUndo={!!canUndo}
        canEdit={!!canEdit}
        canForceStop={!!canForceStop}
        canToggleAuto={!!canToggleAuto}
        autoActive={selectedAgent?.autonomous}
        canPause={!!canPause}
        isPaused={selectedGoal?.status === 'paused'}
        hasDetail={!!(showTaskDetail || showAgentDetail || showGoalDetail || showLogDetail)}
        itemCount={itemCount}
        itemLabel={activeView === 'goals' ? 'goals' : activeView === 'tasks' ? 'tasks' : activeView === 'agents' ? 'agents' : 'events'}
        width={W}
        hasSuggestions={showSuggestions}
        onboardingCompleted={initialState.onboardingCompleted}
      />
      </Box>
    </TuiPaletteContext.Provider>
  );
}

/* ── Undo Banner ─────────────────────────────────────── */

/** Shows pending deletions with live countdown. Re-renders every 1s for countdown. */
const UndoBanner = React.memo(function UndoBanner({ deletions, width }: { deletions: PendingDeletion[]; width: number }) {
  // 1s tick for countdown display (seconds precision — no need for 120ms animation tick)
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const now = Date.now();

  return (
    <Box flexDirection="column" width={width}>
      {deletions.map((d) => {
        const remaining = Math.max(0, Math.ceil((d.expiresAt - now) / 1000));
        const barWidth = Math.max(0, width - 4);
        const label = d.entityType === 'task' ? 'Task' : d.entityType === 'agent' ? 'Agent' : 'Goal';
        const nameMax = Math.max(10, barWidth - label.length - 30);
        const name = d.entityName.length > nameMax ? d.entityName.slice(0, nameMax - 1) + '\u2026' : d.entityName;

        return (
          <Box key={d.key} paddingX={2}>
            <Text color={tuiColors.yellow}>
              {'\u2717 '}
              <Text bold>{label}</Text>
              {` "${name}" \u2014 `}
              <Text color={tuiColors.amber} bold>{remaining}s</Text>
              <Text color={tuiColors.dim}>{' \u2502 '}</Text>
              <Text color={tuiColors.gray} bold>Z</Text>
              <Text color={tuiColors.dim}> undo</Text>
            </Text>
          </Box>
        );
      })}
    </Box>
  );
});

/* ── Helpers ──────────────────────────────────────────── */

/* ── Suggestions Panel ────────────────────────────────── */

function SuggestionsPanel({ suggestions, selectedIndex, height, width }: {
  suggestions: Suggestion[];
  selectedIndex: number;
  height: number;
  width: number;
}) {
  const start = Math.max(0, selectedIndex - height + 1);
  return (
    <Box flexDirection="column">
      {suggestions.slice(start, start + height).map((s, i) => {
        const active = start + i === selectedIndex;
        const color = active ? tuiColors.solidText : undefined;
        return (
          <Box key={s.cmd} width={width} height={1} justifyContent="space-between" backgroundColor={active ? tuiColors.amber : undefined}>
            <Box flexShrink={0}><Text bold={active} color={color ?? tuiColors.white}>{active ? '▸ ' : '  '}{s.cmd}</Text></Box>
            <Text wrap="truncate" color={color ?? tuiColors.silver}> {s.desc}</Text>
          </Box>
        );
      })}
    </Box>
  );
}

function formatToolInput(name: string, input: unknown): string {
  if (!input || typeof input !== 'object') return '';
  const inp = input as Record<string, unknown>;

  // File-based tools: show basename
  if (inp.file_path && typeof inp.file_path === 'string') {
    const parts = inp.file_path.split('/');
    return parts.slice(-2).join('/');
  }
  // Bash: show command snippet
  if (inp.command && typeof inp.command === 'string') {
    return (inp.command as string).slice(0, 60);
  }
  // Grep/search: show pattern
  if (inp.pattern && typeof inp.pattern === 'string') {
    return `"${(inp.pattern as string).slice(0, 40)}"`;
  }
  // Glob: show pattern
  if (inp.glob && typeof inp.glob === 'string') {
    return (inp.glob as string).slice(0, 40);
  }
  // Generic: compact JSON
  const s = JSON.stringify(inp);
  return s.length > 80 ? s.slice(0, 77) + '...' : s;
}

/** Extract readable text from content array (Claude API format) */
function extractTextFromContent(content: unknown, maxLen = 200): string | null {
  if (typeof content === 'string') return content.slice(0, maxLen);
  if (!Array.isArray(content)) return null;

  const parts: string[] = [];
  let totalLen = 0;
  for (const block of content) {
    if (totalLen >= maxLen) break;
    if (block?.type === 'text' && typeof block.text === 'string') {
      // Only take the first meaningful line, skip file dumps
      const firstLine = block.text.split('\n').find((l: string) => l.trim().length > 0) ?? '';
      parts.push(firstLine.slice(0, maxLen - totalLen));
      totalLen += firstLine.length;
    } else if (block?.type === 'tool_use') {
      const hint = formatToolInput(block.name ?? 'tool', block.input);
      const s = `\u2699 ${block.name ?? 'tool'}(${hint})`;
      parts.push(s);
      totalLen += s.length;
    } else if (block?.type === 'tool_result') {
      // Don't inline tool result content — just mark it
      parts.push(`\u2190 (result)`);
      totalLen += 10;
    } else if (block?.type === 'thinking' && typeof block.thinking === 'string') {
      const s = block.thinking.slice(0, 60).split('\n')[0] ?? '';
      parts.push(`\u{1F4AD} ${s}`);
      totalLen += s.length + 3;
    }
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

/** Extract a short description of tool_result content (for user messages) */
function summarizeToolResult(content: unknown): string {
  if (typeof content === 'string') {
    const lines = content.split('\n');
    const firstLine = lines.find((l) => /\S/.test(l)) ?? '';
    if (lines.length > 3) return `${firstLine.slice(0, 80)}... (${lines.length} lines)`;
    return firstLine.slice(0, 120);
  }
  if (!Array.isArray(content)) return '(result)';
  // Content array with tool_result blocks
  const summaries: string[] = [];
  for (const block of content) {
    if (block?.type === 'tool_result') {
      const toolId = block.tool_use_id ? block.tool_use_id.slice(0, 8) : '';
      const isError = block.is_error;
      const inner = typeof block.content === 'string' ? block.content : '';
      const lines = inner.split('\n').length;
      if (isError) {
        summaries.push(`\u2715 error: ${inner.slice(0, 60)}`);
      } else if (lines > 3) {
        summaries.push(`\u2713 ${lines} lines`);
      } else {
        summaries.push(`\u2713 ${inner.slice(0, 80)}`);
      }
    } else if (block?.type === 'text' && typeof block.text === 'string') {
      summaries.push(block.text.split('\n')[0]?.slice(0, 80) ?? '');
    }
  }
  return summaries.join(' ') || '(result)';
}

/** First non-blank line of `s`, sliced to `n` chars. Skips leading blank lines (`"\nhi"` → `"hi"`). */
function firstLineTrunc(s: string, n: number): string {
  // Fast path for single-line input — most agent events are one line.
  if (s.indexOf('\n') === -1) return s.slice(0, n);
  return (s.split('\n').find((l) => /\S/.test(l)) ?? s).slice(0, n);
}

/** Unwrap nested provider envelopes while preserving the full payload for detail view. */
function formatAgentError(raw: string): { summary: string; detail: string } {
  const message = extractErrorMessage(raw);
  return {
    summary: firstLineTrunc(message || raw, 200),
    detail: raw.length > MAX_DETAIL_LEN ? raw.slice(0, MAX_DETAIL_LEN) + '…' : raw,
  };
}

/** Extract human-readable text from agent output data (which may be raw JSON from Claude CLI) */
function formatAgentOutput(raw: string): { summary: string | null; detail: string } {
  // Lazy detail — avoids slicing 100KB+ strings for messages that will be skipped
  const detail = () => raw.length > MAX_DETAIL_LEN ? raw.slice(0, MAX_DETAIL_LEN) + '…' : raw;

  // Skip bracket-tags like [init], [hook_started], [hook_response]
  if (LIFECYCLE_TAG_RE.test(raw.trim())) {
    return { summary: raw.trim(), detail: detail() };
  }

  try {
    const parsed = JSON.parse(raw);

    // Older Codex runs persisted the provider wrapper. Re-enter with its item
    // so existing .jsonl history benefits from the current item formatting.
    if ((parsed.type === 'item.started' || parsed.type === 'item.completed') && parsed.item) {
      const formatted = formatAgentOutput(JSON.stringify(parsed.item));
      return { ...formatted, detail: detail() };
    }

    // Legacy flat Codex item shapes persisted before adapter normalization.
    if (parsed.type === 'agent_message' && typeof parsed.text === 'string') {
      return { summary: firstLineTrunc(parsed.text, 200), detail: detail() };
    }
    if (parsed.type === 'reasoning') {
      return { summary: null, detail: '' };
    }
    if (parsed.type === 'command_execution' && typeof parsed.command === 'string') {
      const result = typeof parsed.aggregated_output === 'string' ? parsed.aggregated_output : parsed.result;
      const tail = typeof result === 'string' && result
        ? ` → ${firstLineTrunc(result, 80)}`
        : '';
      return { summary: `$ ${parsed.command.slice(0, 120)}${tail}`, detail: detail() };
    }
    if (parsed.type === 'web_search') {
      const query = typeof parsed.query === 'string'
        ? parsed.query
        : Array.isArray(parsed.action?.queries) ? parsed.action.queries[0] : '';
      return {
        summary: `\u2699 web_search(${typeof query === 'string' ? query.slice(0, 80) : ''})`,
        detail: detail(),
      };
    }

    // Canonical AgentEvent data shapes — see JSDoc in adapters/interface.ts.
    if (typeof parsed.text === 'string' && parsed.text.length > 0 && !parsed.type && !parsed.role) {
      return { summary: firstLineTrunc(parsed.text, 200), detail: detail() };
    }
    if (typeof parsed.command === 'string' && !parsed.type) {
      const tail = typeof parsed.result === 'string' && parsed.result ? ` → ${firstLineTrunc(parsed.result, 80)}` : '';
      return { summary: `$ ${parsed.command.slice(0, 120)}${tail}`, detail: detail() };
    }
    if (Array.isArray(parsed.paths) && parsed.paths.length > 0 && !parsed.type) {
      return { summary: `${MSG_ICONS.file} ${parsed.paths.join(', ').slice(0, 180)}`, detail: detail() };
    }
    if (typeof parsed.message === 'string' && !parsed.role && !parsed.content && !parsed.subtype) {
      return { summary: `${MSG_ICONS.error} ${firstLineTrunc(parsed.message, 200)}`, detail: detail() };
    }
    if (typeof parsed.result === 'string' && !parsed.type) {
      return { summary: `✓ ${firstLineTrunc(parsed.result, 200)}`, detail: detail() };
    }

    // Claude API message: {"type":"message","role":"assistant","content":[...]}
    if (parsed.type === 'message' && parsed.role === 'assistant') {
      const text = extractTextFromContent(parsed.content);
      if (text) return { summary: text.slice(0, 200), detail: detail() };
      // Empty assistant messages (tool_use-only or empty content) — skip
      return { summary: null, detail: '' };
    }

    // Claude stream: {"type":"assistant","message":{"content":[...]}}
    if (parsed.type === 'assistant' || parsed.role === 'assistant') {
      const content = parsed.message?.content ?? parsed.content;
      const text = extractTextFromContent(content);
      if (text) return { summary: text.slice(0, 200), detail: detail() };
      // Empty assistant messages (tool_use-only or empty content) — skip
      return { summary: null, detail: '' };
    }

    // User message (tool results flowing back)
    if (parsed.type === 'user' || parsed.role === 'user') {
      const content = parsed.message?.content ?? parsed.content;
      const summary = summarizeToolResult(content);
      return { summary: `\u2190 ${summary.slice(0, 180)}`, detail: detail() };
    }

    // Tool use block (Claude: type === 'tool_use'; OpenCode: name + input without type)
    if (parsed.type === 'tool_use' || (typeof parsed.name === 'string' && 'input' in parsed)) {
      const name = (parsed.name as string) ?? 'tool';
      const hint = formatToolInput(name, parsed.input);
      return { summary: `\u2699 ${name}(${hint})`, detail: detail() };
    }

    // Tool result block
    if (parsed.type === 'tool_result') {
      const summary = summarizeToolResult(parsed.content);
      return { summary: `\u2190 ${summary.slice(0, 180)}`, detail: detail() };
    }

    // Result / done
    if (parsed.type === 'result') {
      const text = typeof parsed.result === 'string' ? parsed.result : null;
      return { summary: text ? `\u2713 ${text.slice(0, 180)}` : '\u2713 Agent finished', detail: detail() };
    }

    // Rate limit event
    if (parsed.type === 'rate_limit_event') {
      return { summary: `\u23F3 Rate limited (${parsed.rate_limit_info?.rateLimitType ?? 'unknown'})`, detail: detail() };
    }

    // System event with subtype (task_progress, task_notification, etc.)
    if (parsed.subtype) {
      // For task_progress/task_notification with nested message content
      if (parsed.message) {
        const content = parsed.message.content ?? parsed.message;
        const text = extractTextFromContent(content);
        if (text) return { summary: text.slice(0, 200), detail: detail() };
      }
      return { summary: `[${parsed.subtype}]`, detail: detail() };
    }

    // Generic: try content field
    if (parsed.content) {
      const text = extractTextFromContent(parsed.content);
      if (text) return { summary: text.slice(0, 200), detail: detail() };
    }

    // Fallback: show type or truncate
    if (parsed.type) return { summary: `[${parsed.type}]`, detail: detail() };
    return { summary: raw.slice(0, 150), detail: detail() };
  } catch {
    // Truncated JSON or plain text — try regex extraction for known fields
    return { summary: extractSummaryFromTruncated(raw), detail: detail() };
  }
}

/** Extract a human-readable summary from truncated/unparseable JSON via regex. */
function extractSummaryFromTruncated(raw: string): string {
  // Try to extract "type" and "subtype" fields for system events
  const subtypeMatch = raw.match(/"subtype"\s*:\s*"([^"]+)"/);
  if (subtypeMatch) return `[${subtypeMatch[1]}]`;

  const typeMatch = raw.match(/"type"\s*:\s*"([^"]+)"/);
  const roleMatch = raw.match(/"role"\s*:\s*"([^"]+)"/);
  const type = typeMatch?.[1];
  const role = roleMatch?.[1];

  if (!type && !role) return raw.slice(0, 200);

  // assistant/message — try to find text content
  if (type === 'assistant' || type === 'message' || role === 'assistant') {
    const textMatch = raw.match(/"text"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (textMatch) {
      try { return JSON.parse(`"${textMatch[1]}"`).slice(0, 200); } catch { /* truncated escape */ }
    }
    return '\u{1F4AC} (assistant)';
  }

  // user/tool_result — summarize
  if (type === 'user' || type === 'tool_result' || role === 'user') {
    return '\u2190 (tool result)';
  }

  // tool_use
  if (type === 'tool_use') {
    const nameMatch = raw.match(/"name"\s*:\s*"([^"]+)"/);
    return `\u2699 ${nameMatch?.[1] ?? 'tool'}()`;
  }

  if (type === 'result') {
    const resultMatch = raw.match(/"result"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (resultMatch) {
      try { return `\u2713 ${JSON.parse(`"${resultMatch[1]}"`).slice(0, 180)}`; } catch { /* truncated */ }
    }
    return '\u2713 Agent finished';
  }

  if (type === 'rate_limit_event') return '\u23F3 Rate limited';

  return `[${type ?? role}]`;
}

function formatEvent(
  event: OrchestratorEvent,
  addMsg: (text: string, color: string, opts?: Omit<StatusMessage, 'text' | 'color' | 'time' | 'ts'>) => void,
  runIdToAgentId?: Map<string, string>,
  runIdToTaskId?: Map<string, string>,
): void {
  const resolveTask = (runId: string) => runIdToTaskId?.get(runId);

  switch (event.type) {
    case 'agent:started':
      addMsg(`Started task`, tuiColors.green,
        { agentId: event.agentId, runId: event.runId, taskId: event.taskId, msgType: 'lifecycle' });
      break;
    case 'agent:output': {
      const { summary, detail } = formatAgentOutput(event.data);
      if (summary) {
        const cls = classifyAgentSummary(summary);
        addMsg(summary, cls.color,
          { agentId: event.agentId, runId: event.runId, taskId: resolveTask(event.runId), detail, msgType: cls.msgType });
      }
      break;
    }
    case 'agent:file_changed':
      addMsg(`${event.path}`, tuiColors.purple,
        { agentId: event.agentId, runId: event.runId, taskId: resolveTask(event.runId), msgType: 'file' });
      break;
    case 'agent:completed':
      addMsg(
        event.success ? 'Completed successfully' : 'Failed',
        event.success ? tuiColors.green : tuiColors.red,
        { agentId: event.agentId, runId: event.runId, taskId: resolveTask(event.runId), msgType: 'lifecycle' },
      );
      break;
    case 'agent:error':
      {
        const { summary, detail } = formatAgentError(event.error);
        addMsg(summary, tuiColors.red,
          { agentId: event.agentId, runId: event.runId, taskId: resolveTask(event.runId), detail, msgType: 'error' });
      }
      break;
    case 'task:status_changed':
      addMsg(`${event.from} \u2192 ${event.to}`, tuiColors.cyan,
        { taskId: event.taskId, msgType: 'system' });
      break;
    case 'task:assigned':
      addMsg(`Assigned \u2192 ${event.agentId}`, tuiColors.cyan,
        { taskId: event.taskId, msgType: 'system' });
      break;
    case 'task:created':
      addMsg(`Created: ${event.task.title}`, tuiColors.amber,
        { taskId: event.task.id, msgType: 'system' });
      break;
    case 'run:retry':
      addMsg(`Retry #${event.attempt} (${Math.round(event.delay_ms / 1000)}s delay)`, tuiColors.yellow,
        { agentId: runIdToAgentId?.get(event.runId), runId: event.runId, taskId: resolveTask(event.runId), msgType: 'lifecycle' });
      break;
    case 'orchestrator:tick':
      if (event.running > 0 || event.queued > 0) {
        addMsg(`${event.running} running \u00B7 ${event.queued} queued`, tuiColors.ghost, { msgType: 'system' });
      }
      break;
    case 'orchestrator:stall_detected':
      addMsg(`Stall detected`, tuiColors.yellow,
        { agentId: runIdToAgentId?.get(event.runId), runId: event.runId, taskId: resolveTask(event.runId), msgType: 'error' });
      break;
    case 'task:cascade_failed':
      addMsg(`Cascade failed (dep: ${event.failedDependencyId})`, tuiColors.red,
        { taskId: event.taskId, detail: event.reason, msgType: 'error' });
      break;
  }
}
