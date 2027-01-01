import { Download, Plus } from "lucide-react";
import { type AgentApp, type AppSetup, nodeUrl } from "@/lib/agent-apps";
import { CopyLine } from "./CopyLine";

type AppStepsProps = {
  app: AgentApp;
};

export function AppSteps({ app }: AppStepsProps) {
  const { setup } = app;

  return (
    <section>
      <h2 className="steps-title">Connect {app.name}</h2>
      <ol className="setup-steps">
        {setup.kind === "file" ? null : (
          <li>
            Have <a href={nodeUrl}>Node.js 20 or newer</a> on this computer. It runs the small
            helper between {app.name} and Chrome.
          </li>
        )}
        <SetupStep name={app.name} setup={setup} />
        {setup.kind === "command" ? <li>Restart {app.name}.</li> : null}
      </ol>
    </section>
  );
}

function SetupStep({ name, setup }: { name: string; setup: AppSetup }) {
  if (setup.kind === "command") {
    return (
      <li>
        Paste this in your terminal and press Enter.
        <CopyLine text={setup.command} />
      </li>
    );
  }

  if (setup.kind === "file") {
    return (
      <>
        <li>
          Download the Waymark file.
          <a className="primary-button step-action" href={setup.href}>
            <Download size={16} strokeWidth={2} />
            Download
          </a>
        </li>
        <li>Open it. {name} shows Waymark, then press Install.</li>
      </>
    );
  }

  return (
    <li>
      Add Waymark, then approve it in {name}.
      <a className="primary-button step-action" href={setup.href}>
        <Plus size={16} strokeWidth={2} />
        Add to {name}
      </a>
    </li>
  );
}
