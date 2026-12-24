# Agent attention feed

Session: 24-12-2026 03:12. Status: draft.

## Context

Several agents run at once, across several repos and tools. Finding out which one is waiting means checking every window. Goal: one feed per machine that shows what needs a person, sorted by urgency, and lets the person review, answer and move on.

| Machine | Tools | Must have |
|---|---|---|
| Home | Claude Code, Antigravity, Codex | Antigravity |
| Work | Antigravity, Gemini, Copilot | Antigravity, Copilot |

All tools are used through their CLI on both machines (decided 24-12-2026). App and IDE chat surfaces are out of scope.

Work rule: no `.exe` files, compiled binaries or custom modules. Plain scripts that can be read are fine.

The machines stay separate. Work session data does not leave the work machine.

## Recommendation

Build a small feed in TypeScript on Node, built-in modules only, no npm packages. Copy the folder, run `node feed.ts`, open the page. Same tool on both machines.

No existing tool passes the work rule and covers Copilot CLI and Antigravity CLI. Herdr would cover both, but it is a compiled program. It stays an option for home, useful right away while the feed is built.

Checked 24-12-2026 through web search and Herdr's GitHub repo. `herdr.dev`, `antigravity.google` and `code.visualstudio.com` could not be opened from the session, so claims from those sites come from search summaries.

### Is there an accepted solution

There is an accepted category, terminal multiplexers and session managers for agents, with many competing tools and no single standard. [One directory](https://agent-orchestrators.com/categories/parallel-desktop-web/) lists 157 for desktop and web. Vendors also ship their own list for their own agents.

| Option | Fit |
|---|---|
| [Herdr](https://github.com/herdrdev/herdr) | Home only, compiled binary. Best fit otherwise. Apache-2.0, 56k stars. Marks each pane working, blocked or idle, and a Windows notification jumps to the pane. [Agents page](https://herdr.dev/tui/docs/agents/) lists Copilot CLI and Antigravity CLI as supported, Gemini CLI as state only and less tested. Changelog confirms blocked detection for Claude Code, Codex, Copilot and Antigravity. Copilot CLI's own help mentions Herdr notifications |
| VS Code [Agents window](https://code.visualstudio.com/docs/agents/run/agents-window) | Copilot, Claude and Codex sessions. No sign of Antigravity or Gemini |
| Antigravity Agent Manager inbox, [Agent View](https://antigravity.google/blog/agent-view-in-antigravity-cli/) in `agy` 1.6.0 | Pending approvals across workspaces in one list. Antigravity only |
| `claude agents`, `codex agents` | Own sessions only |
| [Agent of Empires](https://github.com/agent-of-empires/agent-of-empires), [DOT Agent Deck](https://github.com/vfarcic/dot-agent-deck) | Windows only through WSL |
| [agents-dashboard](https://github.com/andrei-cicortas/agents-dashboard) | Windows, strong alerts. Claude Code and Codex built in, Copilot and Antigravity not mentioned |
| [Agent Eye](https://github.com/JeffSteinbok/agenteye) 1.3.0 | Closest Python tool. Copilot CLI and Claude Code on Windows, MIT. No Antigravity or Gemini. Its own code is pure Python, but it installs compiled packages (`pydantic-core`, `pillow`, `pywin32`) and an `.exe` launcher. It exports session data to a OneDrive folder unless sync is disabled |
| [aaw-core](https://github.com/sergenes/aaw-core) 0.1.44 | Has Antigravity hooks, MIT. Built for phone control through a relay, needs compiled packages |
| `ccdeck` | Claude Code and Codex only |
| `pushary` | All tools, phone answers. Paid, requests go through its cloud, and it replaces Antigravity's own permission prompt. Not for work |

### Suggested process

Repeated across practitioner posts, so anecdotal but consistent ([1](https://codeaholicguy.com/2026/06/03/more-agents-same-human-brain/), [2](https://dev.to/max_quimby/code-got-cheap-your-attention-didnt-4fm3), [3](https://crystl.dev/blog/managing-ai-agents/)):

- Run as many agents as can be reviewed, not as many as can be started. Review becomes the bottleneck.
- One git worktree per agent, so parallel sessions cannot overwrite each other.
- Interrupt only for blocked sessions. Review finished work in batches.

## Herdr at home, optional

Run `claude`, `codex` and `agy` in it and check that questions and permission prompts are flagged as blocked. It sees only sessions in its own panes. If it is good enough, the home adapters below are not needed.

## Design

```text
session files the CLIs already write  --+
                                        +-->  feed.ts (127.0.0.1)  -->  page + browser notification
optional hook: hook.ts -> state file  --+
```

**Read first, hook second.** Version one only reads files the CLIs already write, so it cannot affect an agent. Hooks are added only for a state the files do not show.

**No installs.** Node 22.18 or newer, built-in modules only: `node:http`, `node:fs`, `node:sqlite`. Node runs the `.ts` files directly by stripping types, so there is no build step, and the code avoids syntax that needs compiling (enums, parameter properties). The page is one HTML file with plain JavaScript, because browsers do not run TypeScript. Updates reach it through Server-Sent Events. WebSockets are not needed, since data flows one way and card actions are ordinary requests. Desktop alerts use the browser's own notifications. Short enough to read before running, and it makes no outbound network calls.

**Hook script.** Reads the tool's JSON from stdin, writes the state file atomically, exits 0. It never returns a decision and swallows its own errors.

**One file per session, latest state wins.** The feed shows sessions, not an event log, so ten events from one agent are still one card.

| Field | Content |
|---|---|
| `tool`, `sessionId`, `cwd`, `repo`, `branch` | Where it runs |
| `state` | See below |
| `summary` | Last message or pending command, cut to 500 characters |
| `since`, `updatedAt` | How long it has waited |

| State | Meaning | Feed |
|---|---|---|
| `approval` | Blocked on a permission | Top, notify at once |
| `question` | Turn ended, last message asks something | Top, notify at once |
| `review` | Turn ended, work to look at | Middle, notifications grouped |
| `maybe-waiting` | A tool call started and has not finished for 60 s | Middle, no notification |
| `running` | Working | Collapsed count |

`maybe-waiting` is the fallback for tools that give no approval event. It also catches slow builds, so it is labelled as a guess. `question` is a guess too: the last message ends with a question mark. A session with no event for 12 hours drops out.

**Card actions.** Open (repo folder in its editor or terminal), Changes (`git diff --stat`, then the diff), Copy resume command, Snooze, Done. A new event on a session brings its card back.

**Security.** Bind to `127.0.0.1`, check `Host` and `Origin` as the viewer does. Summaries can contain secrets, so files stay in the user profile and are deleted after 7 days.

## What each tool can do

Checked 24-12-2026 by inspecting published packages, not by running the tools on Windows. "Third party" means read from another project's working adapter.

| Tool | Turn ended | Approval pending | Answering from outside |
|---|---|---|---|
| Copilot CLI 1.0.129 | `agentStop` hook, confirmed in `copilot help hooks` | `Notification` hook fires for `permission_prompt`, and a `PermissionRequest` hook exists. Both confirmed in the CLI help and bundled schemas | `copilot --resume <id>` and `copilot --acp`, confirmed in `--help`. ACP carries approvals and `ask_user` questions |
| Antigravity CLI (`agy`) | `Stop` in `~/.gemini/config/hooks.json` (third party) | `PreToolUse` can allow or deny. The session SQLite file records approval and question waits (third party, `agy` 1.5.5) | `agy acp` carries permission requests and session resume (third party) |
| Gemini CLI 0.74.1 | `AfterAgent`, confirmed in bundled docs | `Notification` with `ToolPermission`, confirmed. Observe only | Not from the hook |
| Codex 0.180.0 | `agent-turn-complete` and hooks, in the binary | `PermissionRequest` hook, in the binary | `codex queue --thread --message`, confirmed in `--help`. App server has approval calls |
| Claude Code 2.1.357 | `Stop`, already wired in this repo | `Notification` and `PermissionRequest` hooks, from docs knowledge, not rechecked | `claude --bg --resume <id>`, confirmed in `--help`. `claude agents --json` lists sessions |

`PreToolUse` fires for every tool call, not only those that would prompt. Holding it to wait for an answer would stop calls that never needed one, so phases 1 and 2 only observe it.

The feed does not register `preToolUse` in Copilot at all. There a `preToolUse` hook that fails denies the call, so a bug in the feed would block the agent. `Notification` covers approvals without that risk.

Copilot also reads hooks from a repo's `.claude/settings.json`. A repo wired for Claude Code there would report Copilot sessions as Claude Code, or twice. The feed is therefore wired only in user-level files, and the adapter takes the tool name as an argument instead of guessing it.

## Phases

### Built-in notifications

Three built-in settings give desktop notifications per tool today. Copilot CLI: `notifications: true` in its settings, covers waiting and finished. In Windows Terminal a click cannot switch to the right tab. Antigravity CLI: its notifications setting, off by default, covers approvals, questions and finished turns. Gemini CLI: `general.enableNotifications: true`, but only in terminals with OSC 9 support, otherwise a bell.

### 0. Probe

`probe.ts`, read-only, run on the work machine. It lists which session files exist and prints their structure with message text removed. Before running it, leave one Copilot and one `agy` session on a question and one on a permission prompt.

| Tool | Source to check | Seen in |
|---|---|---|
| Copilot CLI | `~/.copilot/session-state/<id>/events.jsonl`: `permission.requested` without `permission.completed`, or a pending `ask_user` | Copilot 1.0.129 event schema, which does not mark the permission events as temporary. Agent Eye source |
| `agy` | `~/.gemini/antigravity-cli/`: `conversation_summaries.db`, `conversations/<id>.db`, step status 9 | `all-your-agents` docs, `agy` 1.5.5 |

Main risk: `agy` has no hook event for a pending approval ([hooks docs](https://antigravity.google/docs/hooks/), via search summary), so approvals depend on its database. That format is undocumented and can change. If the probe cannot see them, the feed shows `maybe-waiting` and `agy`'s built-in notification covers the alert.

### 1. Feed for Copilot and Antigravity

`feed.ts`, two readers, page, browser notification. Done when a session waiting in either tool shows up within 5 seconds.

### 2. Remaining tools and review

Gemini (hooks, confirmed), Codex and Claude Code adapters. Diff view, snooze, grouped notifications. Use it for two weeks before phase 3.

### 3. Answering from the feed

Only where phase 2 shows that switching windows is still the cost. Order: Codex (`queue`), Claude Code (`--resume`), then ACP for Copilot and Antigravity. ACP controls sessions the feed starts, so sessions already open in an IDE or terminal stay jump-only. Approvals show the full command and never have a bulk approve button.

### 4. Optional home shell

Claude artifact installed as a desktop app: tray count, global shortcut, always-on-top strip, reading the same folder.

Phone access is not planned.

## Open questions

1. Is Node 22.18 or newer already on the work machine (`node --version`)? Needed before phase 0. An older version means plain `.js` files, and before 22.13 no built-in SQLite reader.
2. May a script serve a page on `127.0.0.1` there? Needed before phase 1.

Answered: CLI only for every tool, including Copilot and Antigravity.

## Deliverables

- [ ] Open questions answered
- [ ] Built-in notifications on
- [x] Phase 0: `toolboxes/agent-attention-feed/probe.ts`, tested on made-up sessions on Linux only
- [ ] Phase 0: results from the work machine, table above corrected
- [ ] Phase 1: `toolboxes/agent-attention-feed/` with `feed.ts`, page, Copilot and Antigravity readers
- [ ] Phase 1: wiring command that prints the hook fragment per tool and never edits global config without a yes
- [ ] Phase 2: Gemini, Codex and Claude Code adapters, diff view, snooze
- [ ] Phase 3 go or no-go after two weeks of use
- [ ] Docs per Fold-out

## Fold-out

- `toolboxes/README.md`: the new box
- `toolboxes/agent-attention-feed/CONTEXT.md` (new): state shape, adapter table, gotchas
- `_architecture/ARCHITECTURE.md`: one line on why it is local and observe-first
- `skills/jookoi-paper-trail/references/hooks.md`: Antigravity hook support, if the probe confirms it

## Implementation deviations
