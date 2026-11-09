import { ArrowLeft, Menu as MenuIcon, Route, ScanText, Settings, SquarePen } from "lucide-react";
import { IconButton } from "./IconButton";
import { Menu } from "./Menu";
import { SitePill } from "./SitePill";

type HeaderProps = {
  view: "chat" | "settings" | "routes";
  canReset: boolean;
  canReadPage: boolean;
  onReadPage: () => void;
  onNewChat: () => void;
  onOpenRoutes: () => void;
  onOpenSettings: () => void;
  onBack: () => void;
};

const titles = { settings: "Settings", routes: "Saved routes" };

export function Header({
  view,
  canReset,
  canReadPage,
  onReadPage,
  onNewChat,
  onOpenRoutes,
  onOpenSettings,
  onBack,
}: HeaderProps) {
  if (view !== "chat") {
    return (
      <header className="header">
        <IconButton label="Back to chat" icon={ArrowLeft} onClick={onBack} />
        <h1 className="header-title">{titles[view]}</h1>
      </header>
    );
  }

  return (
    <header className="header">
      <Menu
        label="Menu"
        trigger={<MenuIcon size={20} strokeWidth={1.5} />}
        triggerClassName="icon-button"
        placement="below"
        items={[
          { label: "Saved routes", icon: Route, onSelect: onOpenRoutes },
          {
            label: "Read this page",
            icon: ScanText,
            onSelect: onReadPage,
            disabled: !canReadPage,
          },
          { label: "Settings", icon: Settings, onSelect: onOpenSettings },
        ]}
      />
      <SitePill onClick={onOpenRoutes} />
      <div className="header-end">
        <IconButton label="New chat" icon={SquarePen} onClick={onNewChat} disabled={!canReset} />
      </div>
    </header>
  );
}
