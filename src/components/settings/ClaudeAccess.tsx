import { Check, Unplug } from "lucide-react";
import { claudeAccessItem } from "@/lib/ai/settings";
import type { ClaudeLinkStatus } from "@/lib/types";

type ClaudeAccessProps = {
  status: ClaudeLinkStatus;
};

export function ClaudeAccess({ status }: ClaudeAccessProps) {
  const enabled = status !== "off";

  return (
    <section className="settings-card">
      <div className="settings-intro">
        <h2 className="settings-heading">Claude</h2>
        <p className="settings-text">
          Let Claude Code or Claude Desktop drive Waymark. Its steps show here.
        </p>
      </div>
      <label className="toggle">
        <span>Let Claude use Waymark</span>
        <input
          className="switch"
          type="checkbox"
          checked={enabled}
          onChange={(event) => void claudeAccessItem.setValue(event.target.checked)}
        />
      </label>
      {status === "connected" ? (
        <p className="connection connected">
          <Check size={14} strokeWidth={1.5} />
          Connected to Claude
        </p>
      ) : null}
      {status === "waiting" ? (
        <p className="connection testing">
          <Unplug size={14} strokeWidth={1.5} />
          Claude isn't open. It connects when you start Claude Code or Claude Desktop.
        </p>
      ) : null}
    </section>
  );
}
