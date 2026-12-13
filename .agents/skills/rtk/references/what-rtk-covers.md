# What RTK Optimizes — Command Reference

Source: `https://github.com/rtk-ai/rtk` (`docs/guide/resources/what-rtk-covers.md`)

## Git & GitHub CLI

| Command | Optimization Applied |
| :--- | :--- |
| `rtk git status` | Compact stat format grouped by state (~76% reduction) |
| `rtk git log` | Hash + author + subject only (~92% reduction) |
| `rtk git diff` / `rtk git show` | Reduced context, boilerplate headers stripped |
| `rtk git stash list` | Compact one-line summary per stash |
| `rtk git ls-tree --name-only` | Consecutive paths grouped by directory |
| `rtk gh pr view` / `checks` | Strips ASCII art & noise; highlights failed checks (~87% reduction) |
| `rtk gh run list` / `issue view` | Compact workflow summary / clean body text |

## JavaScript, TypeScript, Next.js & Prisma (Fly Foreign Monorepo Stack)

| Command | Optimization Applied |
| :--- | :--- |
| `rtk jest` / `rtk vitest` | Shows failing suites & assertions only; suppresses passing noise (~90% reduction) |
| `rtk tsc` | TypeScript errors grouped cleanly by file |
| `rtk eslint` | Lint violations grouped by rule |
| `rtk next build` | Route bundle summary + build/type errors only |
| `rtk prisma migrate` | Clean migration status summary |
| `rtk pnpm list` / `outdated` | Compact dependency tree / `package + current + latest` |
| `rtk playwright test` | Failures + trace links only |

## Databases, Containers, Python, Go & Rust

| Command | Optimization Applied |
| :--- | :--- |
| `rtk psql` | Clean query results without ASCII border decoration |
| `rtk curl` | Response body only, verbose transfer headers stripped |
| `rtk docker ps` / `images` | Essential columns (`name`, `image`, `status`, `port`, `size`) |
| `rtk docker logs` / `compose logs` | Deduplicated recent log lines |
| `rtk pytest` / `ruff check` / `mypy` | Failures & grouped diagnostics only |
| `rtk cargo test` / `build` / `clippy` | Failures, errors, and file-grouped warnings only |
| `rtk go test` / `go build` | Failures & compiler errors only |

## Recovery & Inspection Commands

- `rtk gain` — cumulative token & byte savings dashboard
- `rtk gain --history` — command-by-command savings log
- `rtk discover` — scan shell history for missed token-saving commands
- `rtk bypass <cmd>` — run unfiltered raw output when full logs are required
