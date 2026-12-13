import { describe, expect, it } from "vitest";
import {
  DEFAULT_AGY_ARGS,
  DEFAULT_AGY_COMMAND,
  DEFAULT_AGY_LABEL,
  ENV_ARGS,
  ENV_COMMAND,
  ENV_ENV,
  ENV_LABEL,
  LEGACY_ENV_ARGS,
  LEGACY_ENV_COMMAND,
  LEGACY_ENV_ENV,
  LEGACY_ENV_LABEL,
  formatConfigStatus,
  resolveAgentConfig,
} from "../src/config.ts";

describe("resolveAgentConfig", () => {
  it("defaults to Antigravity agy acp when no environment overrides are set", () => {
    const config = resolveAgentConfig({});
    expect(config).toEqual({
      label: DEFAULT_AGY_LABEL,
      command: DEFAULT_AGY_COMMAND,
      args: [...DEFAULT_AGY_ARGS],
      env: {},
      source: "agy-default",
    });
    expect(formatConfigStatus(config)).toBe(
      "ACP agent: Antigravity ACP (default); command: agy acp",
    );
  });

  it("parses OMP_ACP_* command, JSON args, env, and label", () => {
    expect(resolveAgentConfig({
      [ENV_COMMAND]: "/usr/bin/custom-acp-agent",
      [ENV_ARGS]: '["--stdio","--profile","test"]',
      [ENV_ENV]: '{"CUSTOM_AGENT_MODEL":"configured-model"}',
      [ENV_LABEL]: "Custom ACP",
    })).toEqual({
      label: "Custom ACP",
      command: "/usr/bin/custom-acp-agent",
      args: ["--stdio", "--profile", "test"],
      env: { CUSTOM_AGENT_MODEL: "configured-model" },
      source: "environment",
    });
  });

  it("honors legacy PI_ACP_* environment variables and lets OMP_ACP_* take precedence", () => {
    expect(resolveAgentConfig({
      [LEGACY_ENV_COMMAND]: "/usr/bin/legacy-agent",
      [LEGACY_ENV_ARGS]: '["acp"]',
      [LEGACY_ENV_ENV]: '{"FOO":"bar"}',
      [LEGACY_ENV_LABEL]: "Legacy ACP",
    })).toEqual({
      label: "Legacy ACP",
      command: "/usr/bin/legacy-agent",
      args: ["acp"],
      env: { FOO: "bar" },
      source: "environment",
    });

    expect(resolveAgentConfig({
      [LEGACY_ENV_COMMAND]: "/usr/bin/legacy-agent",
      [ENV_COMMAND]: "agy",
      [ENV_ARGS]: '["acp","--sandbox"]',
      [ENV_LABEL]: "Sandbox AGY",
    })).toEqual({
      label: "Sandbox AGY",
      command: "agy",
      args: ["acp", "--sandbox"],
      env: {},
      source: "environment",
    });
  });

  it.each([
    [{ [ENV_ARGS]: '["-m"]' }, `${ENV_ARGS} requires ${ENV_COMMAND}`],
    [{ [LEGACY_ENV_ARGS]: '["-m"]' }, `${LEGACY_ENV_ARGS} requires ${LEGACY_ENV_COMMAND}`],
    [{ [ENV_COMMAND]: "python", [ENV_ARGS]: "not-json" }, `${ENV_ARGS} must be a JSON array of strings`],
    [{ [ENV_COMMAND]: "python", [ENV_ARGS]: "[1]" }, `${ENV_ARGS} must be a JSON array of strings`],
    [{ [ENV_COMMAND]: "python", [ENV_ENV]: "[]" }, `${ENV_ENV} must be a JSON object with string values`],
    [{ [ENV_COMMAND]: "python", [ENV_ENV]: '{"KEY":1}' }, `${ENV_ENV} must be a JSON object with string values`],
  ])("rejects invalid environment configuration", (env, message) => {
    expect(() => resolveAgentConfig(env)).toThrow(message);
  });
});
