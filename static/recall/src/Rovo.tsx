import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
export function Rovo({ project, id }: { project?: string; id: string }) {
  const [state, set] = useState<
    "checking" | "ready" | "disabled" | "failed" | "opening"
  >("checking");
  useEffect(() => {
    let active = true;
    import("@forge/bridge")
      .then(({ rovo }) => rovo.isEnabled())
      .then((ok) => {
        if (active) set(ok ? "ready" : "disabled");
      })
      .catch(() => {
        if (active) set("failed");
      });
    return () => {
      active = false;
    };
  }, []);
  async function launch() {
    set("opening");
    try {
      await launchAtlas(id, project);
      set("ready");
    } catch {
      set("failed");
    }
  }
  return (
    <section className="panel line">
      <span>
        <b>ATLAS in Rovo</b>
        <small role="status">
          {state === "disabled"
            ? "Rovo is disabled on this site."
            : state === "failed"
              ? "Unable to launch automatically. Open Rovo Chat and browse agents for ATLAS."
              : state === "checking"
                ? "Checking site availability…"
                : "Start a separate Rovo conversation about review readiness for " +
                  id +
                  "."}
        </small>
      </span>
      {state !== "disabled" && (
        <button
          className="btn"
          disabled={state === "checking" || state === "opening"}
          onClick={launch}
        >
          Open in Rovo <ExternalLink />
        </button>
      )}
    </section>
  );
}

export async function launchAtlas(id: string, project?: string) {
  const { rovo } = await import("@forge/bridge");
  await rovo.open({
    type: "forge",
    agentName: "ATLAS",
    agentKey: "atlas",
    prompt: `For ${project ? "Jira project " + project + ", " : ""}investigation ${id}, explain review readiness and outstanding recovery. Cite the current revision and sources.`,
  });
}
