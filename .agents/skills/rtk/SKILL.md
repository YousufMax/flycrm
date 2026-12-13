---
name: rtk
description: Use when running verbose CLI commands (git, jest, tsc, next build, prisma, pnpm, psql, docker, gh) to reduce terminal output token consumption by 60-90% via RTK (Rust Token Killer, rtk-ai/rtk), or when configuring RTK for Antigravity.
---

# RTK — Rust Token Killer Skill (Google Antigravity)

Official upstream: `https://github.com/rtk-ai/rtk`

RTK (`rtk-ai/rtk`) is a zero-dependency Rust CLI proxy that strips ANSI noise, progress spinners, and passing-test boilerplate from 100+ developer commands, cutting command output tokens by **60–90%** while preserving exit codes, warnings, errors, and failure stack traces.

---

## 1. Safe Detection & Execution Protocol (Windows PowerShell & POSIX)

Before prefixing commands with `rtk` in a session, check once whether the `rtk` binary is installed on `PATH`:

```powershell
# Windows PowerShell 5.1 check
if (Get-Command rtk -ErrorAction SilentlyContinue) { rtk --version } else { Write-Output "RTK_NOT_INSTALLED" }
```

- **When `rtk` IS installed on `PATH`**:
  - Prefix external CLI programs with `rtk`:
    - `rtk git status`, `rtk git diff`, `rtk git log -n 10`
    - `rtk npx jest --runInBand` / `rtk node "..\..\node_modules\jest\bin\jest.js" --runInBand`
    - `rtk node "..\..\node_modules\typescript\bin\tsc" --noEmit`
    - `rtk node "..\..\node_modules\next\dist\bin\next" build`
    - `rtk pnpm list`, `rtk pnpm outdated`, `rtk prisma migrate status`
    - `rtk psql ...`, `rtk docker ps`, `rtk gh pr checks`
  - **Do NOT prefix** shell builtins, PowerShell cmdlets (`Set-Location`, `Get-ChildItem`, `Select-String`, `Invoke-WebRequest`, `Stop-Process`, `Get-NetTCPConnection`), or long-running background daemons (`IsDaemon: true` servers like `postgres.exe`, `node dist\src\main.js`, `next start`).
  - Keep `rtk` inside command chains for external binaries:
    ```powershell
    Set-Location "e:\Downloads\Fly Foreign CRM & HRM"; rtk git status; if ($LASTEXITCODE -eq 0) { rtk git diff --stat }
    ```
- **When `rtk` is NOT installed on `PATH`**:
  - Run the native commands directly without failing, and apply RTK-equivalent output hygiene in PowerShell when inspecting large outputs (e.g., `--silent`, `--bail`, `Select-Object -First/-Last`, concise `--stat` flags) without hiding real errors.

---

## 2. Interpreting Condensed RTK Output & Bypass Recovery

- Treat RTK's condensed stdout as the authoritative result — do **not** re-run passing commands just to see verbose boilerplate.
- If a command's filtered output is unexpectedly empty, garbled, or contradicts its exit code, re-run that single command unfiltered with:
  ```powershell
  rtk bypass <command>
  ```
  (or set `$env:RTK_DISABLED = "1"` for a single command).

---

## 3. Token Savings Analytics & Meta Commands

When `rtk` is installed, use these meta commands to inspect token savings:

```powershell
rtk gain                # Overall token & byte savings summary
rtk gain --history      # Per-command savings history (SQLite-backed)
rtk discover            # Identify past commands that RTK can condense
rtk bypass <cmd>        # Execute raw unfiltered command while still tracking
```

---

## 4. Official Installation & Native Antigravity Plugin Wiring (User Reference)

If the user asks to install the `rtk` binary or enable its automatic `PreToolUse` rewrite plugin for Antigravity:

```powershell
# 1. Install official RTK binary on Windows via winget (do NOT confuse with unrelated crates)
winget install rtk-ai.rtk

# 2. Verify installation
rtk --version

# 3. Wire native Antigravity plugin into workspace (.agents/plugins/rtk/)
rtk init --agent antigravity
```

- Workspace plugin path created by `rtk init --agent antigravity`: `.agents/plugins/rtk/` (`plugin.json`, `hooks.json` with `PreToolUse` -> `rtk hook antigravity`, and `rules/AGENTS.md`).
- Preview without writing: `rtk init --agent antigravity --dry-run`
- Uninstall cleanly: `rtk init --agent antigravity --uninstall`

For the full matrix of 100+ commands optimized by RTK, read [what-rtk-covers.md](./references/what-rtk-covers.md).
