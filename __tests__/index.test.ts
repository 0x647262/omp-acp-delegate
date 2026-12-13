import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AcpRunOptions } from "../src/acp-runner.ts";
import type {
  HostExtensionAPI,
  HostExtensionContext,
  HostSessionEntry,
  HostToolDefinition,
} from "../src/host-types.ts";
import { ACP_SESSION_ENTRY_TYPE } from "../src/session-binding.ts";

const mocks = vi.hoisted(() => ({ runAcpTask: vi.fn() }));

vi.mock("../src/acp-runner.ts", () => ({
  runAcpTask: mocks.runAcpTask,
}));

import acpAdapter from "../index.ts";

interface CapturedCommand {
  handler(args: string, ctx: HostExtensionContext): Promise<void> | void;
}

type EventHandler = (event: unknown, ctx: HostExtensionContext) => void | Promise<void>;

function harness(options: { withTypebox?: boolean } = {}) {
  const branch: HostSessionEntry[] = [];
  const appended: Array<{ customType: string; data: unknown }> = [];
  const handlers = new Map<string, EventHandler[]>();
  const notify = vi.fn();
  const setLabel = vi.fn();
  let tool: HostToolDefinition<{ task: string }> | undefined;
  let command: CapturedCommand | undefined;

  const pi: HostExtensionAPI = {
    ...(options.withTypebox
      ? {
          typebox: {
            Type: {
              Object: (props, opts) => ({ type: "object", properties: props, ...opts, __typebox: true }),
              String: opts => ({ type: "string", ...opts, __typebox: true }),
            },
          },
        }
      : {}),
    setLabel,
    registerTool(value) {
      tool = value as unknown as HostToolDefinition<{ task: string }>;
    },
    registerCommand(name, value) {
      if (name === "acp") command = value;
    },
    appendEntry(customType, data) {
      appended.push({ customType, data });
      branch.push({
        type: "custom",
        id: `entry-${branch.length}`,
        parentId: branch.at(-1)?.id ?? null,
        timestamp: "2026-01-01T00:00:00.000Z",
        customType,
        data,
      });
    },
    on(name, handler) {
      handlers.set(name, [...(handlers.get(name) ?? []), handler]);
    },
  };

  const ctx: HostExtensionContext = {
    cwd: process.cwd(),
    mode: "tui",
    hasUI: true,
    ui: { notify, select: vi.fn(async () => undefined) },
    sessionManager: { getBranch: () => [...branch] },
  };

  acpAdapter(pi);
  if (!tool || !command) throw new Error("Extension registrations were not captured");
  return { appended, branch, command, ctx, handlers, notify, setLabel, tool };
}

beforeEach(() => {
  mocks.runAcpTask.mockReset();
  mocks.runAcpTask.mockImplementation(async (options: AcpRunOptions) => {
    if (!options.sessionId) {
      options.onSessionEstablished?.({ sessionId: "persisted-session", resumable: true });
    }
    return {
      text: "done",
      details: { agent: "Fixture", cwd: options.cwd, updates: [], stopReason: "end_turn" },
    };
  });
});

describe("extension session binding wiring", () => {
  it("registers an essential tool using pi.typebox when provided and JSON Schema fallback otherwise", () => {
    const omp = harness({ withTypebox: true });
    expect(omp.setLabel).toHaveBeenCalledWith("ACP Delegate");
    expect(omp.tool.loadMode).toBe("essential");
    expect(omp.tool.parameters).toMatchObject({ __typebox: true });

    const fallback = harness({ withTypebox: false });
    expect(fallback.tool.parameters).toEqual({
      type: "object",
      properties: {
        task: {
          type: "string",
          minLength: 1,
          description: "Complete task for the ACP agent",
        },
      },
      required: ["task"],
      additionalProperties: false,
    });
  });

  it("persists a new resumable session and supplies it to the next serialized invocation", async () => {
    const { appended, ctx, tool } = harness();

    await tool.execute("first", { task: "initial task" }, undefined, undefined, ctx);
    await tool.execute("second", { task: "follow-up" }, undefined, undefined, ctx);

    expect(appended).toHaveLength(1);
    expect(appended[0]).toMatchObject({
      customType: ACP_SESSION_ENTRY_TYPE,
      data: { kind: "binding", sessionId: "persisted-session", cwd: process.cwd() },
    });
    expect((mocks.runAcpTask.mock.calls[0]![0] as AcpRunOptions).sessionId).toBeUndefined();
    expect((mocks.runAcpTask.mock.calls[1]![0] as AcpRunOptions).sessionId)
      .toBe("persisted-session");
  });

  it("does not persist a session when the initialized agent cannot resume", async () => {
    mocks.runAcpTask.mockImplementationOnce(async (options: AcpRunOptions) => {
      options.onSessionEstablished?.({ sessionId: "one-shot", resumable: false });
      return {
        text: "done",
        details: { agent: "Fixture", cwd: options.cwd, updates: [], stopReason: "end_turn" },
      };
    });
    const { appended, ctx, tool } = harness();

    await tool.execute("first", { task: "one-shot task" }, undefined, undefined, ctx);

    expect(appended).toHaveLength(0);
  });

  it("implements /acp status, reset, and unknown-argument usage without deleting sessions", async () => {
    const { appended, command, ctx, notify, tool } = harness();
    await tool.execute("first", { task: "initial task" }, undefined, undefined, ctx);

    await command.handler("", ctx);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("branch session: bound"), "info");

    await command.handler("new", ctx);
    expect(appended.at(-1)).toEqual({
      customType: ACP_SESSION_ENTRY_TYPE,
      data: { version: 1, kind: "reset" },
    });
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("next delegation"), "info");

    const count = appended.length;
    await command.handler("unexpected", ctx);
    expect(appended).toHaveLength(count);
    expect(notify).toHaveBeenLastCalledWith("Usage: /acp [new]", "warning");
  });

  it("rejects /acp new while delegation work is active", async () => {
    let resolveTask: (() => void) | undefined;
    mocks.runAcpTask.mockImplementationOnce(async (options: AcpRunOptions) => {
      await new Promise<void>(resolve => { resolveTask = resolve; });
      return {
        text: "done",
        details: { agent: "Fixture", cwd: options.cwd, updates: [], stopReason: "end_turn" },
      };
    });
    const { appended, command, ctx, notify, tool } = harness();

    const pending = tool.execute("first", { task: "pending task" }, undefined, undefined, ctx);
    await vi.waitFor(() => expect(mocks.runAcpTask).toHaveBeenCalledOnce());
    try {
      await command.handler("new", ctx);

      expect(appended).toHaveLength(0);
      expect(notify).toHaveBeenLastCalledWith(
        "Cannot reset ACP collaboration while delegation work is active or queued. Wait for all active and queued work to finish.",
        "warning",
      );
    } finally {
      resolveTask?.();
      await pending;
    }
  });

  it("appends tombstones after forks, OMP branches/clears, and tree navigation only", async () => {
    const { appended, ctx, handlers } = harness();
    const start = handlers.get("session_start")![0]!;
    const branch = handlers.get("session_branch")![0]!;
    const sw = handlers.get("session_switch")![0]!;
    const clear = handlers.get("session_clear")![0]!;
    const tree = handlers.get("session_tree")![0]!;

    await start({ type: "session_start" }, ctx);
    await start({ type: "session_start", reason: "resume" }, ctx);
    await sw({ type: "session_switch", reason: "resume" }, ctx);
    expect(appended).toHaveLength(0);

    await start({ type: "session_start", reason: "fork" }, ctx);
    await branch({ type: "session_branch", reason: "fork" }, ctx);
    await sw({ type: "session_switch", reason: "fork" }, ctx);
    await clear({ type: "session_clear" }, ctx);
    await tree({ type: "session_tree", newLeafId: "new", oldLeafId: "old" }, ctx);

    expect(appended).toHaveLength(5);
    expect(appended.every(item => (
      item.customType === ACP_SESSION_ENTRY_TYPE &&
      (item.data as { kind?: string }).kind === "reset"
    ))).toBe(true);
  });
});
