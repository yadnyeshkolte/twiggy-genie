"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/* Minimal typing for the browser Web Speech API (not in TypeScript's DOM lib). */
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
};

/** Voice in (speech recognition, Indian English) and voice out (speech synthesis), both in the browser. */
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const recognitionCtor = () => {
  const w = window as unknown as SpeechWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const noSubscribe = () => () => {};

export function useVoice(onTranscript: (text: string) => void) {
  // false during server rendering, real answer in the browser
  const supported = useSyncExternalStore(noSubscribe, () => !!recognitionCtor(), () => false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const cb = useRef(onTranscript);
  useEffect(() => {
    cb.current = onTranscript;
  });

  useEffect(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "en-IN";
    r.interimResults = false;
    r.onresult = (e) => {
      const text = Array.from(e.results).map((res) => res[0].transcript).join(" ");
      if (text.trim()) cb.current(text);
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
  }, []);

  const listen = useCallback(() => {
    window.speechSynthesis?.cancel();
    rec.current?.start();
    setListening(true);
  }, []);
  const stopListening = useCallback(() => rec.current?.stop(), []);

  const speak = useCallback(
    (text: string) => {
      if (!speakReplies || !text.trim() || !window.speechSynthesis) return;
      const u = new SpeechSynthesisUtterance(text.replace(/₹/g, "rupees "));
      u.lang = "en-IN";
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    },
    [speakReplies],
  );

  return { supported, listening, listen, stopListening, speak, speakReplies, setSpeakReplies };
}
