import { type FormEvent, type KeyboardEvent, useLayoutEffect, useRef } from "react";
import { ArrowUp, Cpu, Plus, Route, ShieldOff, Square } from "lucide-react";
import { Menu } from "@/components/Menu";
import { useSettings } from "@/hooks/useSettings";
import { useStoredFlag } from "@/hooks/useStoredFlag";
import { fullAccessItem } from "@/lib/ai/settings";

type ComposerProps = {
  value: string;
  running: boolean;
  onChange: (value: string) => void;
  onSubmit: (text: string) => void;
  onStop: () => void;
  onOpenSettings: () => void;
  onOpenRoutes: () => void;
};

const maxTextareaHeight = 144;

export function Composer({
  value,
  running,
  onChange,
  onSubmit,
  onStop,
  onOpenSettings,
  onOpenRoutes,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const settings = useSettings();
  const fullAccess = useStoredFlag(fullAccessItem);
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
      <form className="composer" onSubmit={handleSubmit}>
        <Menu
          label="More"
          trigger={<Plus size={20} strokeWidth={1.5} />}
          triggerClassName="round-button plain"
          placement="above"
          items={[
            {
              label: aiReady ? settings.model : "Set up AI",
              detail: aiReady ? "Model" : undefined,
              icon: Cpu,
              onSelect: onOpenSettings,
            },
            {
              label: "Full access",
              icon: ShieldOff,
              checked: fullAccess,
              onSelect: () => void fullAccessItem.setValue(!fullAccess),
            },
            { label: "Saved routes", icon: Route, onSelect: onOpenRoutes },
          ]}
        />
        <textarea
          ref={textareaRef}
          className="composer-input"
          value={value}
          rows={1}
          placeholder="Ask Waymark"
          aria-label="What should Waymark do?"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          autoFocus
        />
        {running ? (
          <button
            type="button"
            className="round-button stop"
            aria-label="Stop"
            title="Stop"
            onClick={onStop}
          >
            <Square size={13} strokeWidth={2} fill="currentColor" />
          </button>
        ) : (
          <button
            type="submit"
            className="round-button send"
            aria-label="Send"
            title="Send"
            disabled={!canSend}
          >
            <ArrowUp size={18} strokeWidth={2} />
          </button>
        )}
      </form>
    </div>
  );
}
