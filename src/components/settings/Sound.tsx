import { soundItem } from "@/lib/ai/settings";
import { useStoredFlag } from "@/hooks/useStoredFlag";

export function Sound() {
  const sound = useStoredFlag(soundItem);

  return (
    <section className="settings-card">
      <div className="settings-intro">
        <h2 className="settings-heading">Sound</h2>
        <p className="settings-text">
          A short chime when Waymark needs you: a question, an approval or something to do on the
          page.
        </p>
      </div>
      <label className="toggle">
        <span>Sound when Waymark needs you</span>
        <input
          className="switch"
          type="checkbox"
          checked={sound}
          onChange={(event) => void soundItem.setValue(event.target.checked)}
        />
      </label>
    </section>
  );
}
