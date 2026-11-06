import { type FormEvent, useState } from "react";
import { ArrowUp, CircleHelp, Hand } from "lucide-react";
import type { PendingQuestion } from "@/hooks/useChat";

type QuestionCardProps = {
  pending: PendingQuestion;
};

export function QuestionCard({ pending }: QuestionCardProps) {
  const [typed, setTyped] = useState("");
  const { question, answer } = pending;
  const hasOptions = question.options.length > 0;
  const isHandoff = question.continueLabel !== undefined;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();

    const text = typed.trim();

    if (text !== "") {
      answer({ kind: "text", text });
    }
  }

  return (
    <div className="confirm question" role="dialog" aria-labelledby="question-title">
      <div className="confirm-icon">
        {isHandoff ? <Hand size={18} strokeWidth={2} /> : <CircleHelp size={18} strokeWidth={2} />}
      </div>
      <div className="confirm-body">
        <p id="question-title" className="confirm-title">
          {question.text}
        </p>
        <p className="confirm-reason">{question.detail}</p>
        {hasOptions ? (
          <div className="question-options">
            {question.options.map((option) => (
              <button
                key={`${option.index}-${option.label}`}
                type="button"
                className="question-option"
                onClick={() => answer({ kind: "option", option })}
              >
                {option.label}
              </button>
            ))}
          </div>
        ) : null}
        {isHandoff ? null : (
          <form className="question-form" onSubmit={handleSubmit}>
            <input
              className="field-input question-input"
              value={typed}
              placeholder={hasOptions ? "Type another…" : "Type your answer"}
              aria-label="Your answer"
              onChange={(event) => setTyped(event.target.value)}
            />
            <button
              type="submit"
              className="send-button"
              aria-label="Send answer"
              title="Send answer"
              disabled={typed.trim() === ""}
            >
              <ArrowUp size={16} strokeWidth={2.25} />
            </button>
          </form>
        )}
        <div className="confirm-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => answer({ kind: "stop" })}
          >
            Stop
          </button>
          {isHandoff ? (
            <button
              type="button"
              className="primary-button"
              onClick={() => answer({ kind: "continue" })}
            >
              {question.continueLabel}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
