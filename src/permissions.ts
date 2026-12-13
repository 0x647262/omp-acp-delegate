import type * as acp from "@agentclientprotocol/sdk";
import { sanitizeTerminalText } from "./tool-renderer.ts";

const MAX_TITLE_CHARS = 180;

export interface PermissionUi {
  select(
    title: string,
    options: string[],
    config?: { signal?: AbortSignal; approval?: boolean },
  ): Promise<string | undefined>;
}

export interface PermissionContext {
  readonly mode?: string;
  readonly hasUI: boolean;
  readonly ui: PermissionUi;
}

export function formatPermissionTitle(request: acp.RequestPermissionRequest): string {
  const toolCall = request.toolCall as {
    toolCallId?: string;
    title?: string;
    kind?: string;
    locations?: Array<{ path?: string }>;
  };
  const parts: string[] = [];
  const rawTitle = typeof toolCall.title === "string" ? sanitizeTerminalText(toolCall.title) : "";
  const rawKind = typeof toolCall.kind === "string" ? sanitizeTerminalText(toolCall.kind) : "";
  const firstPath = Array.isArray(toolCall.locations)
    ? toolCall.locations.find(loc => typeof loc?.path === "string" && loc.path.trim())?.path
    : undefined;
  const cleanPath = firstPath ? sanitizeTerminalText(firstPath) : "";

  if (rawTitle) {
    parts.push(rawTitle);
  } else if (toolCall.toolCallId) {
    parts.push(sanitizeTerminalText(toolCall.toolCallId));
  } else {
    parts.push("tool call");
  }
  if (rawKind && !rawTitle.toLowerCase().includes(rawKind.toLowerCase())) {
    parts.push(`(${rawKind})`);
  }
  if (cleanPath && !rawTitle.includes(cleanPath)) {
    parts.push(`— ${cleanPath}`);
  }

  const summary = parts.join(" ").replace(/\s+/g, " ").trim();
  const bounded = summary.length <= MAX_TITLE_CHARS
    ? summary
    : summary.slice(0, MAX_TITLE_CHARS - 1).trimEnd() + "…";
  return "ACP permission: " + bounded;
}

export async function requestPermissionFromPi(
  request: acp.RequestPermissionRequest,
  context: PermissionContext,
  signal: AbortSignal,
  isCurrent: () => boolean = () => true,
): Promise<acp.RequestPermissionResponse> {
  const cancelled: acp.RequestPermissionResponse = { outcome: { outcome: "cancelled" } };
  if (signal.aborted || !isCurrent() || !context.hasUI) {
    return cancelled;
  }
  const labels = request.options.map(option =>
    option.name + " [" + option.optionId + "] (" + option.kind + ")"
  );
  const selected = await context.ui.select(
    formatPermissionTitle(request),
    labels,
    { signal, approval: true },
  );
  if (!selected || signal.aborted || !isCurrent()) return cancelled;
  const index = labels.indexOf(selected);
  const option = request.options[index];
  return option
    ? { outcome: { outcome: "selected", optionId: option.optionId } }
    : cancelled;
}
