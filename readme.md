<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner-light.svg">
  <img src="./assets/banner-dark.svg" width="100%" alt="ORCH — AI agent orchestration">
</picture>

<p align="center">
  <strong>ORCH runs Claude Code, Codex and your own scripts in parallel from one terminal.</strong>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@oxgeneral/orch"><img src="https://img.shields.io/npm/v/@oxgeneral/orch?style=flat&amp;label=npm&amp;labelColor=302943&amp;color=c6a5ff" alt="Latest npm version"></a>
  <a href="https://github.com/oxgeneral/ORCH/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/oxgeneral/ORCH/ci.yml?branch=main&amp;style=flat&amp;label=CI&amp;labelColor=302943" alt="CI on main"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-56ebdf?style=flat&amp;labelColor=302943" alt="MIT license"></a>
</p>

<p align="center">
  <a href="#quick-start"><strong>Install</strong></a> &nbsp;·&nbsp;
  <a href="#studio">Studio</a> &nbsp;·&nbsp;
  <a href="#team-templates">Teams</a> &nbsp;·&nbsp;
  <a href="#full-cli-reference">CLI</a> &nbsp;·&nbsp;
  <a href="#faq">FAQ</a>
</p>

<picture>
  <source media="(max-width: 640px)" srcset="./assets/studio-compact.png">
  <img src="./assets/studio.png" width="100%" alt="ORCH Studio showing the Ledger demo project. Atlas streams CSV downloads, Iris adds the export button and Nova reviews column names. The activity pane shows changed files and test results.">
</picture>

## Quick start

In **your project directory**, install ORCH and open the dashboard.

```bash
npm install -g @oxgeneral/orch
orch
```

<picture>
  <source media="(max-width: 640px) and (prefers-color-scheme: light)" srcset="./assets/install-compact-light.svg">
  <source media="(max-width: 640px)" srcset="./assets/install-compact-dark.svg">
  <source media="(prefers-color-scheme: dark)" srcset="./assets/install-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/install-light.svg">
  <img src="./assets/install-dark.svg" width="100%" alt="Use Node.js 20 or newer and Git on macOS, Linux or WSL2.">
</picture>

ORCH creates `.orchestry/` on first launch and starts watching for tasks. Install and sign in to the agent CLI you want to use, then run `orch doctor` to check your setup. The [shell adapter](#adapters) runs local scripts without an AI account.

<details>
<summary><strong>System requirements and memory estimates</strong></summary>

| Resources | 1–2 agents | 4–6 agents |
| --- | --- | --- |
| CPU | 2 cores | 4+ cores |
| RAM | 4 GB | 8 GB |
| Free disk | 300 MB | 1 GB |

Each running agent starts a separate process. For capacity planning, allow roughly 120 MB for ORCH and 300 MB per concurrent agent. Actual usage depends on the CLI, project and tools it runs. Git worktrees and dependencies can require additional disk space.

</details>

<details>
<summary><strong>Claude Code integration</strong></summary>

When npm runs the postinstall script, it adds the `/orch` skill to Claude Code. Try the following in a Claude Code session.

```text
/orch deploy a team to add CSV export to the invoices page and test it
```

The skill translates the request into ORCH commands for agents, tasks and goals.

</details>

## Studio

Follow tasks and live output side by side. On narrow terminals, activity moves below the task list.

| In the dashboard | Keys |
| --- | --- |
| Switch tabs or move in a list | <kbd>Tab</kbd> &nbsp; <kbd>↑</kbd> <kbd>↓</kbd> |
| Open details and return | <kbd>Enter</kbd> &nbsp; <kbd>Esc</kbd> |
| Resize or maximize details | <kbd>+</kbd> <kbd>−</kbd> &nbsp; <kbd>M</kbd> |
| Group by goal or expand the list | <kbd>G</kbd> &nbsp; <kbd>S</kbd> |
| Open commands or help | <kbd>/</kbd> &nbsp; <kbd>?</kbd> |

**Already using ORCH?** Your saved palette stays in place. Enter `/config palette studio` in the dashboard to switch. To try Studio in just one initialized project, run `orch tui --local`.

<details>
<summary><strong>How local preferences work</strong></summary>

The first local session starts with Studio and inherits your global activity filter and notification settings. Changes stay in `.orchestry/tui.local.yml`. Local mode skips global CLI updates and starts watch mode as usual. From a source checkout, `npm run tui` uses this mode.

</details>

[Watch the original terminal demo ↗](https://github.com/user-attachments/assets/c7c3ab77-e718-4e5a-a8cf-bfc446ace64e)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/divider-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/divider-light.svg">
  <img src="./assets/divider-dark.svg" width="100%" alt="">
</picture>

## How your AI team works

In the Ledger demo, three agents share one goal. Atlas and Iris can work in parallel while Nova checks the CSV columns against the billing data.

<picture>
  <source media="(max-width: 640px) and (prefers-color-scheme: light)" srcset="./assets/features-compact-light.svg">
  <source media="(max-width: 640px)" srcset="./assets/features-compact-dark.svg">
  <source media="(prefers-color-scheme: dark)" srcset="./assets/features-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/features-light.svg">
  <img src="./assets/features-dark.svg" width="100%" alt="One goal, export invoices as CSV, splits into three tasks for Atlas, Iris and Nova.">
</picture>

To try a similar workflow, close the dashboard with <kbd>Q</kbd> and run the following in your initialized project. The `startup-mvp` template creates six agents and assigns your goal to the team lead.

```bash
orch org deploy startup-mvp \
 --goal "Export invoices as CSV"
orch run --all --watch
```

- **Plan** — A team lead breaks the goal into tasks. Dependencies tell ORCH which tasks must finish before others can start.
- **Run in parallel** — Agents can work in separate Git worktrees. ORCH tracks each run and retries eligible failures with backoff.
- **Share context** — Send a direct message, broadcast to a team or store shared values. A QA agent can use the agreed column names to check the export.

### Review a task

<picture>
  <source media="(max-width: 640px) and (prefers-color-scheme: light)" srcset="./assets/statemachine-compact-light.svg">
  <source media="(max-width: 640px)" srcset="./assets/statemachine-compact-dark.svg">
  <source media="(prefers-color-scheme: dark)" srcset="./assets/statemachine-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/statemachine-light.svg">
  <img src="./assets/statemachine-dark.svg" width="100%" alt="A task moves from todo to in_progress, review and done. Rejecting it with feedback returns it to todo.">
</picture>

The default approval policy is `auto`, so a successful task can pass through review immediately. To review regular tasks yourself, set the agent's policy to `manual`. Autonomous tasks use automatic approval.

```bash
orch agent add Atlas \
  --adapter codex \
  --approval-policy manual
```

In Studio, select a task in review and press <kbd>A</kbd> to approve or <kbd>X</kbd> to reject. You can also [review tasks from the CLI](#full-cli-reference).

## Adapters

Choose an adapter for each agent. Use the name below each tool with `--adapter`.

<picture>
  <source media="(max-width: 640px) and (prefers-color-scheme: light)" srcset="./assets/adapters-compact-light.svg">
  <source media="(max-width: 640px)" srcset="./assets/adapters-compact-dark.svg">
  <source media="(prefers-color-scheme: dark)" srcset="./assets/adapters-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/adapters-light.svg">
  <img src="./assets/adapters-dark.svg" width="100%" alt="Claude Code (claude), Codex (codex), OpenCode (opencode), Pi (pi), Cursor (cursor), Grok (grok), Antigravity (antigravity) and Shell (shell).">
</picture>

A shell agent can run an existing project command alongside your coding agents. For example, add a test runner to a Node.js project.

```bash
orch agent add "Test Runner" \
  --adapter shell \
  --command "npm test"
```

<details>
<summary><strong>Workflows beyond software development</strong></summary>

| Team | Example workflow |
| --- | --- |
| Editorial | Draft articles, run grammar checks and send drafts for review. |
| Sales operations | Prepare leads, draft messages and update a CRM through scripts. |
| Analytics | Clean data with pandas, query it with DuckDB and plot the results. |
| Content | Plan a calendar, write articles and edit them for search. |
| Security | Run Semgrep, Trivy or Gitleaks and review the findings. |
| DevOps | Plan infrastructure changes and verify the deployment. |

</details>

## Team templates

Use `orch org list` to see the available teams. Deploy a template with `orch org deploy <template>` or add `--goal` to give the lead an objective.

| Template | Team and focus |
| --- | --- |
| `startup-mvp` | **6 agents** · Build a product with backend, frontend, QA and review. |
| `pr-review-corp` | **5 agents** · Check pull requests for security, performance and style. |
| `migration-squad` | **6 agents** · Split a migration across three developers. |
| `security-dept` | **5 agents** · Scan dependencies, secrets and source code. |
| `test-factory` | **6 agents** · Identify coverage gaps and write tests. |
| `bugfix-dept` | **6 agents** · Triage issues, fix bugs and verify changes. |
| `content-agency` | **5 agents** · Plan, write and edit articles. |
| `data-lab` | **2 agents** · Turn raw data into a report. |
| `sales-machine` | **5 agents** · Research prospects and prepare outreach. |
| `docs-team` | **5 agents** · Write and review technical documentation. |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/divider-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/divider-light.svg">
  <img src="./assets/divider-dark.svg" width="100%" alt="">
</picture>

## Headless mode

Run ORCH on a server with `orch serve` to watch for new tasks. For a CI job, use `orch serve --once` to process the current queue and exit. A run with failed tasks returns exit code 1.

<details>
<summary><strong>Daemon options and behavior</strong></summary>

| Flag | Behavior |
| --- | --- |
| `--once` | Process the queue and exit. Watch mode is the default. |
| `--tick-interval <ms>` | Set the polling interval in ms. Defaults to 10000. |
| `--log-file <path>` | Append logs to a file as well as stdout. |
| `--log-format json\|text` | Choose the output format. Defaults to JSON. |
| `--verbose` | Include `agent:output` events. Off by default. |

- **Watch mode** picks up new tasks on the next tick. Add them from another terminal with `orch task add`.
- **Once mode** skips autonomous task seeding.
- **Project locking** allows one orchestrator per project. A second `orch serve` exits if the lock is held.
- **Graceful shutdown** stops accepting tasks on SIGINT or SIGTERM, waits for running agents, saves state and releases the lock.
- **Monitoring** includes `heap_mb` in tick logs. During idle periods, ORCH logs every sixth tick.

</details>

<details>
<summary><strong>Structured logs</strong></summary>

ORCH writes one JSON object per line. Pipe the output to `jq` or send it to a log aggregator.

```jsonl
{"ts":"2026-03-17T03:00:10.000Z","level":"info","event":"agent:started","agentId":"agt_abc","taskId":"tsk_123","runId":"run_xyz"}
{"ts":"2026-03-17T03:12:45.000Z","level":"info","event":"task:status_changed","taskId":"tsk_123","from":"in_progress","to":"review"}
{"ts":"2026-03-17T03:12:46.000Z","level":"info","event":"orchestrator:tick","running":0,"queued":2,"heap_mb":142}
```

</details>

<details>
<summary><strong>Deploy with pm2</strong></summary>

```bash
pm2 start "orch serve" --name orch-daemon --cwd ~/my-project
pm2 logs orch-daemon     # structured JSON logs
pm2 stop orch-daemon     # SIGINT → graceful shutdown
```

</details>

<details>
<summary><strong>Deploy with systemd</strong></summary>

```ini
[Unit]
Description=ORCH AI Agent Daemon
After=network.target

[Service]
Type=simple
WorkingDirectory=/home/user/my-project
ExecStart=/usr/local/bin/orch serve
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
```

</details>

## Full CLI reference

Use `orch`, `orchestry` or `ao`. Add `--help` to a command for all available options.

<details>
<summary><strong>Setup and diagnostics</strong></summary>

```bash
orch init                          # Initialize project
orch doctor                        # System diagnostics
orch update                        # Check for updates
```

</details>

<details>
<summary><strong>Agents</strong></summary>

```bash
orch agent add <name> --adapter claude --role "CTO — decomposes goals"
orch agent list                    # Status of all agents
orch agent disable <id>            # Pause an agent
orch agent enable <id>             # Restore availability
```

</details>

<details>
<summary><strong>Organization templates</strong></summary>

```bash
orch org list                      # List team templates
orch org deploy <template>         # Deploy a full department
orch org deploy <template> --goal "..." # Deploy with a goal
```

</details>

<details>
<summary><strong>Tasks</strong></summary>

```bash
orch task add "Title" -p 1         # Create task (priority 1-4)
orch task list                     # List all tasks
orch task assign <task> <agent>    # Manual assignment
orch task approve <task>           # Approve a task in review
orch task reject <task> --reason "Handle empty files"
orch task retry <task>             # Retry a failed task
orch task cancel <task>            # Cancel running task
```

</details>

<details>
<summary><strong>Teams</strong></summary>

```bash
orch team create <name> --lead <agent-id>
orch team join <team-id> <agent-id>
orch team add-task <team-id> <task-id>
orch team disband <id>
```

</details>

<details>
<summary><strong>Goals</strong></summary>

```bash
orch goal add "Title" --description "..."
orch goal list
orch goal status <id> achieved
```

</details>

<details>
<summary><strong>Communication</strong></summary>

```bash
orch msg send <agent-id> "message"              # Direct message
orch msg broadcast "message" --team <team-id>   # Team broadcast
orch context set <key> <value>                  # Shared context
```

</details>

<details>
<summary><strong>Execution and monitoring</strong></summary>

```bash
orch run --all --watch             # Watch and run eligible tasks
orch run <task-id>                 # Run single task
orch serve                         # Headless daemon (JSON logs)
orch serve --once                  # CI/CD: process and exit
orch status                        # Quick overview
orch logs <run-id>                 # View run logs
orch tui                           # Command center (TUI)
orch tui --local                   # Studio with project-local preferences
orch config edit                   # Open in $EDITOR
```

</details>

## Architecture

Import `@oxgeneral/orch` as a library to build your own interface. The engine runs independently of the CLI and the terminal dashboard.

<picture>
  <source media="(max-width: 640px) and (prefers-color-scheme: light)" srcset="./assets/architecture-compact-light.svg">
  <source media="(max-width: 640px)" srcset="./assets/architecture-compact-dark.svg">
  <source media="(prefers-color-scheme: dark)" srcset="./assets/architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/architecture-light.svg">
  <img src="./assets/architecture-dark.svg" width="100%" alt="ORCH has four layers. The CLI and TUI use the application services, domain models and infrastructure adapters.">
</picture>

<details>
<summary><strong>Directory structure</strong></summary>

```
src/
├── domain/           # Models, state machine, errors
├── application/      # Orchestrator engine, services, event bus
├── infrastructure/
│   ├── adapters/     # Claude, OpenCode, Codex, Pi, Cursor, Grok, Antigravity, Shell
│   ├── storage/      # File-based (YAML/JSON/JSONL)
│   ├── process/      # PID management, graceful kill
│   ├── template/     # LiquidJS prompt templates
│   └── workspace/    # Git worktree isolation
├── cli/              # Commander.js commands
└── tui/              # Ink + React command center
```

</details>

## Development

In a source checkout, use `npm run tui` to open Studio with local settings. The end-to-end terminal test requires `expect`.

```bash
npm ci
npm run tui
npm run dev
npm run build
npm test
npm run typecheck
npm run test:e2e:tui
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/divider-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/divider-light.svg">
  <img src="./assets/divider-dark.svg" width="100%" alt="">
</picture>

## FAQ

<details>
<summary><strong>Can I start with a single agent?</strong></summary>

Yes. Add one agent, create a task and follow its output in Studio. Teams are optional.

</details>

<details>
<summary><strong>Where do agents edit my code?</strong></summary>

The default workspace mode is `worktree`. A Git worktree gives a task its own checkout. Projects can also use shared workspaces, where agents edit the same files. Check the [approval policy](#review-a-task) before running tasks.

</details>

<details>
<summary><strong>Can I use ORCH outside engineering?</strong></summary>

Yes. Try the `content-agency`, `data-lab` or `sales-machine` templates, or use a shell agent to run a script you already have.

</details>

<details>
<summary><strong>How much does it cost?</strong></summary>

ORCH is free under the [MIT license](LICENSE). Your provider's usage fees or subscription still apply. Studio displays token counts when the adapter reports them.

</details>

<details>
<summary><strong>Which tools can I connect?</strong></summary>

[Choose an adapter](#adapters) for Claude Code, Codex, OpenCode, Pi, Cursor, Grok, Antigravity or a shell command. Different agents on one team can use different tools.

</details>

<details>
<summary><strong>Can I leave a team running on a server?</strong></summary>

Yes. Use [headless mode](#headless-mode) with a process manager such as pm2 or systemd.

</details>

<details>
<summary><strong>Where does ORCH store project data?</strong></summary>

ORCH writes YAML, JSON and JSONL files under `.orchestry/`. It requires no separate database or hosted ORCH account. The tools you connect may send data to their own providers.

</details>

## Community

[Report an issue](https://github.com/oxgeneral/ORCH/issues/new/choose) · [Contribute](CONTRIBUTING.md) · [Share your setup](https://github.com/oxgeneral/ORCH/issues/new?title=Using+ORCH&amp;body=Tell+us+about+your+setup)

<p align="center">
  <a href="https://github.com/oxgeneral/ORCH"><img src="https://img.shields.io/github/stars/oxgeneral/ORCH?style=flat&amp;label=stars&amp;labelColor=302943&amp;color=ffd077" alt="GitHub stars"></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/divider-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/divider-light.svg">
  <img src="./assets/divider-dark.svg" width="100%" alt="">
</picture>

<p align="center">
  <a href="https://www.orch.one/"><strong>orch.one</strong></a> &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a> &nbsp;·&nbsp;
  <a href="LICENSE">MIT license</a> &nbsp;·&nbsp;
  <a href="#quick-start">Back to quick start ↑</a>
</p>
