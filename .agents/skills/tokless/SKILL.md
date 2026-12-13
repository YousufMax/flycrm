---
name: tokless
description: Use on coding, debugging, refactoring, and multi-file engineering tasks to apply HoangP8/tokless coding discipline — Karpathy-style Principles (think, simplify, edit surgically, verify), Ponytail Build Discipline (7-rung reuse-first ladder), Caveman terse technical clarity, and coordinated CodeGraph / Context-Mode / ProjectMem / RTK workflows.
---

# Tokless — Unified Coding Harness Discipline & Efficiency Skill

Official upstream: `https://github.com/HoangP8/tokless`

Apply this skill during coding, debugging, architecture exploration, and multi-file implementation tasks to keep diffs surgical, reuse existing project primitives, minimize context/token waste, and verify every change with concrete evidence.

---

## 1. Core Engineering Principles (`principles`)

### Think Before Coding
- **Do not guess silently**: State assumptions explicitly; if multiple interpretations exist or requirements are ambiguous, ask before writing speculative code.
- **Push back toward simplicity**: If a 30-line reuse solves what a 300-line abstraction would complicate, prefer and propose the simpler path.

### Simplicity First
- Write the minimum code that solves the requested task completely.
- No abstractions for single-use code, no unrequested configuration flags, and no speculative scaffolding.

### Surgical Changes
- **Touch only what traces directly to the user's request**: Do not reformat, rename, or refactor unrelated adjacent code.
- Match existing project conventions (`apps/api` NestJS + Prisma, `apps/web` Next.js 15 App Router + Tailwind + `#E2136E` brand tokens, `packages/shared` Zod & types).
- Clean up imports/variables made unused by **your** edit; leave pre-existing unrelated code untouched unless asked.

### Goal-Driven Execution
- Convert every task into explicit, runnable verification checks (`Step -> Verify`):
  1. Edit/Implement -> Verify TypeScript (`tsc --noEmit`), build (`nest build` / `next build`), unit tests (`jest --runInBand`), or live HTTP/Browser QA.
  2. Loop until verified with real output before claiming completion.

---

## 2. Build Discipline — The 7-Rung Ladder (`ponytail`)

Climb **after** reading the relevant files and understanding root causes, stopping at the highest rung that holds:

1. **Does this need to exist at all?** Skip speculative extras (YAGNI) while preserving full requested UI/UX and business scope.
2. **Already in this codebase?** Check `packages/shared`, `apps/web/src/components/ui/`, `apps/web/src/components/crm/`, and existing NestJS services before writing new helpers.
3. **Standard library covers it?** Use built-in Node.js / Web / TypeScript APIs.
4. **Native platform feature covers it?** Prefer semantic HTML, CSS/Tailwind utilities, and PostgreSQL/Prisma constraints over custom JS state machines.
5. **Already-installed dependency solves it?** Reuse installed workspace packages (`lucide-react`, `framer-motion`, `zod`, `@prisma/client`, `class-variance-authority`) before adding dependencies.
6. **Can it be concise?** Prefer clear, minimal expressions.
7. **Write minimum working code** — and **never** simplify away input validation at trust boundaries, RBAC/auth guards, data-loss protection, or accessibility.

**Bug-Fix Rule:** Fix the root cause, not the symptom. Search all callers before patching so sibling call sites are not left broken.

---

## 3. Terse Technical Communication (`caveman` + Auto-Clarity)

- **Cut fluff, keep 100% technical substance**: Drop pleasantries, hedging, filler words, and tool-call narration.
- **Reply in the user's dominant language** (e.g., Bengali when requested in Bengali/Banglish) while keeping code identifiers, CLI commands, file links, HTTP statuses, and exact error strings verbatim.
- **Auto-Clarity Override**: Use full, unambiguous sentences whenever communicating security warnings, destructive/irreversible confirmations, or multi-step operational instructions where omitted conjunctions could cause misreading.
- Write persisted artifacts (code, comments, commit messages, docs, migrations) in normal, standard prose.

---

## 4. Coordinated Tool Suite (`tokless` Ecosystem)

When the optional `tokless` CLI and companion tools are installed on the machine:

| Tool | Role & When to Use |
| :--- | :--- |
| **`rtk`** | Prefix high-output CLI commands (`rtk git ...`, `rtk jest`, `rtk tsc`, `rtk next build`) when `rtk` is on `PATH` (see the `rtk` skill). |
| **`codegraph`** | If `.codegraph/` or `codegraph` MCP is active, call `codegraph_explore` first for symbol callers, data flows, and blast-radius analysis. Initialize once via `tokless index` on large repos if `tokless` CLI is installed. |
| **`context-mode`** | If `ctx_*` MCP tools (`ctx_execute`, `ctx_batch`, `ctx_index`, `ctx_search`) are active, analyze huge logs or multi-file outputs in sandbox so only distilled stdout enters context. |
| **`projectmem`** | If `.projectmem/` MCP writers (`log_issue`, `record_attempt`, `record_fix`, `add_decision`, `add_note`) are active, record root causes, verified fixes, and architectural gotchas (never log secrets or customer PII). |

### Optional Local CLI Setup Reference (User-Run Only)

If the user asks how to install the standalone `tokless` binary on Windows/macOS/Linux:

```powershell
# Windows PowerShell (run by user in their own terminal if desired)
irm https://raw.githubusercontent.com/HoangP8/tokless/main/scripts/install.ps1 | iex

# Check status or wire specific non-proxy tools for Antigravity
tokless doctor
tokless --agents antigravity --tools principles,ponytail,caveman,rtk,codegraph
```

For full verbatim upstream rule definitions, read [agent-instructions.md](./references/agent-instructions.md).
