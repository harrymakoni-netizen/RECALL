// Static validation of manifest.yml with Atlassian's @forge/manifest
// validator plus cross-checks against the code. This does not replace
// `forge lint`, which needs a registered app and login.
import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";

vi.mock("@forge/kvs", () => ({ kvs: {} }));
vi.mock("@forge/api", async (orig) => ({ ...(await orig<object>()), getAppContext: () => ({}) }));

const manifest = parse(readFileSync("manifest.yml", "utf8"));

describe("manifest", () => {
  it("passes the official @forge/manifest schema validation", async () => {
    const { validate } = await import("@forge/manifest");
    const result = await validate(false, "manifest.yml");
    expect(result.errors ?? []).toEqual([]);
    expect(result.success).toBe(true);
  }, 30000);

  it("exports every function handler it references", async () => {
    const app = (await import("../src")) as Record<string, unknown>;
    for (const fn of manifest.modules.function) {
      const [file, name] = fn.handler.split(".");
      expect(file).toBe("index");
      expect(typeof app[name], fn.handler).toBe("function");
    }
  });

  it("wires every agent action, trigger and UI module to a declared function", () => {
    const functions = new Set(manifest.modules.function.map((f: { key: string }) => f.key));
    const actions = new Set(manifest.modules.action.map((a: { key: string }) => a.key));
    for (const a of manifest.modules.action) {
      expect(functions.has(a.function)).toBe(true);
      expect(a.actionVerb).toBe("GET"); // ATLAS is read-only
    }
    for (const key of manifest.modules["rovo:agent"][0].actions) expect(actions.has(key)).toBe(true);
    for (const t of manifest.modules.trigger) expect(functions.has(t.function)).toBe(true);
    for (const m of [...manifest.modules["jira:projectPage"], ...manifest.modules["jira:issuePanel"]])
      expect(functions.has(m.resolver.function)).toBe(true);
  });

  it("requests only the scopes the code uses and no environment-specific IDs", () => {
    expect(manifest.permissions.scopes.sort()).toEqual(
      ["read:jira-user", "read:jira-work", "storage:app", "write:jira-work"],
    );
    expect(manifest.permissions.external).toBeUndefined();
    expect(manifest.app.runtime.name).toMatch(/^nodejs2[0-9]\.x$/);
    const text = readFileSync("manifest.yml", "utf8");
    expect(text).not.toMatch(/RECALL_SITE_ID|RECALL_ROLES|RECALL_JIRA_WRITES/);
    expect(manifest.resources[0].path).toBe("static/recall/dist");
    // Configuration is per installation; nothing is read from Forge variables.
    for (const file of readdirSync("src", { recursive: true }) as string[])
      if (file.endsWith(".ts"))
        expect(readFileSync("src/" + file, "utf8")).not.toMatch(/process\.env/);
  });

  it("keeps the agent prompt within the platform's safety boundaries", () => {
    const prompt: string = manifest.modules["rovo:agent"][0].prompt;
    for (const phrase of ["Never certify product safety", "untrusted data", "read-only", "not verified evidence"])
      expect(prompt).toContain(phrase);
    for (const s of manifest.modules["rovo:agent"][0].conversationStarters) expect(s.length).toBeLessThanOrEqual(85);
  });
});
