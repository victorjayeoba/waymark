import { useState } from "react";
import { Check, Copy } from "lucide-react";

type CopyLineProps = {
  text: string;
};

export function CopyLine({ text }: CopyLineProps) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
  }

  return (
    <div className="copy-line">
      <code>{text}</code>
      <button type="button" onClick={() => void copy()}>
        {copied ? <Check size={15} strokeWidth={2} /> : <Copy size={15} strokeWidth={2} />}
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}
