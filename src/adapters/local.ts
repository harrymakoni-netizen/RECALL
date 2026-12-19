import type { Case, Role, Service, Actor } from "../contracts";
import { sample } from "../core/import";
import { explain } from "../core/atlas";
import { applyCommand } from "../core/commands";
const key = "recall.workspace.v1";
type Store = Record<string, Case[]>;
const role: Role = import.meta.env.VITE_LOCAL_ROLE || "coordinator";
const actor: Actor = {
  id: import.meta.env.VITE_LOCAL_ACTOR || "local-user",
  role,
  projectId: "LOCAL",
};
function save(store: Store) {
  localStorage.setItem(key, JSON.stringify(store));
}
function read(): Store {
  const existing = localStorage.getItem(key);
  if (existing) return JSON.parse(existing);
  const c = sample(0);
  const store = { [c.id]: [c] };
  save(store);
  return store;
}
export function historyFor(c: Case) {
  return read()[c.id].filter((s) => s.revision < c.revision);
}
function check(c: Case, store: Store) {
  const current = store[c.id]?.at(-1);
  if (
    c.projectId !== actor.projectId ||
    !current ||
    current.projectId !== actor.projectId
  )
    throw Object.assign(new Error("Project access denied"), {
      code: "FORBIDDEN",
    });
  if (current.revision !== c.revision)
    throw Object.assign(
      new Error("Revision changed. Refresh and preview your changes again."),
      { code: "STALE_REVISION" },
    );
  return current;
}
export const service: Service = {
  async load() {
    return { cases: Object.values(read()).map((h) => h.at(-1)!), actor };
  },
  async create(sampleId) {
    if (actor.role !== "coordinator")
      throw new Error("Coordinator access required.");
    const store = read(),
      c = sample(sampleId);
    if (store[c.id])
      c.id =
        "RC-" +
        Math.max(17, ...Object.keys(store).map((k) => Number(k.slice(3)) + 1))
          .toString()
          .padStart(3, "0");
    save({ ...store, [c.id]: [c] });
    return c;
  },
  async preview(c, file) {
    return applyCommand(
      check(c, read()),
      { type: "import", file },
      actor,
      new Date().toISOString(),
    );
  },
  async execute(c, command) {
    const store = read(),
      current = check(c, store),
      next = applyCommand(current, command, actor, new Date().toISOString());
    if (next.revision !== current.revision) store[c.id].push(next);
    else if (next !== current) store[c.id][store[c.id].length - 1] = next;
    save(store);
    return next;
  },
  async explain(c, id) {
    return explain(c, id);
  },
};
