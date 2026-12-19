import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
export function Rovo({
  project,
  id,
  questions = [],
}: {
  project?: string;
  id: string;
  questions?: string[];
}) {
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
  async function launch(question?: string) {
    set("opening");
    try {
      await launchAtlas(id, project, question);
      set("ready");
    } catch {
      set("failed");
    }
  }
  return (
    <section className="panel rovoPanel">
      <div className="line">
        <span>
          <b>ATLAS in Rovo</b>
          <small role="status">
            {state === "disabled"
              ? "Rovo is not enabled on this site. The deterministic answers below remain available."
              : state === "failed"
                ? "Unable to open Rovo from here. Open Rovo Chat, browse agents and choose ATLAS."
                : state === "checking"
                  ? "Checking whether Rovo is enabled on this site…"
                  : "Ask the installed ATLAS agent. It reads " +
                    id +
                    " through read-only actions with your Jira permissions and cites records."}
          </small>
        </span>
        {state !== "disabled" && (
          <button
            className="btn"
            disabled={state === "checking" || state === "opening"}
            onClick={() => launch()}
          >
            Open in Rovo <ExternalLink />
          </button>
        )}
      </div>
      {state === "ready" && questions.length > 0 && (
        <div className="rovoAsk">
          {questions.map((q) => (
            <button key={q} className="chip" onClick={() => launch(q)}>
              {q}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export async function launchAtlas(id: string, project?: string, question?: string) {
  const { rovo } = await import("@forge/bridge");
  await rovo.open({
    type: "forge",
    agentName: "ATLAS",
    agentKey: "atlas",
    prompt: question
      ? `${question} (${project ? "Jira project " + project + ", " : ""}investigation ${id}). Use the RECALL actions, cite the revision and record IDs, and say what remains uncertain.`
      : `For ${project ? "Jira project " + project + ", " : ""}investigation ${id}, explain review readiness and outstanding recovery. Cite the current revision and sources.`,
  });
}
