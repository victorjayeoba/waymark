import { ArrowLeft, ScanText, Settings, SquarePen } from "lucide-react";
import markUrl from "~~/brand/svg/waymark-mark.svg";
import { IconButton } from "./IconButton";

type HeaderProps = {
  view: "chat" | "settings";
  canReset: boolean;
  canReadPage: boolean;
  onReadPage: () => void;
  onNewChat: () => void;
  onOpenSettings: () => void;
  onBack: () => void;
};

export function Header({
  view,
  canReset,
  canReadPage,
  onReadPage,
  onNewChat,
  onOpenSettings,
  onBack,
}: HeaderProps) {
  if (view === "settings") {
    return (
      <header className="header">
        <IconButton label="Back to chat" icon={ArrowLeft} onClick={onBack} />
        <h1 className="header-title">Settings</h1>
      </header>
    );
  }

  return (
    <header className="header">
      <img className="header-mark" src={markUrl} alt="Waymark" />
      <div className="header-actions">
        <IconButton
          label="Read this page"
          icon={ScanText}
          onClick={onReadPage}
          disabled={!canReadPage}
        />
        <IconButton label="New chat" icon={SquarePen} onClick={onNewChat} disabled={!canReset} />
        <IconButton label="Settings" icon={Settings} onClick={onOpenSettings} />
      </div>
    </header>
  );
}
