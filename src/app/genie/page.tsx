"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { CartPanel, useCart } from "@/components/CartPanel";
import { GenieMark } from "@/components/GenieMark";
import { Markdown } from "@/components/Markdown";
import { OrderTracker } from "@/components/OrderTracker";
import { stampLines } from "@/components/Stamp";
import { PreviewBill, type ToolPart, ToolTrail } from "@/components/ToolTrace";
import { useProfile } from "@/components/useProfile";
import { rupees } from "@/lib/client/api";
import { useVoice } from "./useVoice";

const SUGGESTIONS = [
  "Something spicy under ₹300 that arrives in 30 minutes",
  "Chicken biryani for two",
  "A light lunch, nothing fried",
  "Kuch meetha chahiye, 150 ke andar",
];

const toolParts = (m: UIMessage) => m.parts.filter((p) => p.type === "dynamic-tool") as unknown as ToolPart[];
const placedId = (p: ToolPart) => (p.toolName === "place_order" && p.state === "output-available" ? (p.output?.order_id as string | undefined) : undefined);

export default function GeniePage() {
  const { profile } = useProfile();
  const [input, setInput] = useState("");
  const [billOpen, setBillOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const transport = useMemo(() => new DefaultChatTransport({ api: "/api/chat" }), []);
  const { messages, sendMessage, status, error, regenerate, stop } = useChat({ transport });
  const voice = useVoice((text) => send(text));
  const busy = status === "submitted" || status === "streaming";
  const stamp = stampLines(profile);

  function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    void sendMessage({ text: t });
    setInput("");
  }

  // The bill refetches whenever another tool call finishes.
  const finishedTools = messages.flatMap(toolParts).filter((p) => p.state === "output-available").length;
  const cart = useCart(finishedTools);

  useEffect(() => {
    // block body on purpose: scrollIntoView returns a Promise in current browsers, which must not become the effect's cleanup
    void endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, status]);

  useEffect(() => {
    if (!billOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setBillOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [billOpen]);

  // Read Genie's finished reply aloud when voice replies are on.
  const last = messages.at(-1);
  useEffect(() => {
    if (status === "ready" && last?.role === "assistant") {
      voice.speak(last.parts.filter((p) => p.type === "text").map((p) => p.text).join(" "));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- speak once per finished reply
  }, [status, last?.id]);

  // An order placed in any later turn means earlier bills are settled.
  const placedAfter = (index: number) => messages.slice(index).some((m) => toolParts(m).some((p) => placedId(p)));

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader profile={profile} />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-label="Chat with Genie" className="flex min-w-0 flex-col pt-6">
          <div className="flex-1 space-y-7 pb-6" aria-live="polite">
            {messages.length === 0 && <Welcome name={profile?.name} onPick={send} />}

            {messages.map((m, mi) => {
              if (m.role === "user") {
                return (
                  <div key={m.id} className="flex justify-end">
                    <p className="max-w-[85%] rounded-2xl rounded-br-md bg-kokum px-4 py-2.5 whitespace-pre-wrap text-white shadow-[0_1px_0_var(--color-kokum-dark)]">
                      {m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}
                    </p>
                  </div>
                );
              }
              const isLatest = mi === messages.length - 1;
              const tools = toolParts(m);
              const text = m.parts.map((p) => (p.type === "text" ? p.text : "")).join("").trim();
              const preview = tools.findLast((p) => p.toolName === "preview_order" && p.state === "output-available" && p.output?.confirmation_id);
              const orderIds = tools.map(placedId).filter(Boolean) as string[];
              return (
                <article key={m.id} className="flex gap-3" aria-label="Genie">
                  <GenieMark className="mt-0.5 h-7 w-7" />
                  <div className="min-w-0 flex-1 space-y-3">
                    {tools.length > 0 && <ToolTrail parts={tools} live={isLatest && busy} />}
                    {text && (
                      <div className="max-w-prose leading-relaxed">
                        <Markdown text={text} />
                      </div>
                    )}
                    {preview && (
                      <PreviewBill
                        output={preview.output}
                        stamp={stamp}
                        state={placedAfter(mi) ? "placed" : isLatest && !busy ? "ask" : "stale"}
                        onConfirm={() => send("Yes, place it")}
                      />
                    )}
                    {orderIds.map((id) => (
                      <OrderTracker key={id} orderId={id} />
                    ))}
                  </div>
                </article>
              );
            })}

            {status === "submitted" && (
              <div className="flex items-center gap-3" role="status">
                <GenieMark className="h-7 w-7" />
                <span className="typing flex gap-1" aria-label="Genie is thinking">
                  <span className="h-2 w-2 rounded-full bg-kokum" />
                  <span className="h-2 w-2 rounded-full bg-kokum" />
                  <span className="h-2 w-2 rounded-full bg-kokum" />
                </span>
              </div>
            )}
            {error && (
              <div role="alert" className="ml-10 rounded-lg bg-chilli-soft px-3 py-2 text-sm text-chilli">
                {chatErrorText(error.message)}{" "}
                <button onClick={() => regenerate()} className="font-semibold underline">
                  Try again
                </button>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-page from-70% px-4 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {/* Phones: the bill lives behind this bar instead of in a side column. */}
            {cart.cart && cart.cart.items.length > 0 && (
              <button
                onClick={() => setBillOpen(true)}
                className="font-print mb-2 flex w-full items-center gap-3 rounded-xl bg-ink px-4 py-2.5 text-left text-white lg:hidden"
              >
                <span className="flex-1">
                  Your bill: {cart.cart.item_count} {cart.cart.item_count === 1 ? "item" : "items"}
                </span>
                <span className="text-lg font-bold">{rupees(cart.cart.total)}</span>
                <span className="text-sm text-haldi">View</span>
              </button>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
              className="flex items-end gap-1.5 rounded-2xl bg-white p-1.5 shadow-[0_0_0_1px_var(--color-steel-dark),0_10px_24px_rgb(31_26_36/0.07)] focus-within:shadow-[0_0_0_2px_var(--color-kokum),0_10px_24px_rgb(31_26_36/0.07)]"
            >
              <label htmlFor="genie-input" className="sr-only">
                Message Genie
              </label>
              <textarea
                id="genie-input"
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
                className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 focus:outline-none focus-visible:outline-none"
              />
              {voice.supported && (
                <button
                  type="button"
                  onClick={voice.listening ? voice.stopListening : voice.listen}
                  aria-pressed={voice.listening}
                  aria-label={voice.listening ? "Stop listening" : "Speak your order"}
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${voice.listening ? "animate-pulse bg-kokum text-white" : "text-ink-soft hover:bg-page hover:text-ink"}`}
                >
                  <MicIcon />
                </button>
              )}
              {busy ? (
                <button type="button" onClick={() => stop()} className="h-11 shrink-0 rounded-xl bg-page px-4 font-semibold text-ink hover:bg-steel">
                  Stop
                </button>
              ) : (
                <button type="submit" disabled={!input.trim()} className="h-11 shrink-0 rounded-xl bg-kokum px-5 font-semibold text-white hover:bg-kokum-dark disabled:bg-steel disabled:text-ink-soft">
                  Send
                </button>
              )}
            </form>
            {voice.supported && (
              <label className="mt-2 flex w-fit items-center gap-2 px-1 text-xs text-ink-soft">
                <input type="checkbox" className="accent-kokum" checked={voice.speakReplies} onChange={(e) => voice.setSpeakReplies(e.target.checked)} />
                Read Genie&apos;s replies aloud
              </label>
            )}
          </div>
        </section>

        <aside className="hidden pt-8 lg:block">
          <div className="sticky top-20 pt-2">
            <CartPanel state={cart} stamp={stamp} />
          </div>
        </aside>
      </main>

      {billOpen && (
        <div className="fixed inset-0 z-40 flex items-end bg-ink/40 lg:hidden" onClick={() => setBillOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Your bill" className="w-full rounded-t-3xl bg-page px-4 pt-3 pb-[max(2rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-steel-dark" aria-hidden />
            <CartPanel state={cart} stamp={stamp} />
            <button onClick={() => setBillOpen(false)} className="mt-6 w-full rounded-xl bg-white py-3 font-semibold">
              Back to chat
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Welcome({ name, onPick }: { name?: string; onPick: (s: string) => void }) {
  const first = name?.replace(/\s*\(demo\)$/, "").split(" ")[0];
  return (
    <div className="pt-4 sm:pt-10">
      <h1 className="font-display text-4xl leading-[1.1] text-kokum sm:text-6xl">{first ? `${first}, what are you in the mood for?` : "What are you in the mood for?"}</h1>
      <p className="mt-4 max-w-[38rem] text-lg leading-relaxed text-ink-soft">
        Say it like you would to a friend. Genie only picks dishes that fit your diet and allergies, shows you the bill, and orders when you say yes.
      </p>

      <div className="mt-8 max-w-xl rounded-sm bg-white px-5 py-4 shadow-[0_1px_0_#cfd6db,0_10px_18px_rgb(31_26_36/0.05)]">
        <p className="font-print text-sm text-ink-soft">Try saying</p>
        <ul className="mt-1 divide-y divide-dashed divide-steel-dark">
          {SUGGESTIONS.map((s) => (
            <li key={s}>
              <button onClick={() => onPick(s)} className="group flex w-full items-center gap-3 py-2.5 text-left hover:text-kokum">
                <span className="flex-1">&ldquo;{s}&rdquo;</span>
                <svg viewBox="0 0 16 16" aria-hidden className="h-4 w-4 shrink-0 text-steel-dark group-hover:text-kokum" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 8h10m-4-4 4 4-4 4" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** useChat surfaces the response body as the message; show our API's human message, not raw JSON. */
function chatErrorText(raw: string) {
  try {
    const msg = JSON.parse(raw)?.error?.message;
    if (typeof msg === "string") return msg;
  } catch {
    // not JSON: the stream's own error text, already written for people (see /api/chat onError)
    if (raw.startsWith("Genie")) return raw;
  }
  return "Genie couldn't reply. Check your connection and try again.";
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}
