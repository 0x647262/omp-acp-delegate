export const ENV_COMMAND = "OMP_ACP_COMMAND";
export const ENV_ARGS = "OMP_ACP_ARGS";
export const ENV_ENV = "OMP_ACP_ENV";
export const ENV_LABEL = "OMP_ACP_LABEL";

export const LEGACY_ENV_COMMAND = "PI_ACP_COMMAND";
export const LEGACY_ENV_ARGS = "PI_ACP_ARGS";
export const LEGACY_ENV_ENV = "PI_ACP_ENV";
export const LEGACY_ENV_LABEL = "PI_ACP_LABEL";

export const DEFAULT_AGY_COMMAND = "agy";
export const DEFAULT_AGY_ARGS: readonly string[] = ["acp"];
export const DEFAULT_AGY_LABEL = "Antigravity ACP";

export interface AgentConfig {
  readonly label: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly source: "agy-default" | "environment";
}

function pickEnv(
  env: NodeJS.ProcessEnv,
  primary: string,
  legacy: string,
): { value: string | undefined; name: string } {
  if (env[primary] !== undefined) return { value: env[primary], name: primary };
  if (env[legacy] !== undefined) return { value: env[legacy], name: legacy };
  return { value: undefined, name: primary };
}

function parseStringArray(value: string | undefined, name: string): string[] {
  if (value === undefined || value.trim() === "") return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(name + " must be a JSON array of strings");
  }
  if (!Array.isArray(parsed) || parsed.some(item => typeof item !== "string")) {
    throw new Error(name + " must be a JSON array of strings");
  }
  return parsed;
}

function parseStringMap(value: string | undefined, name: string): Record<string, string> {
  if (value === undefined || value.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(name + " must be a JSON object with string values");
  }
  if (parsed === null || Array.isArray(parsed) || typeof parsed !== "object") {
    throw new Error(name + " must be a JSON object with string values");
  }
  const entries = Object.entries(parsed);
  if (entries.some(([, item]) => typeof item !== "string")) {
    throw new Error(name + " must be a JSON object with string values");
  }
  return Object.fromEntries(entries) as Record<string, string>;
}

export function resolveAgentConfig(env: NodeJS.ProcessEnv = process.env): AgentConfig {
  const commandEnv = pickEnv(env, ENV_COMMAND, LEGACY_ENV_COMMAND);
  const argsEnv = pickEnv(env, ENV_ARGS, LEGACY_ENV_ARGS);
  const envMapEnv = pickEnv(env, ENV_ENV, LEGACY_ENV_ENV);
  const labelEnv = pickEnv(env, ENV_LABEL, LEGACY_ENV_LABEL);

  const command = commandEnv.value?.trim();
  const args = parseStringArray(argsEnv.value, argsEnv.name);
  const childEnv = parseStringMap(envMapEnv.value, envMapEnv.name);
  const configuredLabel = labelEnv.value?.trim();

  if (command) {
    return {
      label: configuredLabel || command,
      command,
      args,
      env: childEnv,
      source: "environment",
    };
  }
  if (args.length > 0) {
    const requiredCommand = argsEnv.name === LEGACY_ENV_ARGS ? LEGACY_ENV_COMMAND : ENV_COMMAND;
    throw new Error(argsEnv.name + " requires " + requiredCommand);
  }
  return {
    label: configuredLabel || DEFAULT_AGY_LABEL,
    command: DEFAULT_AGY_COMMAND,
    args: [...DEFAULT_AGY_ARGS],
    env: childEnv,
    source: "agy-default",
  };
}

export function formatConfigStatus(config: AgentConfig): string {
  const kind = config.source === "agy-default" ? "default" : "configured";
  return "ACP agent: " + config.label + " (" + kind + "); command: " +
    [config.command, ...config.args].join(" ");
}
