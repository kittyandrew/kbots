# File Map
<!-- .claude/rules/project/002-file-map.md -- repository inventory, update when files move -->

When adding, removing, or renaming files, update this map in the same staged change.

## Shared Runtime: `common/src/`

| File | Purpose |
|------|---------|
| `__init__.py` | Public `kbots_common` exports for the shared CLI and runner. |
| `main.py` | Shared CLI parser, bot runner, Telegram session loading, interactive login, module context, and event loop lifecycle. |
| `tmodules.py` | Dynamic tmodule discovery and `init(**context)` dispatch. |

## PES Bot: `pes/src/`

| File | Purpose |
|------|---------|
| `__main__.py` | `python -m vtraty_pes_bot` entry point. |
| `__init__.py` | PES wrapper around `kbots_common.run_bot`; enables bot login by token and user-account login. |
| `sidecar.py` | `connect()`: the `pes-opencode` sidecar's opencode API from `[opencode]`, for the fact-check and the table. |
| `gsheets.py` | Google Sheets integration for LLM reference data and vehicle type enum values. |
| `telemetry.py` | Fact-check metrics for Prometheus and `factcheck-problem` lines: the bot's own counts plus the sidecar's, polled from its plugin. |
| `template.py` | Jinja2 HTML template string for rendered losses tables. |

## PES Modules: `pes/src/tmodules/`

| File | Purpose |
|------|---------|
| `__init__.py` | Calls `kbots_common.init_modules()` for the PES tmodule package. |
| `table.py` | Daily/weekly equipment-loss table generation, `/table`, regeneration callbacks, and day-boundary logic. `parse_messages()` runs one throwaway sidecar session of the `vehicles` agent per batch (`MODEL`, `Item`). |
| `downloader.py` | Shortform downloader using yt-dlp, `imageio-ffmpeg`, and OpenCV metadata fallback. |
| `gatekeep.py` | New-user gatekeeper with delayed kick cancellation and optional Telegram ID age guesstimation. |
| `watermark.py` | `/watermark` command for images/videos using OpenCV and `imageio-ffmpeg`. |
| `factcheck.py` | Tag-triggered fact-check: `MODEL`, forwards to the opencode sidecar, validates and posts its tool calls. |

## PES Fact-Check Sidecar: `pes/opencode/` and `pes/evals/`

| File | Purpose |
|------|---------|
| `pes/opencode/opencode.jsonc` | Sidecar opencode config: default agent, permission lockdown, full Code Mode. |
| `pes/opencode/agent/factcheck.md` | Agent system prompt: rules, fact-check procedure, answer format, abuse policy. |
| `pes/opencode/agent/vehicles.md` | The losses table's agent: extraction rules and examples for `kbots_vehicles`. |
| `pes/opencode/plugin/kbots/server.ts` | `kbots_reply` tool that calls back into the bot and is forced until the turn's trigger has a call, the request hook that adds ChatGPT's hosted `web_search` to fact-check turns, and the table's `kbots_vehicles` tool, forced one call per step until it records, then withdrawn. |
| `pes/opencode/plugin/kbots/telemetry.ts` | Per-session counts from opencode's events, the latest problems and the ChatGPT plan's windows, served over the `kbots.telemetry` RPC. |
| `pes/evals/factcheck.py` | Live behavior evals against the real sidecar with a fake Telegram. |

## Admin Bot: `admin/src/`

| File | Purpose |
|------|---------|
| `__main__.py` | `python -m vtraty_admin_bot` entry point. |
| `__init__.py` | Admin wrapper around `kbots_common.run_bot`; single Telegram session only. |

## Admin Modules: `admin/src/tmodules/`

| File | Purpose |
|------|---------|
| `__init__.py` | Calls `kbots_common.init_modules()` for the admin tmodule package. |
| `admin.py` | `/purge` command for kicking inactive/non-speaking users from the configured admin chat. |
| `repost.py` | Mirrors posts, albums, edits, and deletes with TTL cache-backed message ID mapping. |

## Build, CI, Config, Docs

| File | Purpose |
|------|---------|
| `.github/README.md` | Repository overview, setup, run, build, and check commands. |
| `pyproject.toml` | Root uv workspace and shared ruff/mypy config. |
| `.mypy-path/` | Symlinks mapping each workspace package's import name to its `*/src` dir, so mypy resolves cross-package imports. Add one per new package. |
| `uv.lock` | Single uv workspace lock file. Update with uv only. |
| `common/pyproject.toml` | `kbots-common` metadata and setuptools package-dir mapping. |
| `pes/pyproject.toml` | `vtraty-pes-bot` metadata, dependencies, CLI script, package-dir mapping. |
| `admin/pyproject.toml` | `vtraty-admin-bot` metadata, dependencies, CLI script, package-dir mapping. |
| `flake.nix` | Flake inputs/outputs, bot-specific env/image wiring, `pes-opencode` sidecar, apps, dev shell. |
| `nix/shared/default.nix` | Shared Nix helpers for uv2nix sets, virtualenvs, images, and `wkhtmltox`. |
| `.github/workflows/build.yml` | PR/main quality gates, main-only package and image builds after quality. |
| `pes/config.ini.sample` | PES config template. |
| `admin/config.ini.sample` | Admin config template. |
| `.envrc` | direnv: `use flake`, then loads `.env` if present. |
| `.env.sample` | Optional local env vars: Sentry, and the fact-check sidecar's search provider keys. |
| `docs/observability.md` | Sentry integration and breadcrumb conventions. |
| `docs/factcheck.md` | Fact-check design decisions, ChatGPT login, security, evals and known limits. |

## Agent Instructions

| File | Purpose |
|------|---------|
| `.claude/CLAUDE.md` | Compact project instruction router. Keep detailed rules out of this file. |
| `.claude/rules/000-rules-meta.md` | Rule structure, precedence, naming, and sizing conventions. |
| `.claude/rules/project/001-architecture.md` | Package layout, shared runtime, tmodule loading, and bot models. |
| `.claude/rules/project/002-file-map.md` | This repository inventory. Update when files move. |
| `.claude/rules/project/003-build-verification.md` | uv, Nix, CI, and verification commands. |
| `.claude/rules/project/004-code-style.md` | Python/Nix packaging, containers, and comments. |
| `.claude/rules/project/005-observability.md` | Sentry environment, breadcrumbs, and release rules. |
| `.claude/rules/operations/100-local-dev.md` | Local dev bot setup, login, run, and teardown. |
