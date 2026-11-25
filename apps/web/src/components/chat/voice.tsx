"use client";

import { useEffect, useRef, useState } from "react";
import { fmtDuration } from "@connect/shared";
import { Icon } from "../icons";
import { useT } from "@/lib/i18n/client";

/** Voice messages (website): up to 3 minutes, ~32 kbps Opus, and always under the 2 MB file limit (D07). */
export const VOICE_MAX_SEC = 180;
const MAX_BYTES = 2 * 1024 * 1024 - 64 * 1024;

export const voiceSupported = () => typeof window !== "undefined" && typeof window.MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

/** A microphone (no icon for it in the design set). Uses the text colour. */
export function MicIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
      <line x1="12" x2="12" y1="18" y2="22" />
    </svg>
  );
}

type Uploaded = { id: string; name: string; mime: string; size: number; width: number | null; height: number | null };

/**
 * Recording bar that replaces the message box while recording: timer, live level bars, Cancel and Send.
 * Send uploads "Voice message.webm" (or .m4a on Safari) with its length, then `onSend` posts it.
 */
export function VoiceRecorder({ conversationId, onSend, onCancel }: { conversationId: string; onSend: (file: Uploaded) => Promise<void>; onCancel: () => void }) {
  const [sec, setSec] = useState(0);
  const t = useT();
  const [levels, setLevels] = useState<number[]>(() => Array(28).fill(0.05));
  const [state, setState] = useState<"starting" | "recording" | "sending" | "error">("starting");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const bytes = useRef(0);
  const started = useRef(0);
  const stopFor = useRef<"send" | "cancel" | null>(null);
  const cleanup = useRef<() => void>(() => {});

  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let tick: ReturnType<typeof setInterval> | null = null;
    let ctx: AudioContext | null = null;
    let stream: MediaStream | null = null;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
        const r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 });
        rec.current = r;
        r.ondataavailable = (e) => {
          if (!e.data.size) return;
          chunks.current.push(e.data);
          bytes.current += e.data.size;
          if (bytes.current > MAX_BYTES && r.state === "recording") {
            stopFor.current = stopFor.current ?? "send";
            r.stop();
          }
        };
        r.onstop = () => void finish();
        r.start(1000);
        started.current = Date.now();
        setState("recording");
        tick = setInterval(() => {
          const s = Math.floor((Date.now() - started.current) / 1000);
          setSec(s);
          if (s >= VOICE_MAX_SEC && r.state === "recording") {
            stopFor.current = stopFor.current ?? "send";
            r.stop();
          }
        }, 250);
        // Level bars: loudness of the last moments
        ctx = new AudioContext();
        const an = ctx.createAnalyser();
        an.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(an);
        const buf = new Uint8Array(an.fftSize);
        let last = 0;
        const draw = (t: number) => {
          raf = requestAnimationFrame(draw);
          if (t - last < 90) return;
          last = t;
          an.getByteTimeDomainData(buf);
          let peak = 0;
          for (const v of buf) peak = Math.max(peak, Math.abs(v - 128) / 128);
          setLevels((l) => [...l.slice(1), Math.max(0.05, Math.min(1, peak * 1.6))]);
        };
        raf = requestAnimationFrame(draw);
      } catch (e) {
        setState("error");
        setError(e instanceof DOMException && e.name === "NotAllowedError" ? t("message.voice.micBlocked") : t("message.voice.micFailed"));
      }
    })();
    cleanup.current = () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (tick) clearInterval(tick);
      void ctx?.close().catch(() => {});
      stream?.getTracks().forEach((t) => t.stop());
    };
    return () => {
      if (rec.current?.state === "recording") {
        stopFor.current = "cancel";
        rec.current.stop();
      }
      cleanup.current();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function finish() {
    cleanup.current();
    const why = stopFor.current;
    if (why !== "send") return;
    const r = rec.current;
    const mime = (r?.mimeType || chunks.current[0]?.type || "audio/webm").split(";")[0]!;
    const blob = new Blob(chunks.current, { type: mime });
    const duration = Math.max(1, Math.round((Date.now() - started.current) / 1000));
    if (blob.size > 2 * 1024 * 1024) {
      setState("error");
      return setError(t("message.voice.tooBig"));
    }
    setState("sending");
    const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
    const fd = new FormData();
    fd.set("file", new File([blob], `Voice message.${ext}`, { type: mime }));
    fd.set("conversationId", conversationId);
    fd.set("duration", String(Math.min(duration, VOICE_MAX_SEC)));
    const res = await fetch("/api/chat/files", { method: "POST", body: fd }).catch(() => null);
    const j = res ? ((await res.json().catch(() => ({}))) as Uploaded & { error?: string }) : ({ error: t("message.voice.networkError") } as Uploaded & { error?: string });
    if (!res?.ok || !j.id) {
      setState("error");
      return setError(j.error ?? t("message.voice.uploadFailed"));
    }
    try {
      await onSend(j);
    } catch (e) {
      setState("error");
      setError(e instanceof Error ? e.message : t("message.voice.sendFailed"));
    }
  }

  const stop = (why: "send" | "cancel") => {
    stopFor.current = why;
    if (rec.current?.state === "recording") rec.current.stop();
    if (why === "cancel") onCancel();
  };
  const left = VOICE_MAX_SEC - sec;
  return (
    <div className="flex items-center gap-2.5 px-3 py-2.5" role="group" aria-label={t("message.voice.recording")}>
      {state === "error" ? (
        <p role="alert" className="flex-1 text-[13px] text-danger">{error}</p>
      ) : (
        <>
          <span aria-hidden className={`h-2.5 w-2.5 flex-none rounded-full bg-danger ${state === "recording" ? "animate-pulse" : "opacity-40"}`} />
          <span className="tnum w-10 flex-none text-[13px] font-semibold text-text" aria-live="off">{fmtDuration(sec)}</span>
          <span aria-hidden className="flex h-7 min-w-0 flex-1 items-center gap-[2px]">
            {levels.map((l, i) => <span key={i} className="w-[3px] flex-none rounded-full bg-brand" style={{ height: `${Math.round(l * 100)}%`, opacity: 0.35 + l * 0.65 }} />)}
          </span>
          <span className="flex-none text-[12px] text-muted">{state === "sending" ? t("message.voice.sending") : left <= 20 ? t("message.voice.left", { count: left }) : t("message.voice.max")}</span>
        </>
      )}
      <button type="button" onClick={() => stop("cancel")} disabled={state === "sending"} className="inline-flex h-8 items-center rounded-[10px] px-2.5 text-[13px] font-semibold text-text2 hover:bg-hover hover:text-text">{t("common.cancel")}</button>
      {state !== "error" && (
        <button type="button" onClick={() => stop("send")} disabled={state !== "recording"} aria-label={t("message.voice.send")} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-brand pr-3 pl-2.5 text-[13px] font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-50">
          <Icon name="send" size={15} strokeWidth={2} /> {t("common.send")}
        </button>
      )}
    </div>
  );
}

/** Voice message in a chat: play/pause, progress and length ("0:42"). */
export function VoicePlayer({ id, duration, mine }: { id: string; duration: number | null; mine?: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const t = useT();
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [len, setLen] = useState(duration ?? 0);
  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => {});
    else a.pause();
  };
  const pct = len ? Math.min(100, (at / len) * 100) : 0;
  return (
    <div className={`flex w-[280px] max-w-full items-center gap-2.5 rounded-xl border py-2 pr-3 pl-2 ${mine ? "border-transparent bg-brand text-on-brand" : "border-border bg-surface text-text dark:bg-raised"}`}>
      <button type="button" onClick={toggle} aria-label={playing ? t("message.voice.pause") : t("message.voice.play")} className={`inline-flex h-9 w-9 flex-none items-center justify-center rounded-full ${mine ? "bg-on-brand/20 hover:bg-on-brand/30" : "bg-tint text-brand-text hover:bg-hover"}`}>
        <Icon name={playing ? "pause" : "play"} size={16} strokeWidth={2} />
      </button>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[12px] font-semibold">{t("message.voice.title")}</span>
        <span
          role="slider"
          tabIndex={0}
          aria-label={t("message.voice.position")}
          aria-valuemin={0}
          aria-valuemax={Math.round(len)}
          aria-valuenow={Math.round(at)}
          onClick={(e) => {
            const a = audio.current;
            if (!a || !len) return;
            const r = e.currentTarget.getBoundingClientRect();
            a.currentTime = ((e.clientX - r.left) / r.width) * len;
          }}
          onKeyDown={(e) => {
            const a = audio.current;
            if (!a) return;
            if (e.key === "ArrowRight") a.currentTime = Math.min(len, a.currentTime + 5);
            if (e.key === "ArrowLeft") a.currentTime = Math.max(0, a.currentTime - 5);
          }}
          className={`relative h-1.5 cursor-pointer overflow-hidden rounded-full ${mine ? "bg-on-brand/25" : "bg-well"}`}
        >
          <span className={`absolute inset-y-0 left-0 rounded-full ${mine ? "bg-on-brand" : "bg-brand"}`} style={{ width: `${pct}%` }} />
        </span>
      </span>
      <span className={`tnum flex-none text-[12px] ${mine ? "opacity-85" : "text-muted"}`}>{fmtDuration(playing || at ? at : len)}</span>
      <audio
        ref={audio}
        src={`/api/chat/files/${id}`}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setAt(0); }}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setLen(d); }}
      />
    </div>
  );
}
