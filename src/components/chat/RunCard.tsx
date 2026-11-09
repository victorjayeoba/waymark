import { useEffect, useState } from "react";
import { Check, ChevronDown, LoaderCircle, Minus, Route, Square, X } from "lucide-react";
import type { Run, RunStep, TaskStats } from "@/lib/types";

type RunCardProps = {
  run: Run;
};

export function RunCard({ run }: RunCardProps) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    if (run.status === "done") {
      setOpen(false);
    }
  }, [run.status]);

  return (
    <div className="run">
      <button
        type="button"
        className="run-status"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <StatusLine run={run} />
        <ChevronDown className={open ? "chevron open" : "chevron"} size={16} strokeWidth={1.5} />
      </button>
      {open ? (
        <ol className="steps">
          {run.steps.map((step) => (
            <StepItem key={step.id} step={step} />
          ))}
        </ol>
      ) : null}
      {run.reply ? <p className="reply">{run.reply}</p> : null}
      {run.note ? (
        <p className="route-note">
          <Route size={12} strokeWidth={1.5} />
          {run.note}
        </p>
      ) : null}
      {run.output ? <pre className="output">{run.output}</pre> : null}
      {run.error ? <p className="error">{run.error}</p> : null}
    </div>
  );
}

function StatusLine({ run }: { run: Run }) {
  const now = useNow(run.status === "running");
  const elapsed = (run.endedAt ?? now) - run.startedAt;

  if (run.status === "running") {
    return (
      <span className="status running">
        <LoaderCircle className="spin" size={16} strokeWidth={1.5} />
        Working… <span className="meta">{Math.floor(elapsed / 1000)}s</span>
      </span>
    );
  }

  if (run.status === "done") {
    return (
      <span className="status">
        <Check size={16} strokeWidth={1.5} />
        Done in {formatSeconds(elapsed)}
        <StatsMeta stats={run.stats} />
      </span>
    );
  }

  if (run.status === "stopped") {
    return (
      <span className="status muted">
        <Square size={14} strokeWidth={1.5} />
        Stopped
        <StatsMeta stats={run.stats} />
      </span>
    );
  }

  return (
    <span className="status failed">
      <X size={16} strokeWidth={1.5} />
      Failed
      <StatsMeta stats={run.stats} />
    </span>
  );
}

function StatsMeta({ stats }: { stats: TaskStats | undefined }) {
  if (!stats || stats.aiCalls === 0) {
    return null;
  }

  const tokens = stats.promptTokens + stats.completionTokens;
  const calls = `${stats.aiCalls} AI call${stats.aiCalls === 1 ? "" : "s"}`;

  return (
    <span className="meta">
      · {calls} · {formatTokens(tokens)} tokens
    </span>
  );
}

function formatTokens(tokens: number): string {
  return tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : String(tokens);
}

function StepItem({ step }: { step: RunStep }) {
  return (
    <li className={`step ${step.status}`}>
      <StepIcon status={step.status} />
      <span className="step-label">{step.label}</span>
      {step.status === "running" ? <span className="pill">running</span> : null}
    </li>
  );
}

function StepIcon({ status }: { status: RunStep["status"] }) {
  if (status === "running") {
    return <LoaderCircle className="step-icon spin" size={14} strokeWidth={1.5} />;
  }

  if (status === "done") {
    return <Check className="step-icon" size={14} strokeWidth={1.5} />;
  }

  if (status === "stopped") {
    return <Minus className="step-icon" size={14} strokeWidth={1.5} />;
  }

  return <X className="step-icon" size={14} strokeWidth={1.5} />;
}

function useNow(ticking: boolean): number {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!ticking) {
      return;
    }

    const timer = setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(timer);
  }, [ticking]);

  return now;
}

function formatSeconds(milliseconds: number): string {
  return `${(milliseconds / 1000).toFixed(1)}s`;
}
