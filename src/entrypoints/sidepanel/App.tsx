import { useState } from "react";
import { Composer } from "@/components/chat/Composer";
import { ConfirmDialog } from "@/components/chat/ConfirmDialog";
import { Header } from "@/components/Header";
import { MessageList } from "@/components/chat/MessageList";
import { QuestionCard } from "@/components/chat/QuestionCard";
import { Settings } from "@/components/settings/Settings";
import { useChat } from "@/hooks/useChat";

type View = "chat" | "settings";

export function App() {
  const [view, setView] = useState<View>("chat");
  const [draft, setDraft] = useState("");
  const chat = useChat();

  function handleSubmit(text: string) {
    setDraft("");
    void chat.start(text);
  }

  function handleNewChat() {
    chat.reset();
    setDraft("");
  }

  return (
    <div className="app">
      <Header
        view={view}
        canReset={chat.runs.length > 0}
        canReadPage={!chat.isRunning}
        onReadPage={() => void chat.readPage()}
        onNewChat={handleNewChat}
        onOpenSettings={() => setView("settings")}
        onBack={() => setView("chat")}
      />
      {view === "settings" ? (
        <Settings />
      ) : (
        <main className="chat">
          <MessageList runs={chat.runs} onPickSuggestion={setDraft} />
          {chat.pendingConfirm ? <ConfirmDialog pending={chat.pendingConfirm} /> : null}
          {chat.pendingQuestion ? <QuestionCard pending={chat.pendingQuestion} /> : null}
          <Composer
            value={draft}
            running={chat.isRunning}
            onChange={setDraft}
            onSubmit={handleSubmit}
            onStop={chat.stop}
            onOpenSettings={() => setView("settings")}
          />
        </main>
      )}
    </div>
  );
}
