import { type FormEvent, type KeyboardEvent, useLayoutEffect, useRef } from "react";
import { ArrowUp, ChevronDown, Globe, Square } from "lucide-react";
import { useActiveTab } from "@/hooks/useActiveTab";
import { useSettings } from "@/hooks/useSettings";

type ComposerProps = {
  value: string;
  running: boolean;
  onChange: (value: string) => void;
  onSubmit: (text: string) => void;
  onStop: () => void;
  onOpenSettings: () => void;
};

const maxTextareaHeight = 144;

export function Composer({
  value,
  running,
  onChange,
  onSubmit,
  onStop,
  onOpenSettings,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const activeTab = useActiveTab();
  const settings = useSettings();
  const aiReady = settings.apiKey !== "" && settings.model !== "";
  const canSend = value.trim() !== "" && !running;

  useLayoutEffect(() => {
    const textarea = textareaRef.current;

    if (!textarea) {
      return;
    }

    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxTextareaHeight)}px`;
  }, [value]);

  function submit() {
    if (!canSend) {
      return;
    }

    onSubmit(value.trim());
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <div className="composer-area">
      {activeTab ? (
        <div className="context-chip" title={activeTab.url}>
          {activeTab.favIconUrl ? (
            <img className="favicon" src={activeTab.favIconUrl} alt="" />
          ) : (
            <Globe size={14} strokeWidth={1.75} />
          )}
          <span className="context-title">{activeTab.title || activeTab.url || "New tab"}</span>
        </div>
      ) : null}
      <form className="composer" onSubmit={handleSubmit}>
        <textarea
          ref={textareaRef}
          className="composer-input"
          value={value}
          rows={2}
          placeholder="What should Waymark do?"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          autoFocus
        />
        <div className="composer-toolbar">
          <button
            type="button"
            className={aiReady ? "model-chip" : "model-chip setup"}
            onClick={onOpenSettings}
          >
            {aiReady ? settings.model : "Set up AI"}
            <ChevronDown size={14} strokeWidth={1.75} />
          </button>
          {running ? (
            <button type="button" className="stop-button" onClick={onStop}>
              <Square size={12} strokeWidth={2.5} fill="currentColor" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              className="send-button"
              aria-label="Send"
              title="Send"
              disabled={!canSend}
            >
              <ArrowUp size={18} strokeWidth={2.25} />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
