import { Check, LoaderCircle } from "lucide-react";
import type { ClaudeLinkStatus } from "@/lib/types";
import { CopyLine } from "./CopyLine";

const firstTask = "Use Waymark to open wikipedia.org and find the page about Lagos.";

type LinkStatusProps = {
  status: ClaudeLinkStatus;
};

export function LinkStatus({ status }: LinkStatusProps) {
  if (status === "connected") {
    return (
      <section className="link-status connected" aria-live="polite">
        <h2 className="link-title">
          <Check size={20} strokeWidth={2.5} />
          Connected
        </h2>
        <p>Your AI app can use this Chrome now. Ask it for a first task:</p>
        <CopyLine text={firstTask} />
      </section>
    );
  }

  return (
    <section className="link-status" aria-live="polite">
      <h2 className="link-title">
        <LoaderCircle className="spin" size={18} strokeWidth={2} />
        Waiting for your app
      </h2>
      <p>This changes by itself, up to 30 seconds after the app starts Waymark.</p>
    </section>
  );
}
