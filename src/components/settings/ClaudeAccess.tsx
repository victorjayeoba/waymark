import { Check, Unplug } from "lucide-react";
import { claudeAccessItem } from "@/lib/ai/settings";
import { openWelcome } from "@/lib/browser/welcome";
import type { ClaudeLinkStatus } from "@/lib/types";

type ClaudeAccessProps = {
  status: ClaudeLinkStatus;
};

export function ClaudeAccess({ status }: ClaudeAccessProps) {
  const enabled = status !== "off";

  return (
    <section className="settings-card">
      <div className="settings-intro">
        <h2 className="settings-heading">AI agents</h2>
        <p className="settings-text">
          Let an MCP agent app drive Waymark: Claude, Codex, Cursor, LM Studio or your own. Its
          steps show here.
        </p>
      </div>
      <label className="toggle">
        <span>Let AI agents use Waymark</span>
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
          Connected to your agent
        </p>
      ) : null}
      {status === "waiting" ? (
        <p className="connection testing">
          <Unplug size={14} strokeWidth={1.5} />
          No agent is connected. It connects within 30 seconds of opening an app that has the
          Waymark helper added.
        </p>
      ) : null}
      {status === "connected" ? null : (
        <button type="button" className="secondary-button" onClick={openWelcome}>
          Connect an AI app
        </button>
      )}
    </section>
  );
}
