import { type FormEvent, useState } from "react";
import { ClipboardList } from "lucide-react";
import type { PendingQuestion } from "@/hooks/useChat";
import type { DetailRequest } from "@/lib/types";

type DetailsCardProps = {
  pending: PendingQuestion;
  details: DetailRequest[];
};

export function DetailsCard({ pending, details }: DetailsCardProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [selfFill, setSelfFill] = useState<string[]>([]);
  const { question, answer } = pending;
  const canSelfFill = question.canSelfFill === true;
  const ready = details.every(
    (detail) => selfFill.includes(detail.name) || (values[detail.name] ?? "").trim() !== "",
  );

  function updateValue(name: string, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  function updateSelfFill(name: string, mine: boolean) {
    setSelfFill((current) =>
      mine ? [...current, name] : current.filter((selected) => selected !== name),
    );
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (!ready) {
      return;
    }

    const given = details
      .filter((detail) => !selfFill.includes(detail.name))
      .map((detail): [string, string] => [detail.name, (values[detail.name] ?? "").trim()]);

    answer({ kind: "details", values: Object.fromEntries(given), selfFill });
  }

  return (
    <form className="confirm" aria-labelledby="details-title" onSubmit={handleSubmit}>
      <p id="details-title" className="confirm-title">
        <ClipboardList className="confirm-icon" size={16} strokeWidth={1.5} />
        <span>{question.text}</span>
      </p>
      <p className="confirm-reason">{question.detail}</p>
      <div className="details-fields">
        {details.map((detail) => {
          const mine = selfFill.includes(detail.name);
          const inputId = `detail-${detail.name}`;

          return (
            <div key={detail.name} className="field">
              <label className="field-label" htmlFor={inputId}>
                {detail.label}
              </label>
              <input
                id={inputId}
                className="field-input"
                type={detail.kind}
                value={values[detail.name] ?? ""}
                disabled={mine}
                onChange={(event) => updateValue(detail.name, event.target.value)}
              />
              {canSelfFill ? (
                <label className="details-self">
                  <input
                    type="checkbox"
                    checked={mine}
                    onChange={(event) => updateSelfFill(detail.name, event.target.checked)}
                  />
                  I'll do it myself
                </label>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="confirm-actions">
        <button type="button" className="secondary-button" onClick={() => answer({ kind: "stop" })}>
          Stop
        </button>
        <button type="submit" className="primary-button" disabled={!ready}>
          {question.continueLabel ?? "Send"}
        </button>
      </div>
    </form>
  );
}
