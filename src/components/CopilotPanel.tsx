import { useState } from 'react';
import { authFetch } from '../lib/firebase.ts';

export interface ChatMessage {
  id: string;
  role: 'u' | 'a';
  text: string;
}

interface CopilotPanelProps {
  messages: ChatMessage[];
  provider: string;
  onChangeProvider: (p: string) => void;
  onAsk: (question: string) => void;
  busy: boolean;
  isSignedIn: boolean;
  configuredProviders: string[];
  onSavedConnector: (provider: string) => void;
  onClose?: () => void;
  yearCount?: number;
}

export function CopilotPanel({
  messages,
  provider,
  onChangeProvider,
  onAsk,
  busy,
  isSignedIn,
  configuredProviders,
  onSavedConnector,
  onClose,
  yearCount = 5,
}: CopilotPanelProps) {
  const quickPrompts = [
    `Summarise ${yearCount} years`,
    'Why did margins change?',
    'Biggest risks?',
    'Explain the debt position',
  ];
  const [draft, setDraft] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [customEndpoint, setCustomEndpoint] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<string | null>(null);

  const submitQuestion = () => {
    const q = draft.trim();
    if (!q || busy) return;
    setDraft('');
    onAsk(q);
  };

  const handleSaveConnector = async () => {
    if (!apiKeyInput.trim()) return;
    setSavingKey(true);
    setKeyStatus(null);
    try {
      const resp = await authFetch('/api/ai/connectors', {
        method: 'POST',
        body: JSON.stringify({
          provider,
          apiKey: apiKeyInput.trim(),
          customEndpoint: provider === 'cus' ? customEndpoint.trim() : undefined,
          customModel: customModel.trim() || undefined,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setKeyStatus(json.error || 'Could not save connector.');
      } else {
        setApiKeyInput('');
        setKeyStatus(`Encrypted key saved on server (${json.maskedHint}).`);
        onSavedConnector(provider);
      }
    } catch (err) {
      setKeyStatus(err instanceof Error ? err.message : 'Sign in required to store server-side keys.');
    } finally {
      setSavingKey(false);
    }
  };

  const isExternalProvider = provider !== 'gemini';
  const hasSavedKey = configuredProviders.includes(provider);

  return (
    <aside
      className="flex flex-col border-l border-[#18181d] bg-[#030304] min-h-0 h-full"
      aria-label="AI Financial Analyst Copilot"
    >
      <div className="ph">
        <span>Copilot</span>
        <div className="flex items-center gap-1.5">
          <select
            aria-label="AI provider"
            value={provider}
            onChange={(e) => {
              onChangeProvider(e.target.value);
              setKeyStatus(null);
            }}
            className="fs-select text-xs py-1 px-2"
          >
          <option value="gemini">Gemini (built in)</option>
          <option value="gpt">ChatGPT</option>
          <option value="claude">Claude</option>
          <option value="cop">Microsoft Copilot</option>
          <option value="cus">Custom OpenAI API</option>
          </select>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Copilot panel"
              className="btn xl:hidden text-xs py-0.5 px-2"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {isExternalProvider && (
        <div className="pb border-b border-[#18181d] space-y-2">
          <div className="text-xs text-[#8a8a95]">
            {hasSavedKey
              ? 'Encrypted connector key saved on server.'
              : 'Connect your provider key (encrypted server-side in PostgreSQL; local deterministic analyst answers if unconfigured).'}
          </div>
          {isSignedIn ? (
            <>
              <input
                type="password"
                aria-label="Provider API key"
                placeholder="Paste provider API key"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                className="fs-input w-full text-xs"
              />
              {provider === 'cus' && (
                <input
                  type="url"
                  aria-label="Custom HTTPS endpoint"
                  placeholder="https://api.example.com/v1/chat/completions"
                  value={customEndpoint}
                  onChange={(e) => setCustomEndpoint(e.target.value)}
                  className="fs-input w-full text-xs"
                />
              )}
              <input
                type="text"
                aria-label="Optional model name"
                placeholder="Optional model override"
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                className="fs-input w-full text-xs"
              />
              <button
                type="button"
                className="btn text-xs"
                onClick={handleSaveConnector}
                disabled={savingKey || !apiKeyInput.trim()}
              >
                {savingKey ? 'Encrypting…' : 'Save key'}
              </button>
              {keyStatus && <div className="text-xs text-white">{keyStatus}</div>}
            </>
          ) : (
            <div className="text-xs text-[#d4d4dc]">
              Sign in with Google to save encrypted external AI keys. Built-in Gemini works without signing in.
            </div>
          )}
        </div>
      )}

      <div className="flex-1 overflow-auto p-2.5 space-y-2" aria-live="polite">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`p-2.5 rounded-[8px] whitespace-pre-wrap text-[12.5px] leading-relaxed ${
              m.role === 'u'
                ? 'bg-[#15151b] ml-6 text-[#ecece9]'
                : 'border border-[#18181d] bg-[#060608] text-[#ecece9]'
            }`}
          >
            {m.text}
          </div>
        ))}
      </div>

      <div className="pb border-t border-[#18181d]">
        <div className="flex flex-wrap gap-1.5 mb-2">
          {quickPrompts.map((qp) => (
            <button
              key={qp}
              type="button"
              className="btn text-[11px] py-1 px-2"
              disabled={busy}
              onClick={() => onAsk(qp)}
            >
              {qp}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            aria-label="Ask about the company"
            placeholder="Ask about the company"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitQuestion()}
            className="fs-input flex-1 min-w-0 text-xs"
          />
          <button
            type="button"
            className="btn pri text-xs"
            onClick={submitQuestion}
            disabled={busy || !draft.trim()}
          >
            {busy ? '…' : 'Ask'}
          </button>
        </div>
      </div>
    </aside>
  );
}
