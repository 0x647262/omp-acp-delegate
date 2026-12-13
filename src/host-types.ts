export interface HostTheme {
  bold(text: string): string;
  fg(color: string, text: string): string;
}

export interface HostRenderComponent {
  render(width: number): string[];
}

export interface HostToolContentPart {
  readonly type: string;
  readonly text?: string;
}

export interface HostToolResult<TDetails = unknown> {
  readonly content: Array<{ type: "text"; text: string } | HostToolContentPart>;
  readonly details?: TDetails;
}

export interface HostSessionEntry {
  readonly type: string;
  readonly id?: string;
  readonly parentId?: string | null;
  readonly timestamp?: string;
  readonly customType?: string;
  readonly data?: unknown;
}

export interface HostUi {
  notify(message: string, level?: "info" | "warning" | "error"): void;
  select(
    title: string,
    options: string[],
    config?: { signal?: AbortSignal; approval?: boolean },
  ): Promise<string | undefined>;
}

export interface HostExtensionContext {
  readonly cwd: string;
  readonly mode?: string;
  readonly hasUI: boolean;
  readonly ui: HostUi;
  readonly sessionManager: {
    getBranch(): readonly HostSessionEntry[];
  };
}

export interface HostTypeBoxBuilder {
  Object(
    properties: Record<string, unknown>,
    options?: Record<string, unknown>,
  ): unknown;
  String(options?: Record<string, unknown>): unknown;
}

export interface HostToolDefinition<TParams = Record<string, unknown>, TDetails = unknown> {
  readonly name: string;
  readonly label: string;
  readonly description: string;
  readonly promptSnippet?: string;
  readonly promptGuidelines?: string[];
  readonly loadMode?: "essential" | "discoverable";
  readonly parameters: unknown;
  execute(
    toolCallId: string,
    params: TParams,
    signal: AbortSignal | undefined,
    onUpdate: ((partial: HostToolResult<TDetails>) => void) | undefined,
    ctx: HostExtensionContext,
  ): Promise<HostToolResult<TDetails>>;
  renderCall?: (...args: never[]) => HostRenderComponent | undefined;
  renderResult?: (...args: never[]) => HostRenderComponent | undefined;
}

export interface HostCommandDefinition {
  readonly description: string;
  handler(args: string, ctx: HostExtensionContext): Promise<void> | void;
}

export interface HostExtensionAPI {
  readonly typebox?: { readonly Type?: HostTypeBoxBuilder };
  setLabel?(label: string): void;
  registerTool<TParams = Record<string, unknown>, TDetails = unknown>(
    tool: HostToolDefinition<TParams, TDetails>,
  ): void;
  registerCommand(name: string, command: HostCommandDefinition): void;
  appendEntry(customType: string, data: unknown): void;
  on(event: string, handler: (event: unknown, ctx: HostExtensionContext) => void | Promise<void>): void;
}
