# Tokless Upstream Unified Agent Instructions Reference

Source: `https://github.com/HoangP8/tokless` (`internal/util/agent_instructions.md` & `.cursor/rules/*.mdc`)

## Skills & Tools Summary

- **Principles** — think before coding, simplicity first, surgical changes, goal-driven verification.
- **Response Style (`caveman`)** — terse prose, ASD-STE100 clarity, full technical accuracy, auto-clarity on security/irreversible steps.
- **Build Discipline (`ponytail`)** — 7-rung reuse-first ladder, root-cause bug fixes, preserve trust-boundary validation.
- **Code Index (`codegraph`)** — `codegraph_explore` for structure, call paths, dependencies, and blast radius when `.codegraph/` / MCP is available.
- **Context Tools (`context-mode`)** — `ctx_execute`, `ctx_batch`, `ctx_index`, `ctx_search` for large log or multi-source analysis when MCP is available.
- **Project Memory (`projectmem`)** — `log_issue`, `record_attempt`, `record_fix`, `add_decision`, `add_note` in `.projectmem/` (append-only `events.jsonl`, never log secrets or PII).

## The 7-Rung Ponytail Ladder

1. **Does this need to exist at all?** (YAGNI)
2. **Already in this codebase?** Reuse existing helpers, types, components, and services.
3. **Stdlib does it?** Use standard library primitives.
4. **Native platform feature covers it?** HTML/CSS/SQL constraints before custom JS/app code.
5. **Already-installed dependency solves it?** Reuse existing `package.json` dependencies before adding new ones.
6. **Can it be one line?** Keep it concise without sacrificing edge-case correctness.
7. **Minimum working code** with a runnable verification check on non-trivial logic.
