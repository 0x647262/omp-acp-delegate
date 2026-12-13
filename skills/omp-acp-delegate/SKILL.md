---
name: omp-acp-delegate
description: Use when delegating bounded coding, research, refactoring, or review tasks from Oh My Pi (OMP) to an external ACP v1 stdio agent such as Google Antigravity (`agy acp`) via the `acp_delegate` tool. Covers when to delegate vs. use OMP's native tools, writing self-contained delegation briefs, managing branch-bound ACP sessions (`/acp`, `/acp new`), and verifying results back in OMP.
---

# OMP ACP Delegation (`acp_delegate`)

This skill guides how OMP's main agent delegates work cleanly to an external Agent Client Protocol (ACP) v1 agent—defaulting to Google Antigravity (`agy acp`)—through the `acp_delegate` tool.

## 1. When to Delegate vs. Stay Native in OMP

**Use OMP's native tools (`read`, `grep`, `find`, `lsp`, `ast_edit`, `debug`, `bash`, `task`) when:**
- The change is a quick, surgical edit across 1–3 known locations.
- You specifically need OMP's built-in LSP refactoring, DAP debugger, AST rewrites, or interactive `eval` cells.
- You need tight back-and-forth visibility into every intermediate file read or shell step.

**Delegate via `acp_delegate` when:**
- The work is a bounded, well-scoped task an independent agent can own end-to-end (implementing a feature/module, multi-file refactor, thorough code review/audit, writing tests, investigating a bug).
- You want the external ACP agent (e.g. Antigravity `agy acp`) to run its own tool loop and return a concise, verified result while keeping OMP's main context clean.
- You want to tap the configured ACP agent's runtime/quota without routing raw completions outside its native CLI.

## 2. How Sessions Work on an OMP Branch

- **One resumable ACP session per OMP branch:** The first `acp_delegate` call on a branch creates an ACP session (`session/new`) and binds its ID to the branch (when the agent advertises `session/resume`, as `agy acp` does).
- **Zero prior OMP context on turn 1:** The ACP agent **cannot** see OMP's conversation history, earlier tool outputs, or memory. Always make the first delegation on a branch completely self-contained.
- **Follow-ups share the branch session:** Subsequent calls on the same branch resume the same ACP session (`session/resume`), so you can ask for refinements, fixes, or follow-up steps without re-explaining everything.
- **Topic switches & forks:**
  - Tell the user to run `/acp` to inspect the active agent command, queue state, and whether the branch has a bound session.
  - Tell the user to run `/acp new` (when idle) to start a fresh ACP thread when pivoting to an unrelated task.
  - Forking, branching, clearing, or navigating the OMP session tree automatically resets the binding so divergent branches never mutate the same ACP session.
- **Serialized execution:** Calls on the same branch run serially. Do **not** edit the same files concurrently in OMP while `acp_delegate` is running.

## 3. Writing High-Signal Delegation Briefs

Structure every `acp_delegate` `task` prompt so the collaborator succeeds in one pass:

```text
Goal:
<Concrete outcome you want achieved.>

Context & Starting Points:
- Relevant files/symbols: <exact repo-relative paths>
- Constraints / conventions: <language, style, invariants, things NOT to touch>

Scope:
- In scope: <what to change or analyze>
- Out of scope: <what to leave alone>

Verification & Output:
- Run: <exact test/typecheck/lint command if applicable>
- Return: <concise summary of changes, files touched, verification results, and any open issues>
```

**Briefing rules:**
1. **Specify read-only vs. write intent explicitly.** If you only want analysis, a plan, or a code review, state `"Do not modify any files — read-only analysis only."`
2. **Pass concrete paths and symptoms**, not vague references like `"fix the bug we just saw"` (the ACP agent did not see OMP's earlier output).
3. **Keep tasks bounded.** Prefer one cohesive deliverable per delegation over sprawling multi-epic asks.
4. **Never pass secrets in the prompt** unless genuinely required; the ACP child inherits the configured environment.

## 4. Verification Loop Back in OMP

Treat every `acp_delegate` return value as an external contributor's report:

1. **Inspect actual workspace state** after write tasks (e.g., `git status` / `git diff` via `bash`, or `read` / `lsp` diagnostics on touched files).
2. **Verify independently** if the agent didn't run tests or if you need OMP's LSP/diagnostics check to confirm zero type or lint regressions.
3. **Follow up concisely** on the same bound ACP session if anything is missing or broken—cite exact file paths, line numbers, and failing test output.

## 5. Permissions & Troubleshooting

- **Interactive approvals:** When the ACP agent requests permission (`session/request_permission`), OMP prompts the user natively via an approval selector. In headless/print mode (`hasUI === false`), permission requests are automatically cancelled.
- **Sandbox mode for `agy acp`:** Recommend setting `OMP_ACP_COMMAND=agy` and `OMP_ACP_ARGS='["acp","--sandbox"]'` when the user wants terminal sandbox restrictions inside `agy`.
- **Auth errors:** If `agy acp` reports missing authentication, the user should sign in once via `agy login` (or `agy acp --login`).
- **Stale/broken resume:** If a resumed session fails after an agent upgrade or workspace move, advise the user to run `/acp new` and re-send a self-contained brief.
