import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Send,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { CitationChips } from '../components/CitationChips';
import type { ChatMessage } from '../types';

interface AssistantViewProps {
  workspaceId: string;
  onOpenCitation: (docId: string, chunkId?: string) => void;
}

const SAMPLE_QUESTIONS = [
  'Why did we reject the AI automation idea?',
  'How did Project Alpha fix its low-cost cloud scalability issue?',
  'What was the outcome of automated testing in Project Delta?',
  'Which analytics vendor was chosen for Project Epsilon?',
  'What is Nexora Technologies Q4 stock split ratio?',
];

export const AssistantView: React.FC<AssistantViewProps> = ({
  workspaceId,
  onOpenCitation,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [feedbackStats, setFeedbackStats] = useState({ up: 0, down: 0 });
  const [input, setInput] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await apiRequest<{
        messages: ChatMessage[];
        feedbackStats: { up: number; down: number };
      }>('/api/assistant/history');
      setMessages(res.messages);
      setFeedbackStats(res.feedbackStats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load chat history.');
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [workspaceId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, asking]);

  const askQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || asking) return;
    setAsking(true);
    setError(null);
    setInput('');

    try {
      const res = await apiRequest<{
        userMessage: ChatMessage;
        assistantMessage: ChatMessage;
      }>('/api/assistant/ask', {
        method: 'POST',
        body: JSON.stringify({ question: q }),
      });
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setAsking(false);
    }
  };

  const sendFeedback = async (messageId: string, feedback: 'up' | 'down') => {
    try {
      const res = await apiRequest<{ message: ChatMessage }>('/api/assistant/feedback', {
        method: 'POST',
        body: JSON.stringify({ messageId, feedback }),
      });
      setMessages((prev) => prev.map((m) => (m.id === messageId ? res.message : m)));
      const nextUp = messages.filter((m) =>
        m.id === messageId ? feedback === 'up' : m.feedback === 'up'
      ).length;
      const nextDown = messages.filter((m) =>
        m.id === messageId ? feedback === 'down' : m.feedback === 'down'
      ).length;
      setFeedbackStats({ up: nextUp, down: nextDown });
    } catch {
      // ignore feedback transient failure
    }
  };

  const clearHistory = async () => {
    await apiRequest('/api/assistant/history', { method: 'DELETE' });
    setMessages([]);
  };

  return (
    <div className="flex h-[calc(100vh-8.5rem)] flex-col rounded-xl border border-slate-800 bg-[#0E1322] overflow-hidden">
      {/* Subheader */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-6 py-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            AI Knowledge Assistant (Grounded RAG)
          </h2>
          <p className="text-xs text-slate-400">
            Answers strictly from workspace documents and user-confirmed Consequence Memory outcomes with server-validated citations.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-400">
          <span className="font-mono-tabular">
            Feedback: {feedbackStats.up} helpful / {feedbackStats.down} flagged
          </span>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearHistory}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Thread
            </button>
          )}
        </div>
      </div>

      {/* Conversation Scroll Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {loadingHistory && (
          <div className="space-y-4">
            <div className="h-16 w-2/3 animate-pulse rounded-xl bg-slate-900" />
            <div className="h-32 w-4/5 animate-pulse rounded-xl bg-slate-900" />
          </div>
        )}

        {!loadingHistory && messages.length === 0 && (
          <div className="mx-auto max-w-2xl py-8 text-center">
            <Sparkles className="mx-auto h-8 w-8 text-violet-400" />
            <h3 className="mt-3 font-display text-lg font-semibold text-slate-100">
              Ask Project Echo Anything in Organizational Memory
            </h3>
            <p className="mt-1.5 text-xs text-slate-400">
              Follow-up questions automatically rewrite into standalone semantic retrieval queries.
              Unanswerable questions trigger a strict evidence refusal.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {SAMPLE_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => askQuestion(q)}
                  className="rounded-lg border border-slate-800 bg-[#080B14] px-3.5 py-2 text-left text-xs text-slate-300 hover:border-violet-500/50 hover:text-white transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => {
          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-2xl rounded-xl border border-violet-500/30 bg-violet-950/30 px-4 py-3 text-sm text-slate-100">
                  {msg.content}
                </div>
              </div>
            );
          }

          const s = msg.structured;
          return (
            <div key={msg.id} className="max-w-4xl rounded-xl border border-slate-800 bg-[#080B14]/80 p-5 space-y-4">
              {/* Evidence level header */}
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  {s?.evidenceLevel === 'none' ? (
                    <>
                      <ShieldAlert className="h-4 w-4 text-amber-400" />
                      <span className="text-amber-300">Evidence Level: None (Strict Refusal)</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2
                        className={`h-4 w-4 ${
                          s?.evidenceLevel === 'strong' ? 'text-emerald-400' : 'text-cyan-400'
                        }`}
                      />
                      <span className="text-slate-300 capitalize">
                        Evidence Level: {s?.evidenceLevel || 'strong'}
                      </span>
                    </>
                  )}
                </span>

                {/* Feedback buttons */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => sendFeedback(msg.id, 'up')}
                    className={`rounded-md p-1.5 transition-colors cursor-pointer ${
                      msg.feedback === 'up'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'text-slate-500 hover:bg-slate-800 hover:text-slate-300'
                    }`}
                    aria-label="Mark answer helpful"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => sendFeedback(msg.id, 'down')}
                    className={`rounded-md p-1.5 transition-colors cursor-pointer ${
                      msg.feedback === 'down'
                        ? 'bg-red-500/20 text-red-300'
                        : 'text-slate-500 hover:bg-slate-800 hover:text-slate-300'
                    }`}
                    aria-label="Mark answer unhelpful"
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Direct Grounded Answer */}
              <p className="text-sm leading-relaxed text-slate-100">{s?.answer || msg.content}</p>

              {/* Visually separated epistemic layers */}
              {s && s.evidenceLevel !== 'none' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80 text-xs">
                  {s.extractedFacts.length > 0 && (
                    <div className="rounded-lg border border-slate-800/90 bg-[#0E1322] p-3.5">
                      <p className="font-semibold text-cyan-300">Extracted Facts (From Records)</p>
                      <ul className="mt-2 list-disc pl-4 space-y-1 text-slate-300 leading-relaxed">
                        {s.extractedFacts.map((f, idx) => (
                          <li key={idx}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {s.aiInterpretation && (
                    <div className="rounded-lg border border-slate-800/90 bg-[#0E1322] p-3.5">
                      <p className="font-semibold text-violet-300">AI Interpretation</p>
                      <p className="mt-2 text-slate-300 leading-relaxed">{s.aiInterpretation}</p>
                    </div>
                  )}

                  {s.userConfirmedOutcomes.length > 0 && (
                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/15 p-3.5">
                      <p className="font-semibold text-emerald-300">
                        User-Confirmed Outcomes (Consequence Memory)
                      </p>
                      <ul className="mt-2 list-disc pl-4 space-y-1 text-slate-200 leading-relaxed">
                        {s.userConfirmedOutcomes.map((o, idx) => (
                          <li key={idx}>{o}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {s.recommendation && (
                    <div className="rounded-lg border border-slate-800/90 bg-[#0E1322] p-3.5">
                      <p className="font-semibold text-slate-200">Recommendation</p>
                      <p className="mt-2 text-slate-300 leading-relaxed">{s.recommendation}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Server-Validated Citation Chips */}
              {s && s.citations.length > 0 && (
                <div className="pt-1">
                  <p className="text-[11px] font-medium text-slate-400">
                    Validated Source Citations (Click to open highlighted excerpt)
                  </p>
                  <CitationChips citations={s.citations} onOpenCitation={onOpenCitation} />
                </div>
              )}
            </div>
          );
        })}

        {asking && (
          <div className="max-w-2xl rounded-xl border border-slate-800 bg-[#080B14] p-4 text-xs text-slate-400">
            Retrieving semantic chunks & Consequence Memory outcomes, validating citations...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input Footer */}
      <div className="border-t border-slate-800 p-4">
        {error && (
          <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            askQuestion(input);
          }}
          className="flex gap-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question or follow-up (e.g., 'Why did we reject the AI automation idea?')..."
            className="flex-1 rounded-lg border border-slate-700 bg-[#080B14] px-4 py-2.5 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={asking || !input.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Send className="h-4 w-4" />
            Ask Echo
          </button>
        </form>
      </div>
    </div>
  );
};
