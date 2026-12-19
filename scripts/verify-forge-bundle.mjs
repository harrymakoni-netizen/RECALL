// Fails if static/recall/dist is not a Forge-mode build. Run after
// `vite build --mode forge` and before `forge deploy`.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = "static/recall/dist";
const fail = (msg) => {
  console.error("Forge bundle check failed: " + msg);
  process.exit(1);
};
if (!existsSync(join(dir, "index.html"))) fail("index.html missing. Run npm run build:forge.");
if (!existsSync(join(dir, "icon.svg"))) fail("icon.svg missing.");
const html = readFileSync(join(dir, "index.html"), "utf8");
if (/(src|href)="\/(?!\/)/.test(html)) fail("absolute asset paths; Custom UI needs relative paths.");
const js = readdirSync(join(dir, "assets"))
  .filter((f) => f.endsWith(".js"))
  .map((f) => readFileSync(join(dir, "assets", f), "utf8"))
  .join("\n");
if (js.includes("recall.workspace.v1")) fail("the local browser-storage adapter is bundled.");
if (js.includes("SIM-")) fail("simulated Jira keys are bundled.");
if (!js.includes("getCase") || !js.includes("previewFollowUp")) fail("Forge bridge adapter not found.");
console.log("Forge bundle OK: relative assets, Forge adapter only, no local simulation.");
