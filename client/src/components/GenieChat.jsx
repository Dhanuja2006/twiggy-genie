import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { api } from '../api.js';

function renderRichText(text) {
  if (!text) return null;
  // Safe lightweight markdown renderer for **bold**, `code`, and > blockquotes
  const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          style={{
            background: 'var(--surface-muted)',
            padding: '1px 5px',
            borderRadius: 5,
            fontSize: '0.9em',
            fontFamily: 'ui-monospace, monospace',
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function ToolTrace({ calls }) {
  const [open, setOpen] = useState(false);
  if (!calls || calls.length === 0) return null;
  const errCount = calls.filter((c) => c.is_error).length;

  return (
    <div className="trace-wrap">
      <button type="button" className="trace-toggle" onClick={() => setOpen((o) => !o)}>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <Wrench size={12} />
        <span>
          {calls.length} MCP tool call{calls.length > 1 ? 's' : ''}
          {errCount > 0 ? ` · ${errCount} guardrail block${errCount > 1 ? 's' : ''}` : ''}
        </span>
      </button>
      {open && (
        <div className="trace-list">
          {calls.map((c, i) => (
            <div key={i} className={`trace-item ${c.is_error ? 'err' : ''}`}>
              <div className="trace-item-head">
                <span>{c.tool}</span>
                <span style={{ opacity: 0.7 }}>{c.latency_ms ?? 0}ms</span>
              </div>
              <div className="trace-summary">{c.summary}</div>
              {c.args && Object.keys(c.args).length > 0 && (
                <div className="trace-args">args: {JSON.stringify(c.args)}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function GenieChat({ user, orders, onCartRefresh, onOrderPlaced }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [suggestions, setSuggestions] = useState({ greeting: 'Hi', chips: [] });
  const [usuals, setUsuals] = useState([]);
  const [agentInfo, setAgentInfo] = useState(null);
  const [listening, setListening] = useState(false);
  const [voiceOut, setVoiceOut] = useState(false);
  const [pendingState, setPendingState] = useState(null);

  const endRef = useRef(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    api
      .getChatHistory()
      .then((data) => {
        setMessages(data.messages || []);
        setPendingState(data.pending_state || null);
        if (data.suggestions) setSuggestions(data.suggestions);
        setUsuals(data.usuals || []);
        setAgentInfo(data.agent || null);
      })
      .catch(() => {});
  }, [user.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  const speak = (text) => {
    if (!voiceOut || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const cleaned = String(text).replace(/[*`#]/g, '').slice(0, 320);
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.lang = 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  const toggleMic = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput(transcript);
        sendMessage(transcript);
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendMessage = async (textOverride) => {
    const text = (textOverride ?? input).trim();
    if (!text || streaming) return;
    setInput('');
    setStreaming(true);

    const tempAssistantId = `tmp-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: text, timestamp: new Date().toISOString() },
      {
        id: tempAssistantId,
        role: 'assistant',
        content: '',
        tool_calls: [],
        preview: null,
        order: null,
        streaming: true,
      },
    ]);

    try {
      await api.streamGenieChat(text, {
        tool_result: (entry) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId ? { ...m, tool_calls: [...(m.tool_calls || []), entry] } : m
            )
          );
        },
        token: ({ text: chunk }) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId ? { ...m, content: (m.content || '') + chunk } : m
            )
          );
        },
        preview: (p) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAssistantId ? { ...m, preview: p } : m))
          );
        },
        order: (o) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAssistantId ? { ...m, order: o } : m))
          );
          onOrderPlaced?.(o);
        },
        done: (out) => {
          setPendingState(out.pending_state || null);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
                ? { ...m, content: out.reply, streaming: false, preview: out.preview, order: out.order }
                : m
            )
          );
          speak(out.reply);
          onCartRefresh?.();
        },
        error: ({ error }) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
                ? { ...m, content: `Error: ${error}`, streaming: false }
                : m
            )
          );
        },
      });
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempAssistantId ? { ...m, content: `Error: ${err.message}`, streaming: false } : m
        )
      );
    } finally {
      setStreaming(false);
    }
  };

  const resetChat = async () => {
    await api.resetChat();
    setMessages([]);
    setPendingState(null);
  };

  // Match latest live SSE status for any order card shown in chat
  const getLiveOrder = (o) => {
    if (!o) return null;
    return orders.find((x) => x.order_id === o.order_id) || o;
  };

  return (
    <section className="chat-pane">
      <div className="chat-header">
        <div className="agent-status">
          <span className="dot-live" />
          <strong>Genie MCP Agent</strong>
          {agentInfo && (
            <span style={{ opacity: 0.75 }}>
              · {agentInfo.provider} ({agentInfo.model})
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setVoiceOut((v) => !v)}
            title="Toggle voice readback"
          >
            {voiceOut ? <Volume2 size={14} color="#fc5c24" /> : <VolumeX size={14} />}
            {voiceOut ? 'Voice on' : 'Voice off'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetChat}>
            <RotateCcw size={14} /> New chat
          </button>
        </div>
      </div>

      <div className="chat-messages">
        {messages.length === 0 ? (
          <div className="welcome-box">
            <div className="welcome-icon">
              <Sparkles size={26} />
            </div>
            <h2>
              {suggestions.greeting}, {user.name.split(' ')[0]}!
            </h2>
            <p>
              Tell Genie what you're craving in English or Hinglish. Every tool call runs over{' '}
              <code>/mcp</code> with your <strong>{user.diet}</strong> diet and{' '}
              <strong>{user.allergens?.length ? user.allergens.join(', ') : 'no'}</strong> allergen
              rules enforced in code.
            </p>
            <div className="suggestion-grid">
              {suggestions.chips.map((chip, i) => (
                <button
                  key={i}
                  type="button"
                  className="suggestion-chip"
                  onClick={() => sendMessage(chip)}
                >
                  {chip}
                </button>
              ))}
              {usuals.length > 0 && (
                <button
                  type="button"
                  className="suggestion-chip"
                  style={{ borderColor: '#fc5c24', color: '#e24c17' }}
                  onClick={() => sendMessage(`Order my usual from ${usuals[0].restaurant_name}`)}
                >
                  ↺ Your usual from {usuals[0].restaurant_name}
                </button>
              )}
              <button
                type="button"
                className="suggestion-chip"
                onClick={() => sendMessage('something nice')}
              >
                Ask: "something nice"
              </button>
            </div>
          </div>
        ) : (
          messages.map((m, i) => {
            const isLast = i === messages.length - 1;
            const liveOrder = getLiveOrder(m.order);
            return (
              <div key={m.id || i} className={`msg-row ${m.role}`}>
                {m.role === 'assistant' && <ToolTrace calls={m.tool_calls} />}
                <div className="msg-bubble">
                  {m.content ? renderRichText(m.content) : m.streaming ? 'Thinking over /mcp...' : ''}
                </div>

                {m.role === 'assistant' && m.preview && isLast && pendingState && (
                  <div className={`preview-card ${m.preview.requires_high_value_confirm ? 'high-value' : ''}`}>
                    <div className="preview-head">
                      <span className="preview-title">
                        {m.preview.restaurant_name} · ₹{m.preview.total}
                      </span>
                      <span className="preview-id">{m.preview.confirmation_id}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      ETA ~{m.preview.eta_minutes} mins · Deliver to {m.preview.delivery_address}
                    </div>
                    {m.preview.requires_high_value_confirm && (
                      <div className="warn-strip" style={{ marginTop: 8, marginBottom: 0 }}>
                        <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                        <span>
                          {pendingState.type === 'confirm_high_value'
                            ? 'Final confirmation required (total > ₹2,000).'
                            : 'Above ₹2,000 — you will be asked to confirm twice.'}
                        </span>
                      </div>
                    )}
                    <div className="preview-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={streaming}
                        onClick={() => sendMessage('yes')}
                      >
                        {pendingState.type === 'confirm_high_value'
                          ? `Yes, confirm ₹${m.preview.total}`
                          : m.preview.requires_high_value_confirm
                            ? 'Continue (1/2)'
                            : 'Yes, place order'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={streaming}
                        onClick={() => sendMessage('make it two')}
                      >
                        Make it two
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={streaming}
                        onClick={() => sendMessage('cancel')}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {m.role === 'assistant' && liveOrder && (
                  <div className="preview-card" style={{ borderColor: '#bbf7d0', background: '#f0fdf4' }}>
                    <div className="preview-head">
                      <span className="preview-title">
                        Live Order · {liveOrder.restaurant_name}
                      </span>
                      <span
                        className="preview-id"
                        style={{ background: '#dcfce7', color: '#15803d', fontWeight: 700 }}
                      >
                        {liveOrder.status}
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {liveOrder.order_id} · ₹{liveOrder.total} · ETA ~{liveOrder.eta_minutes} mins
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <div className="chat-composer">
        <form
          className="composer-box"
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='Try "spicy veg under 300 in 30 mins, no peanuts" or "make it two"...'
            disabled={streaming}
          />
          <button
            type="button"
            className={`btn btn-ghost btn-sm mic-btn ${listening ? 'listening' : ''}`}
            onClick={toggleMic}
            title="Voice input (Speech-to-Text)"
          >
            {listening ? <MicOff size={17} /> : <Mic size={17} />}
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={streaming || !input.trim()}>
            <Send size={15} /> {streaming ? 'Sending' : 'Send'}
          </button>
        </form>
        <div className="composer-hint">
          <span>Supports English &amp; Hinglish · Voice mic (Web Speech API)</span>
          <span>Multi-turn: "make it two" · "swap for less spicy" · "track my order"</span>
        </div>
      </div>
    </section>
  );
}

