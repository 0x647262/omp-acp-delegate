import type { HostRenderComponent, HostTheme, HostToolResult } from "./host-types.ts";
import { lifecycleFromPartial } from "./lifecycle.ts";
import type { AcpDelegateDetails } from "./update-collector.ts";

const COLLAPSED_LINES = 3;
const COLLAPSED_CHARS = 360;

// Matches OSC, DCS/SOS/PM/APC, CSI, and single-character ESC sequences.
const TERMINAL_SEQUENCE_RE = new RegExp(
  [
    "\\x1b\\][^\\x07\\x1b]*(?:\\x07|\\x1b\\\\)",
    "\\x1b[PX^_][\\s\\S]*?(?:\\x1b\\\\|$)",
    "\\x1b\\[[0-?]*[ -/]*[@-~]",
    "\\x1b[@-Z\\\\-_]",
    "\\x9b[0-?]*[ -/]*[@-~]",
  ].join("|"),
  "g",
);

interface DelegateArgs {
  task?: string;
}

interface RenderContext {
  readonly lastComponent?: unknown;
  readonly executionStarted?: boolean;
  readonly expanded?: boolean;
  readonly isError?: boolean;
}

interface RenderOptions {
  readonly expanded?: boolean;
  readonly isPartial?: boolean;
  readonly cancelled?: boolean;
  readonly isError?: boolean;
  readonly executionStarted?: boolean;
}

const PLAIN_THEME: HostTheme = {
  bold: text => text,
  fg: (_color, text) => text,
};

function isTheme(value: unknown): value is HostTheme {
  return (
    value !== null &&
    typeof value === "object" &&
    typeof (value as Partial<HostTheme>).fg === "function" &&
    typeof (value as Partial<HostTheme>).bold === "function"
  );
}

function rowsComponent(content: string): HostRenderComponent {
  const rawLines = content.split("\n");
  return {
    render(width: number): string[] {
      const limit = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
      if (!limit) return rawLines;
      const out: string[] = [];
      for (const line of rawLines) {
        if (line.length <= limit) {
          out.push(line);
          continue;
        }
        // Preserve ANSI-styled lines as-is when width is large enough; otherwise
        // slice plain lines cleanly without throwing.
        if (line.includes("\x1b")) {
          out.push(line);
          continue;
        }
        for (let i = 0; i < line.length; i += limit) {
          out.push(line.slice(i, i + limit));
        }
      }
      return out;
    },
  };
}

export function sanitizeTerminalText(value: string): string {
  const withoutTerminalSequences = value
    .replace(/\r\n?/g, "\n")
    .replace(TERMINAL_SEQUENCE_RE, "");
  let safe = "";
  for (const character of withoutTerminalSequences) {
    const codePoint = character.codePointAt(0);
    if (
      character === "\n" ||
      character === "\t" ||
      (codePoint !== undefined &&
        codePoint >= 0x20 &&
        codePoint !== 0x7f &&
        !(codePoint >= 0x80 && codePoint <= 0x9f) &&
        !(codePoint >= 0xd800 && codePoint <= 0xdfff) &&
        !(codePoint >= 0xfff9 && codePoint <= 0xfffb))
    ) {
      safe += character;
    }
  }
  return safe.trim();
}

export function displayText(value: string, expanded: boolean): {
  readonly text: string;
  readonly truncated: boolean;
} {
  const full = sanitizeTerminalText(value);
  if (expanded || !full) return { text: full, truncated: false };

  const lines = full.split("\n");
  let preview = lines.slice(0, COLLAPSED_LINES).join("\n");
  let truncated = lines.length > COLLAPSED_LINES;
  if (preview.length > COLLAPSED_CHARS) {
    preview = preview.slice(0, COLLAPSED_CHARS).trimEnd();
    truncated = true;
  }
  return { text: preview, truncated };
}

function expandSuffix(theme: HostTheme): string {
  return theme.fg("muted", "\n… (toggle tool details to expand)");
}

function styledStatus(
  status: "Starting" | "Running" | "Waiting for permission" | "Completed" | "Failed" | "Cancelled",
  theme: HostTheme,
): string {
  const color = status === "Completed"
    ? "success"
    : status === "Failed"
      ? "error"
      : status === "Cancelled" || status === "Waiting for permission"
        ? "warning"
        : "accent";
  return theme.fg(color, status);
}

function textOutput(result: HostToolResult<AcpDelegateDetails>): string {
  return result.content
    .filter((content): content is { type: "text"; text: string } =>
      content.type === "text" && typeof content.text === "string"
    )
    .map(content => content.text)
    .join("\n");
}

export const acpDelegateRenderers = {
  /**
   * Compatible with both:
   * - OMP: renderCall(args, options, theme)
   * - Pi:  renderCall(args, theme, context)
   */
  renderCall(
    args: DelegateArgs,
    arg2: RenderOptions | HostTheme,
    arg3?: HostTheme | RenderContext,
  ): HostRenderComponent {
    const theme = isTheme(arg3) ? arg3 : isTheme(arg2) ? arg2 : PLAIN_THEME;
    const context: RenderOptions & RenderContext = isTheme(arg3)
      ? (arg2 as RenderOptions) ?? {}
      : (arg3 as RenderContext) ?? {};

    let content = theme.fg("toolTitle", theme.bold("ACP Delegate"));
    if (context.executionStarted === false) {
      content += theme.fg("muted", " · ") + styledStatus("Starting", theme);
    }

    const task = displayText(args?.task ?? "", context.expanded === true);
    content += "\n" + theme.fg("muted", "Task: ") + theme.fg("toolOutput", task.text || "(empty)");
    if (task.truncated) content += expandSuffix(theme);
    return rowsComponent(content);
  },

  /**
   * Compatible with both:
   * - OMP: renderResult(result, options, theme, args?)
   * - Pi:  renderResult(result, options, theme, context)
   */
  renderResult(
    result: HostToolResult<AcpDelegateDetails>,
    options: RenderOptions,
    themeArg?: HostTheme,
    contextArg?: RenderContext | DelegateArgs,
  ): HostRenderComponent {
    const theme = isTheme(themeArg) ? themeArg : PLAIN_THEME;
    const context = (contextArg && typeof contextArg === "object" ? contextArg : {}) as RenderContext;
    const expanded = options?.expanded === true || context.expanded === true;

    if (options?.isPartial) {
      const active = lifecycleFromPartial(result);
      const status = active === "waiting_permission"
        ? "Waiting for permission"
        : active === "starting"
          ? "Starting"
          : "Running";
      return rowsComponent(
        theme.fg("muted", "Status: ") + styledStatus(status, theme),
      );
    }

    const cancelled = result.details?.cancelled === true || options?.cancelled === true;
    const isError = context.isError === true || options?.isError === true;
    const status = isError ? "Failed" : cancelled ? "Cancelled" : "Completed";
    let content = theme.fg("muted", "Status: ") + styledStatus(status, theme);

    if (status === "Completed") {
      const output = displayText(textOutput(result), expanded);
      if (output.text) {
        content += "\n" + theme.fg("muted", "Result: ") + theme.fg("toolOutput", output.text);
        if (output.truncated) content += expandSuffix(theme);
      }
    }
    return rowsComponent(content);
  },
};
