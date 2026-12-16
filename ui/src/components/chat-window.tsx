import { MessageList } from './message-list';
import { InputBar } from './input-bar';
import { AppShell } from './layout/app-shell';
import { useChat } from '@/hooks/use-chat';
import { useSessions } from '@/hooks/use-sessions';
import { useAgent } from '@/lib/agent-context';
import { MessageSquare } from 'lucide-react';
import { SetupCard } from './setup/setup-card';
import { YoloBanner, YoloToggle } from './yolo-toggle';

/** Per-agent openers. An agent with none gets a plain prompt. */
const SUGGESTED_QUESTIONS: Record<string, string[]> = {
  'moco-assistant': [
    'How do I create a state machine workflow?',
    'What activity types are available?',
    'How do expressions work in moco?',
  ],
};

export function ChatWindow() {
  const { agentId, displayName, readOnly, configError } = useAgent();
  const { activeSessionId, refresh } = useSessions();

  // The sidebar owns which conversation is open; this hook only shows and sends
  // into it. Refreshing after each turn is what makes a brand new conversation
  // appear in the list, titled from its first message.
  const { messages, isLoading, isHydrating, sendMessage, respond, stopTurn, rate, progress, retry, allowYolo, yolo, setYolo } = useChat({
    sessionId: activeSessionId,
    onTurnComplete: refresh,
  });

  const isEmpty = messages.length === 0 && !isLoading && !isHydrating;
  const suggestions = SUGGESTED_QUESTIONS[agentId] ?? [];

  return (
    <AppShell
      current="chat"
      title={
        <>
          <span className="text-gray-400">Chat</span>
          <span className="mx-2 text-gray-600">/</span>
          {displayName}
        </>
      }
    >
      {configError && (
        <div className="border-b border-red-900/60 bg-red-950/30 px-4 py-2 text-xs text-red-300">
          Could not load agent “{agentId}”: {configError}
        </div>
      )}

      {isEmpty ? (
        <div className="flex flex-1 items-center justify-center px-4">
          <div className="max-w-md text-center">
            <MessageSquare className="mx-auto mb-4 h-12 w-12 text-gray-700" />
            <h2 className="mb-2 text-lg font-medium text-gray-300">Ask {displayName}</h2>
            <p className="mb-6 text-sm text-gray-500">
              Conversations are kept per agent; switch agents in Settings.
            </p>
            {/* First run (F70): what to set up, before a question meets an apology. */}
            <div className="mb-6">
              <SetupCard compact />
            </div>
            <div className="flex flex-col gap-2">
              {suggestions.map((q) => (
                <button
                  key={q}
                  onClick={() => sendMessage(q)}
                  className="rounded-lg border border-gray-800 bg-gray-900 px-4 py-2.5 text-left text-sm text-gray-300 transition-colors hover:border-gray-700 hover:bg-gray-800"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <MessageList
          messages={messages}
          isLoading={isLoading}
          progress={progress}
          onRespond={readOnly === false ? respond : undefined}
          onRate={readOnly === false ? rate : undefined}
          onRetry={retry}
          onStop={readOnly === false ? stopTurn : undefined}
        />
      )}

      {allowYolo && yolo && <YoloBanner />}
      {/* Open while a turn runs: a message sent then is answered after it, or the
          user stops that turn (the session asks). */}
      <InputBar
        onSend={sendMessage}
        disabled={isHydrating}
        leading={allowYolo ? <YoloToggle yolo={yolo} onChange={setYolo} disabled={isHydrating} /> : undefined}
      />
    </AppShell>
  );
}
