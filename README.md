# omp-acp-delegate

An **Oh My Pi (OMP)** and **Pi** plugin that delegates focused tasks to **Agent Client Protocol (ACP) v1** coding agents over `stdio`—defaulting to **Google Antigravity (`agy acp`)**.

Each OMP branch binds to one resumable ACP session (`session/new` → `session/resume`) while running each invocation as a bounded child process. The plugin also ships an OMP-optimized **`omp-acp-delegate` skill** (`skills/omp-acp-delegate/SKILL.md`) that is automatically discovered by OMP so the main agent knows when and how to delegate cleanly.

> Derived from [`SyJarvis/pi-acp-delegate`](https://github.com/SyJarvis/pi-acp-delegate) (MIT) and adapted for standalone `omp` binaries (removing bare `typebox` / `@earendil-works/pi-tui` runtime imports, wiring OMP session lifecycle events, native approval dialogs, `OMP_ACP_*` configuration, and bundled OMP skill discovery).

---

## Requirements

- **Oh My Pi (`omp`)** (tested on `omp v19.6.0+`) or **Pi** (Node.js 20+)
- An ACP v1 stdio agent installed and authenticated on `PATH`—by default **Google Antigravity CLI (`agy`)**:
  ```sh
  agy login
  ```

---

## Installation (OMP)

### Option 1: Install directly from GitHub (recommended)

OMP's embedded Bun installs the package and its `@agentclientprotocol/sdk` dependency automatically and registers both the extension (`./index.ts`) and the bundled `omp-acp-delegate` skill:

```sh
omp plugin install github:0x647262/omp-acp-delegate
```

To upgrade later:

```sh
omp plugin upgrade omp-acp-delegate
```

### Option 2: Local checkout + link (for development)

```sh
git clone https://github.com/0x647262/omp-acp-delegate.git
cd omp-acp-delegate
npm install
omp plugin link .
```

### Option 3: One-off run without installing

```sh
git clone https://github.com/0x647262/omp-acp-delegate.git
cd omp-acp-delegate
npm install
omp -e .
```

### Verify installation in OMP

Launch `omp`, then run:

- `/acp` — confirms the resolved ACP agent command (`agy acp` by default), active/queued counts, and branch session status.
- `/skill:omp-acp-delegate` — invokes the bundled OMP delegation skill (OMP also auto-discovers it in the system prompt skill catalog via `omp-plugins`).

---

## Configuration

With no environment variables set, `omp-acp-delegate` defaults to `agy acp` (`Antigravity ACP`).

Override behavior with `OMP_ACP_*` environment variables (legacy `PI_ACP_*` variables are also honored as fallbacks):

| Variable (Legacy Alias) | Meaning | Default |
| --- | --- | --- |
| `OMP_ACP_COMMAND` (`PI_ACP_COMMAND`) | Executable used to start the ACP agent | `agy` |
| `OMP_ACP_ARGS` (`PI_ACP_ARGS`) | JSON array of string arguments (requires `OMP_ACP_COMMAND`) | `["acp"]` |
| `OMP_ACP_ENV` (`PI_ACP_ENV`) | JSON object of extra/override env vars for the child | `{}` |
| `OMP_ACP_LABEL` (`PI_ACP_LABEL`) | Display label shown in status and tool output | `Antigravity ACP` (or command) |

### Examples

**Antigravity with sandbox enabled (PowerShell):**

```powershell
$env:OMP_ACP_COMMAND = "agy"
$env:OMP_ACP_ARGS = '["acp", "--sandbox"]'
$env:OMP_ACP_LABEL = "Antigravity ACP (sandbox)"
omp
```

**Antigravity with sandbox enabled (bash/zsh):**

```sh
export OMP_ACP_COMMAND=agy
export OMP_ACP_ARGS='["acp","--sandbox"]'
export OMP_ACP_LABEL='Antigravity ACP (sandbox)'
omp
```

**Any other ACP v1 agent (e.g. Codex ACP):**

```sh
export OMP_ACP_COMMAND=codex-acp
export OMP_ACP_ARGS='[]'
export OMP_ACP_LABEL='Codex ACP'
omp
```

---

## Commands, Tool & Skill

- **Tool: `acp_delegate`** (`loadMode: "essential"`) — exposed top-level in OMP; accepts `{ task: string }` and delegates the task to the configured ACP collaborator.
- **Slash commands:**
  - `/acp` — prints the active agent configuration, queue counts, and branch session binding state.
  - `/acp new` — appends a branch-local reset marker (when idle) so the next `acp_delegate` call starts a fresh ACP session.
- **Skill: `omp-acp-delegate`** (`skills/omp-acp-delegate/SKILL.md`) — automatically discovered by OMP's `omp-plugins` provider. Guides OMP on when to delegate vs. stay native, how to write self-contained briefs, session hygiene, and post-delegation verification.

---

## Permissions, Sessions & Safety

- **Dynamic permissions:** Incoming ACP `session/request_permission` requests display the tool call's sanitized title, kind, and file location in OMP's native approval selector (`ctx.ui.select(..., { signal, approval: true })`) and return the exact `optionId` chosen. It never auto-approves. Dismissed prompts, aborts, stale invocations, or headless modes return ACP `cancelled`.
- **No ACP client FS/terminal escalation:** The adapter advertises empty `clientCapabilities`, so the ACP agent runs strictly inside its own tool loop and permissions model.
- **Branch isolation:** Session bindings are persisted as versioned custom entries (`pi-acp-delegate/session`) containing only the ACP session ID, absolute `cwd`, and a SHA-256 hash of `(source, command, args)`—never env vars or credentials. Forking/branching (`session_branch`, `session_switch` fork, `session_start` fork), clearing (`session_clear`), or tree navigation (`session_tree`) automatically writes a reset marker so separate branches never collide on the same ACP thread.
- **Protocol compliance:** Uses the unmodified local `agy` binary via its official `agy acp` stdio interface and native authentication (`agy login`).

---

## Development & Validation

```sh
npm install
npm run typecheck
npm test
```

## License

MIT — see [LICENSE](LICENSE). Upstream credit to [SyJarvis/pi-acp-delegate](https://github.com/SyJarvis/pi-acp-delegate).
