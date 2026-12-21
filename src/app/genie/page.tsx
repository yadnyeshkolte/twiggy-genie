"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { CartPanel } from "@/components/CartPanel";
import { OrderTracker } from "@/components/OrderTracker";
import { PreviewBill, type ToolPart, ToolChit } from "@/components/ToolTrace";
import { useProfile } from "@/components/useProfile";
import { useVoice } from "./useVoice";

const SUGGESTIONS = [
  "Something spicy under ₹300 that arrives in 30 minutes",
  "Chicken biryani for two",
  "A light lunch, nothing fried",
  "Kuch meetha chahiye, 150 ke andar",
];

export default function GeniePage() {
  const { profile } = useProfile();
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const transport = useMemo(() => new DefaultChatTransport({ api: "/api/chat" }), []);
  const { messages, sendMessage, status, error, regenerate, stop } = useChat({ transport });
  const voice = useVoice((text) => send(text));
  const busy = status === "submitted" || status === "streaming";

  function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    void sendMessage({ text: t });
    setInput("");
  }

  // The bill refreshes whenever another tool call finishes; scroll to the newest message.
  const finishedTools = messages.flatMap((m) => m.parts).filter((p) => p.type === "dynamic-tool" && p.state === "output-available").length;
  useEffect(() => {
    // block body on purpose: scrollIntoView returns a Promise in current browsers, which must not become the effect's cleanup
    void endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, status]);

  // Read Genie's finished reply aloud when voice replies are on.
  const last = messages.at(-1);
  useEffect(() => {
    if (status === "ready" && last?.role === "assistant") {
      voice.speak(last.parts.filter((p) => p.type === "text").map((p) => p.text).join(" "));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- speak once per finished reply
  }, [status, last?.id]);

  const latestOrderId = [...messages]
    .flatMap((m) => m.parts)
    .reverse()
    .map((p) => (p.type === "dynamic-tool" && p.toolName === "place_order" && p.state === "output-available" ? (p.output as { order_id?: string })?.order_id : undefined))
    .find(Boolean);

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader profile={profile} />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-label="Chat with Genie" className="flex min-h-[70vh] flex-col">
          <div className="flex-1 space-y-5 pb-4">
            {messages.length === 0 && (
              <div className="pt-6">
                <h1 className="font-display text-4xl leading-tight text-kokum sm:text-5xl">{profile ? `What are you in the mood for, ${profile.name.split(" ")[0]}?` : "What are you in the mood for?"}</h1>
                <p className="mt-3 max-w-prose text-ink-soft">
                  Genie only picks dishes that fit your diet and allergies, shows you the bill, and orders when you say yes.
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} onClick={() => send(s)} className="rounded-full border border-steel-dark bg-white px-3.5 py-2 text-left text-sm hover:border-kokum hover:text-kokum">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, mi) => {
              const isLatest = mi === messages.length - 1;
              return (
                <div key={m.id} className={m.role === "user" ? "flex justify-end" : "space-y-2"}>
                  {m.role === "user" ? (
                    <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-kokum px-4 py-2.5 text-white">
                      {m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}
                    </p>
                  ) : (
                    m.parts.map((p, i) => {
                      if (p.type === "text") {
                        return p.text.trim() ? (
                          <p key={i} className="max-w-prose whitespace-pre-wrap leading-relaxed">
                            {p.text}
                          </p>
                        ) : null;
                      }
                      if (p.type !== "dynamic-tool") return null;
                      const part = p as unknown as ToolPart;
                      const out = part.output as { error?: unknown; confirmation_id?: string; order_id?: string } | undefined;
                      return (
                        <div key={i} className="space-y-2">
                          <ToolChit part={part} />
                          {part.toolName === "preview_order" && part.state === "output-available" && out?.confirmation_id && (
                            <PreviewBill output={out} actionable={isLatest && !busy} onConfirm={() => send("Yes, place it")} />
                          )}
                          {part.toolName === "place_order" && out?.order_id && <OrderTracker orderId={out.order_id} />}
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })}

            {status === "submitted" && <p className="text-sm text-ink-soft">Genie is thinking…</p>}
            {error && (
              <div role="alert" className="rounded-lg bg-chilli-soft px-3 py-2 text-sm text-chilli">
                {chatErrorText(error.message)}{" "}
                <button onClick={() => regenerate()} className="font-semibold underline">
                  Try again
                </button>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="sticky bottom-0 flex items-end gap-2 border-t border-steel bg-page pb-3 pt-3"
          >
            <label htmlFor="genie-input" className="sr-only">
              Message Genie
            </label>
            <textarea
              id="genie-input"
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              placeholder={voice.listening ? "Listening…" : "What would you like?"}
              className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-steel-dark bg-white px-4 py-2.5 focus:border-kokum focus:outline-none"
            />
            {voice.supported && (
              <button
                type="button"
                onClick={voice.listening ? voice.stopListening : voice.listen}
                aria-pressed={voice.listening}
                aria-label={voice.listening ? "Stop listening" : "Speak your order"}
                className={`h-11 w-11 shrink-0 rounded-xl border ${voice.listening ? "border-kokum bg-kokum text-white" : "border-steel-dark bg-white"}`}
              >
                <MicIcon />
              </button>
            )}
            {busy ? (
              <button type="button" onClick={() => stop()} className="h-11 shrink-0 rounded-xl border border-steel-dark bg-white px-4 font-semibold">
                Stop
              </button>
            ) : (
              <button type="submit" disabled={!input.trim()} className="h-11 shrink-0 rounded-xl bg-kokum px-5 font-semibold text-white disabled:opacity-40">
                Send
              </button>
            )}
          </form>
          {voice.supported && (
            <label className="flex items-center gap-2 pb-2 text-xs text-ink-soft">
              <input type="checkbox" checked={voice.speakReplies} onChange={(e) => voice.setSpeakReplies(e.target.checked)} />
              Read Genie&apos;s replies aloud
            </label>
          )}
        </section>

        <aside className="space-y-6 lg:sticky lg:top-6 lg:self-start">
          <CartPanel version={finishedTools} />
          {latestOrderId && (
            <div>
              <h2 className="mb-2 text-sm font-semibold">Tracking your order</h2>
              <OrderTracker orderId={latestOrderId} />
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}

/** useChat surfaces the response body as the message; show our API's human message, not raw JSON. */
function chatErrorText(raw: string) {
  try {
    const msg = JSON.parse(raw)?.error?.message;
    if (typeof msg === "string") return msg;
  } catch {
    // not JSON: fall through
  }
  return "Genie couldn't reply. Check your connection and try again.";
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" className="mx-auto h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}
