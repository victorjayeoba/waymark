import { useState } from "react";
import { browser } from "#imports";
import markUrl from "~~/brand/svg/waymark-mark.svg";
import { AppSteps } from "@/components/welcome/AppSteps";
import { LinkStatus } from "@/components/welcome/LinkStatus";
import { useClaudeLink } from "@/hooks/useClaudeLink";
import { type AgentApp, type AppSetup, agentApps, helperGuideUrl } from "@/lib/agent-apps";
import { claudeAccessItem } from "@/lib/ai/settings";

const efforts: Record<AppSetup["kind"], string> = {
  link: "One click",
  command: "One command",
  file: "One file",
};

export function App() {
  const [chosen, setChosen] = useState<AgentApp | null>(null);
  const status = useClaudeLink();

  function choose(app: AgentApp) {
    setChosen(app);
    void claudeAccessItem.setValue(true);
  }

  // Chrome opens the panel only straight from a click, so nothing is awaited before it.
  function openPanel() {
    void browser.sidePanel.open({ windowId: browser.windows.WINDOW_ID_CURRENT });
  }

  return (
    <main className="welcome">
      <header className="welcome-intro">
        <img className="welcome-mark" src={markUrl} alt="" />
        <h1 className="welcome-title">Which AI app do you use?</h1>
        <p className="welcome-text">
          Connect it once, and it can do tasks for you in this Chrome. Choosing an app lets AI apps
          on this computer use Waymark. You can turn that off in Waymark's settings.
        </p>
      </header>
      <div className="welcome-setup">
        <div className="app-list">
          {agentApps.map((app) => (
            <button
              key={app.id}
              type="button"
              className="app-row"
              aria-pressed={app.id === chosen?.id}
              onClick={() => choose(app)}
            >
              {app.name}
              <span className="app-effort">{efforts[app.setup.kind]}</span>
            </button>
          ))}
          <p className="welcome-note">
            Using something else? <a href={helperGuideUrl}>See every app</a>
          </p>
        </div>
        <div className="welcome-steps">
          {chosen ? <AppSteps key={chosen.id} app={chosen} /> : null}
          {chosen || status === "connected" ? <LinkStatus status={status} /> : null}
          {!chosen && status !== "connected" ? (
            <p className="welcome-hint">Pick your app to see how to connect it.</p>
          ) : null}
        </div>
      </div>
      <footer className="welcome-key">
        <p>No AI app? Waymark also works on its own with an API key from Groq, OpenAI or others.</p>
        <button type="button" className="secondary-button" onClick={openPanel}>
          Open the side panel
        </button>
      </footer>
    </main>
  );
}
