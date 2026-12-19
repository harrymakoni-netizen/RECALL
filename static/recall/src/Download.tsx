import { useState } from "react";
import { FileDown } from "lucide-react";
import type { ViewProps } from "@/ui";
export function Download({ c, a }: ViewProps) {
  const [busy, set] = useState(false),
    [failed, fail] = useState(false);
  async function download() {
    set(true);
    fail(false);
    try {
      const { report } = await import("./report");
      const bytes = await report(c, a, new Date());
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
      );
      const el = document.createElement("a");
      el.download = c.id + "-rev-" + c.revision + ".pdf";
      el.href = url;
      document.body.append(el);
      el.click();
      el.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      fail(true);
    } finally {
      set(false);
    }
  }
  return (
    <button className="btn" disabled={busy} onClick={download}>
      <FileDown />
      {busy ? "Preparing…" : failed ? "Retry PDF" : "Export PDF"}
    </button>
  );
}
