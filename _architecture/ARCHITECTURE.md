# Architecture — what this repo is and why it's shaped this way

Read this at feature-build/modify time, not every session (that's `AGENTS.md`'s job). Short, non-obvious content only — skip anything a reader gets from the code/structure itself.

## What this repo is

A personal, cross-project AI dev-tooling stack — skills, prompts, conventions — built and owned by one person, not a generic template. Setup differs person to person even in the same role; there's no single "correct" stack to copy, only a personally curated one kept current.

## Why curation, not adoption

Staged deliberately, not "pick the popular tools and go":

1. **Baseline.** Survey what's genuinely agreed-upon vs. contested (`ai-tooling-crash-course-for-developers/topic-index.md`).
2. **Per-topic research.** Options and trade-offs presented as choices, never a pick — the person who owns the stack chooses.
3. **Adopt only after a real pick.** A tool/practice enters `skills/`, `prompts/`, or `AGENTS.md` after being chosen this way — never because one research pass mentioned it.

Failure mode being avoided: assembling a stack from whatever one research session surfaced, unchecked against real experience or sourcing.

## Evidence bar (two tiers)

- **De facto standards** (`SKILL.md`, the `AGENTS.md` convention) — stated as fact, no re-verification per stage.
- **Opinionated choices** — need real sourcing before being presented as an option: checkable practitioner identity, current docs, or repo-health signals. New-but-promising allowed only as a labeled exception.

## Dependencies

Minimal and intentional, not zero. The line is drawn at binaries: anything compiled or installed outside the language runtime (dotfile managers like chezmoi or Stow, installers, native modules) is treated as blocked by default, because locked corporate machines refuse installs and that is exactly where the stack has to work. Plain-text dependencies (npm packages in a runtime already present) are fine when they earn their place, with a registry check first. The paper-trail script's one dependency, `js-yaml`, is vendored as a single file in `scripts/vendor/` (no install step). The local viewer adds none. Dotfile managers are rejected outright: they would own the core layer, and the `_jookoi-` prefix plus one vault per environment already solves the divergence they exist for. Applying the stack stays a manual copy. The same constraint governs instruction-file bridging: `CLAUDE.md` uses a native `@AGENTS.md` import rather than symlinks (which require Windows Developer Mode or administrator privileges) or pre-commit sync tools (which add extra dependencies and build steps).

## Repo layout — four things that must not collide

- **`toolboxes/`** — skills and tools wanted some of the time, not in every session and not tied to one repo. Harnesses load skills all-or-nothing (global, or one repo), so each box is a mini repo folder (`windows-toolbox/.agents/skills/`) you open by starting the agent inside it. `toolboxes/shortcuts/` is the other half: the `jj` menu, clickable `.bat` launchers and the Git Bash welcome screen, installed per machine by `npm run setup:jj` and recorded in shell profiles and the user PATH. Not shippable: it is this machine's tooling, kept in git so it survives machine changes. Details: `toolboxes/README.md`, `toolboxes/shortcuts/CONTEXT.md`.
- **`_architecture/`** (this folder) — the repo's own internal metaspace: architecture docs, open planning-session records (`plans/`), `items.yaml` (the live working set), and archives of what is finished (`plans/archived-plans/`, `plans/archived-decisions/`, `archived-items/`, read only when a doc links the file or the user asks). Everything about *building and evolving this repo*, grouped and kept visually out of the way of the distributable content below. Leading underscore sorts it first.
- **`personal-guidelines/`** — user's own opinions/manifesto/accumulated takes on this space. Explicitly labeled personal, not consensus — distinct from the researched content in `ai-tooling-crash-course-for-developers/`.
- **The shippable stack** — `prompts/` at repo root and the copy-out boxes in `toolboxes/` (`my-global-setup/`, `angular-toolbox/`, `frontend-toolbox/`, `repo-tooling/`). This is what's meant to be copied out into another context (machine or new project) — literal copy-out bundles, not generated. `utility-scripts/` is the opposite: build tooling for *this repo*, not shippable. `~/.agents/skills/` is where global skills actually live and get used (47+ as of 2026-09-01); `toolboxes/my-global-setup/Windows-user-folder/.agents/skills/` is a tracked mirror of a curated subset, not the source of truth for skills in general. Direction is per-skill — `jookoi-paper-trail` was authored here first and shipped out to `~/.agents/`; `find-docs` was authored at `~/.agents/` and copied in here as a backup. There's no separate root `skills/` staging folder. Root `AGENTS.md` is **not** part of the shippable layer — it's this repo's own dev ruleset (2026-08-30 correction; see below). Global (`~/.agents/AGENTS.md`, read every session everywhere, canonical copy in `toolboxes/my-global-setup/Windows-user-folder/.agents/`) vs. this repo's own root `AGENTS.md` are separate instances, never conflated. The seed-template `AGENTS.md` that used to live in `my-repo-setup/` was deleted on 2026-11-06.

Open design questions on how the shippable layer itself should be organized/distributed (skill-sync tooling, drop-in-folder vs. installer, root `AGENTS.md` collision risk) live in `_architecture/stack-distribution.md` — not decided here.

## The memory system

Most of what `_architecture/` holds is maintained by one convention, the **jookoi-paper-trail** — plain markdown, harness-agnostic, two levels (project-level `_architecture/`, feature-level `CONTEXT.md`), with the `_jookoi-` prefix as the public/private switch. Concept doc: `jookoi-paper-trail.md` at the repo root. Full design and build record: `plans/archived-plans/2026-08-30-jookoi-paper-trail.md`. The skill that maintains it: `toolboxes/my-global-setup/Windows-user-folder/.agents/skills/jookoi-paper-trail/`, deployed to `~/.agents/skills/`.

The one thing worth knowing without opening either: the files sit in **three tiers, by whether an agent reads them unprompted**. Read-path docs (`README.md`, `AGENTS.md`, this file, folder `CONTEXT.md`) are durable truth, edited in place. The working set (open plans in `plans/`, `items.yaml`) is read while the work is open. Archived content (`plans/archived-plans/`, `plans/archived-decisions/`, `archived-items/`) is read only when a doc links the file, an item names it, or the user asks. The `archived-` prefix is the instruction, and archives have no index. Anything durable must be findable from the read-path tier alone, so finishing a plan means folding its outcome into those docs before `close-plan` moves it. Items move to `archived-items/` on model judgement (`jookoi-paper-trail flush`, fired when a chunk of work finishes or `now` runs dry, never on a cadence), so that folder is never written by hand. A plan is the design and progress record for one feature, an item is the handoff marker pointing at it, one per implementation bubble. A decision file is a footnote to a rule in a read-path doc, not a general note. There is no `TODO.md` or `BACKLOG.md`: work items live in the store, durable facts here, standing agent rules in `AGENTS.md`.

The plain-files-plus-git storage choice (no vault product, no memory-layer service) has its reasoning in [decision 003](./plans/archived-decisions/003-memory-ledger-picks.md).

Mechanics belong to the script and judgement belongs to the model, deliberately: every defect the first dogfooding pass surfaced was bookkeeping (heading grammar, ordering, a duplicate entry, a rotation that never ran), which is the class of thing an LLM tracks badly across sessions.

## Graphify has two mechanisms

Two separate graphify mechanisms exist and do not share a config. The `/graphify` skill writes to `graphify-out/` relative to cwd and ignores `--out`; the npm `gr*` scripts pass `--out _architecture/graphify`. Any reasoning about graphify output paths has to say which one it means.

## Optional plugin extension layer

This repo stays the portable baseline — universal, minimal-dependency, copy-out. Richer optional tooling (framework-specific workflows, shared references/assets/scripts, anything that would need hooks or MCP) is deliberately kept out of it and maintained in a separate personal plugin repo instead, layered on top rather than replacing this one: the baseline works alone, the plugin repo is an opt-in extension. `skill` (one reusable capability), `plugin` (an installable ecosystem of skills plus shared resources), and `marketplace` (the plugin repo's catalog surface) are three distinct things — loose baseline skills here remain valid for small, universal capabilities; the plugin repo is for richer or domain-specific ones. See [decision 014](./plans/archived-decisions/014-personal-plugin-marketplace-as-optional-extension-layer.md) and `stack-distribution.md`.

## Where the trail lives

There is no separate `planning/` staging folder — it was redistributed 2026-08-30 into the designed file set: general-education research went to `ai-tooling-crash-course-for-developers/`, open architecture questions to `_architecture/stack-distribution.md`. Someone using `AGENTS.md` or a skill shouldn't have to read the research trail to use it, but the trail stays available for anyone (including a future self) who wants to know why something is the way it is.
