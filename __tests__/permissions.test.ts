import type * as acp from "@agentclientprotocol/sdk";
import { describe, expect, it, vi } from "vitest";
import { formatPermissionTitle, requestPermissionFromPi } from "../src/permissions.ts";

const request: acp.RequestPermissionRequest = {
  sessionId: "session",
  toolCall: {
    toolCallId: "call",
    title: "Run operation",
    kind: "execute",
    status: "pending",
  },
  options: [
    { optionId: "first-id", name: "Same", kind: "allow_once" },
    { optionId: "second-id", name: "Same", kind: "reject_once" },
  ],
};

const cancelled: acp.RequestPermissionResponse = { outcome: { outcome: "cancelled" } };

describe("requestPermissionFromPi", () => {
  it("formats sanitized permission titles with title, kind, and location", () => {
    expect(formatPermissionTitle(request)).toBe("ACP permission: Run operation (execute)");
    expect(formatPermissionTitle({
      ...request,
      toolCall: {
        toolCallId: "call-2",
        title: "\x1b[31mUpdate file\x1b[0m",
        kind: "edit",
        locations: [{ path: "src/index.ts" }],
      },
    } as acp.RequestPermissionRequest)).toBe("ACP permission: Update file (edit) — src/index.ts");
    expect(formatPermissionTitle({
      ...request,
      toolCall: {
        toolCallId: "call-3",
        title: "Edit file",
        kind: "edit",
        locations: [{ path: "src/index.ts" }],
      },
    } as acp.RequestPermissionRequest)).toBe("ACP permission: Edit file — src/index.ts");
  });

  it("returns the exact selected option id and passes approval: true", async () => {
    const signal = new AbortController().signal;
    const select = vi.fn(async (_title: string, options: string[]) => options[1]);
    const result = await requestPermissionFromPi(
      request,
      {
        mode: "rpc",
        hasUI: true,
        ui: { select },
      },
      signal,
    );
    expect(result).toEqual({ outcome: { outcome: "selected", optionId: "second-id" } });
    expect(select).toHaveBeenCalledWith(
      "ACP permission: Run operation (execute)",
      ["Same [first-id] (allow_once)", "Same [second-id] (reject_once)"],
      { signal, approval: true },
    );
  });

  it.each([
    { name: "headless", hasUI: false, stale: false, aborted: false, selected: undefined },
    { name: "stale", hasUI: true, stale: true, aborted: false, selected: undefined },
    { name: "aborted", hasUI: true, stale: false, aborted: true, selected: undefined },
    { name: "dismissed", hasUI: true, stale: false, aborted: false, selected: undefined },
  ])("cancels when $name", async ({ hasUI, stale, aborted, selected }) => {
    const controller = new AbortController();
    if (aborted) controller.abort();
    const select = vi.fn(async () => selected);
    const result = await requestPermissionFromPi(
      request,
      { mode: hasUI ? "tui" : "print", hasUI, ui: { select } },
      controller.signal,
      () => !stale,
    );
    expect(result).toEqual(cancelled);
    if (!hasUI || stale || aborted) expect(select).not.toHaveBeenCalled();
  });

  it("cancels when the invocation becomes stale while the dialog is open", async () => {
    let current = true;
    const result = await requestPermissionFromPi(
      request,
      {
        mode: "tui",
        hasUI: true,
        ui: {
          select: async (_title, options) => {
            current = false;
            return options[0];
          },
        },
      },
      new AbortController().signal,
      () => current,
    );
    expect(result).toEqual(cancelled);
  });
});
