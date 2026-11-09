import { useState } from "react";
import { Composer } from "@/components/chat/Composer";
import { ConfirmDialog } from "@/components/chat/ConfirmDialog";
import { DetailsCard } from "@/components/chat/DetailsCard";
import { Header } from "@/components/Header";
import { MessageList } from "@/components/chat/MessageList";
import { QuestionCard } from "@/components/chat/QuestionCard";
import { SavedRoutes } from "@/components/routes/SavedRoutes";
import { Settings } from "@/components/settings/Settings";
import { useChat } from "@/hooks/useChat";
import { useClaudeLink } from "@/hooks/useClaudeLink";
import { useSettings } from "@/hooks/useSettings";
import type { Route } from "@/lib/types";

type View = "chat" | "settings" | "routes";

export function App() {
  const [view, setView] = useState<View>("chat");
  const [draft, setDraft] = useState("");
  const chat = useChat();
  const settings = useSettings();
  const claudeStatus = useClaudeLink({
    call: chat.handleClaudeCall,
    cancel: chat.cancelClaudeCall,
    disconnect: chat.disconnectClaude,
  });
  const aiReady = settings.apiKey !== "" && settings.model !== "";
  const openRoutes = () => setView("routes");
  const openSettings = () => setView("settings");
  const readPage = () => void chat.readPage();
  const questionDetails = chat.pendingQuestion?.question.details;

  function handleSubmit(text: string) {
    setDraft("");
    void chat.start(text);
  }

  function handleNewChat() {
    chat.reset();
    setDraft("");
  }

  function handleRunRoute(route: Route, values: Record<string, string>) {
    setView("chat");
    void chat.runRoute(route, values);
  }

  return (
    <div className="app">
      <Header
        view={view}
        canReset={chat.runs.length > 0}
        canReadPage={!chat.isRunning}
        onReadPage={readPage}
        onNewChat={handleNewChat}
        onOpenRoutes={openRoutes}
        onOpenSettings={openSettings}
        onBack={() => setView("chat")}
      />
      {view === "settings" ? <Settings claudeStatus={claudeStatus} /> : null}
      {view === "routes" ? <SavedRoutes canRun={!chat.isRunning} onRun={handleRunRoute} /> : null}
      {view === "chat" ? (
        <main className="chat">
          <MessageList
            runs={chat.runs}
            needsSetup={!aiReady && claudeStatus !== "connected"}
            onPick={setDraft}
            onOpenRoutes={openRoutes}
            onReadPage={readPage}
            onOpenSettings={openSettings}
          />
          {chat.pendingConfirm ? <ConfirmDialog pending={chat.pendingConfirm} /> : null}
          {chat.pendingQuestion && questionDetails ? (
            <DetailsCard
              key={questionDetails.map((detail) => detail.name).join()}
              pending={chat.pendingQuestion}
              details={questionDetails}
            />
          ) : null}
          {chat.pendingQuestion && !questionDetails ? (
            <QuestionCard pending={chat.pendingQuestion} />
          ) : null}
          <Composer
            value={draft}
            running={chat.isRunning}
            onChange={setDraft}
            onSubmit={handleSubmit}
            onStop={chat.stop}
            onOpenSettings={openSettings}
            onOpenRoutes={openRoutes}
          />
        </main>
      ) : null}
    </div>
  );
}
