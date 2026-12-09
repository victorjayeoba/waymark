import { TriangleAlert } from "lucide-react";
import { fullAccessItem } from "@/lib/ai/settings";
import { useStoredFlag } from "@/hooks/useStoredFlag";

export function Permissions() {
  const fullAccess = useStoredFlag(fullAccessItem);

  return (
    <section className="settings-card">
      <div className="settings-intro">
        <h2 className="settings-heading">Permissions</h2>
        <p className="settings-text">
          {fullAccess
            ? "Waymark acts without asking. It still asks before paying, ordering or adding a card."
            : "Waymark asks before it sends, deletes, creates, deploys or pays."}
        </p>
        <p className="settings-text">
          When an AI agent drives Waymark, the agent app's own permissions decide, so Waymark acts
          without asking. The agent asks you in its chat before paying or ordering.
        </p>
      </div>
      <label className="toggle">
        <span>Full access</span>
        <input
          className="switch"
          type="checkbox"
          checked={fullAccess}
          onChange={(event) => void fullAccessItem.setValue(event.target.checked)}
        />
      </label>
      {fullAccess ? (
        <p className="connection failed">
          <TriangleAlert size={14} strokeWidth={1.5} />A page that tricks the AI could make it
          delete or send things without asking you.
        </p>
      ) : null}
    </section>
  );
}
