"use client";
import { useEffect, useState, useRef } from "react";
import { api, error } from "./lib";

type Capture = {
  ctx: AudioContext;
  stream: MediaStream;
  frames: Float32Array[];
  tap: AudioWorkletNode;
  timer: number;
};
function dispose(c?: Capture) {
  if (!c) return;
  c.tap.port.onmessage = null;
  c.tap.disconnect();
  clearInterval(c.timer);
  c.stream.getTracks().forEach((t) => t.stop());
  void c.ctx.close();
}
async function pcm(c: Capture) {
  const length = c.frames.reduce((n, f) => n + f.length, 0);
  if (length < c.ctx.sampleRate * 0.25)
    throw new Error("说话时间太短，请重新录音。");
  const render = new OfflineAudioContext(
    1,
    Math.round((length * 16000) / c.ctx.sampleRate),
    16000,
  );
  const samples = render.createBuffer(1, length, c.ctx.sampleRate);
  let pos = 0;
  for (const frame of c.frames) {
    samples.getChannelData(0).set(frame, pos);
    pos += frame.length;
  }
  const source = render.createBufferSource();
  source.buffer = samples;
  source.connect(render.destination);
  source.start();
  const buffer = await render.startRendering();
  const data = buffer.getChannelData(0);
  return {
    buffer,
    bytes: new Blob(
      [Int16Array.from(data, (x) => Math.min(1, Math.max(-1, x)) * 32767)],
      { type: "application/octet-stream" },
    ),
  };
}
// Keep complete clauses together, including decimal points in technical questions.
function voiceParts(text: string) {
  const result: string[] = [];
  let phrase = "";
  for (const piece of text.split(/(?<=[。；！？?!，,])|(?<=\.)\s+/u)) {
    phrase += piece;
    if (phrase.trim().length >= 18 || /[。！？?!]$/.test(phrase.trim())) {
      result.push(phrase);
      phrase = "";
    }
  }
  if (phrase.trim()) result.push(phrase);
  return result;
}
export function useVoice(
  id: string | undefined,
  role: string,
  text: string,
  demo: boolean,
  append: (text: string) => void,
  english = false,
) {
  const [mode, set] = useState<
    | "idle"
    | "replaying"
    | "loading"
    | "speaking"
    | "opening"
    | "recording"
    | "processing"
  >("idle");
  const [msg, warn] = useState(""),
    [progress, advance] = useState(0),
    [seconds, time] = useState(0),
    [level, meter] = useState(0);
  const [auto, enable] = useState(true);
  const [clip, saveClip] = useState<AudioBuffer>();
  const replayContext = useRef<AudioContext | null>(null);
  const sequence = useRef(0),
    pending = useRef<AbortController | null>(null),
    mic = useRef<Capture | undefined>(undefined),
    player = useRef<HTMLAudioElement | null>(null);
  const recording = mode === "recording",
    locked = recording || mode === "opening" || mode === "processing",
    playing = mode === "loading" || mode === "speaking";
  function reset() {
    sequence.current++;
    pending.current?.abort();
    pending.current = null;
    if (replayContext.current) {
      void replayContext.current.close();
      replayContext.current = null;
    }
    const el = player.current;
    if (el) {
      el.onended = null;
      el.ontimeupdate = null;
      el.onerror = null;
      el.pause();
      URL.revokeObjectURL(el.src);
      player.current = null;
    }
    dispose(mic.current);
    mic.current = undefined;
  }
  function stop() {
    reset();
    set("idle");
    warn("");
  }
  async function replay() {
    if (!clip || locked) return;
    stop();
    const job = sequence.current;
    set("replaying");
    try {
      const ctx = new AudioContext();
      replayContext.current = ctx;
      await ctx.resume();
      if (job !== sequence.current) return;
      const source = ctx.createBufferSource();
      source.buffer = clip;
      source.connect(ctx.destination);
      source.onended = () => {
        if (job === sequence.current) stop();
      };
      source.start();
    } catch {
      if (job === sequence.current) {
        stop();
        warn("回听失败，请检查声音输出设备。");
      }
    }
  }
  async function play() {
    if (!text || mic.current) return;
    stop();
    const job = sequence.current;
    advance(0);
    const handle = new AbortController();
    pending.current = handle;
    const parts = voiceParts(text);
    set("loading");
    async function fetchPart(part: string) {
      try {
        const response = await fetch("/api/voice/speak", {
          method: "POST",
          signal: handle.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role, text: part, english }),
        });
        if (!response.ok) return null;
        return await response.blob();
      } catch {
        return null;
      }
    }
    function fail(blocked = false) {
      if (job !== sequence.current) return;
      stop();
      enable(false);
      warn(
        blocked
          ? "浏览器拦截了声音，请开启自动播放语音。"
          : "播放失败，请重新开启自动播放语音。",
      );
    }
    async function next(
      index: number,
      request: Promise<Blob | null>,
      offset: number,
    ) {
      const wav = await request;
      if (job !== sequence.current) return;
      if (!wav) {
        fail();
        return;
      }
      const el = new Audio(URL.createObjectURL(wav));
      player.current = el;
      const length = parts[index].length;
      el.ontimeupdate = () => {
        if (job === sequence.current && el.duration)
          advance(
            (offset + (length * el.currentTime) / el.duration) / text.length,
          );
      };
      el.onerror = () => fail();
      let upcoming: Promise<Blob | null> | undefined;
      el.onended = () => {
        if (job !== sequence.current) return;
        if (!upcoming) {
          stop();
          return;
        }
        URL.revokeObjectURL(el.src);
        player.current = null;
        set("loading");
        void next(index + 1, upcoming, offset + length);
      };
      try {
        await el.play();
        if (job !== sequence.current) return;
        set("speaking");
        if (index + 1 < parts.length) upcoming = fetchPart(parts[index + 1]);
      } catch (e) {
        fail(e instanceof DOMException && e.name === "NotAllowedError");
      }
    }
    if (parts.length) await next(0, fetchPart(parts[0]), 0);
    else stop();
  }
  function toggle(playCurrent = true) {
    const v = !auto;
    enable(v);
    sessionStorage.setItem(demo ? "demoSpeech" : "speech", v ? "on" : "off");
    if (!v) stop();
    else if (!locked && playCurrent) void play();
  }
  useEffect(() => {
    saveClip(undefined);
    const pref = sessionStorage.getItem(demo ? "demoSpeech" : "speech");
    const on = pref !== "off";
    enable(on);
    set("idle");
    warn("");
    if (id && on && text) void play();
    const leave = () => {
      saveClip(undefined);
      stop();
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      reset();
    };
  }, [id, demo]);
  async function finish() {
    const c = mic.current;
    if (!c) return;
    const job = sequence.current;
    mic.current = undefined;
    dispose(c);
    set("processing");
    try {
      const form = new FormData();
      const { buffer, bytes } = await pcm(c);
      if (job !== sequence.current) return;
      saveClip(buffer);
      form.append("file", bytes, "answer.pcm");
      const out = await api<{ text: string }>("voice/transcribe", form);
      if (job === sequence.current) append(out.text);
    } catch (e) {
      if (job === sequence.current) warn(error(e));
    } finally {
      if (job === sequence.current) set("idle");
    }
  }
  async function start() {
    if (locked) return;
    stop();
    const job = sequence.current;
    time(0);
    meter(0);
    set("opening");
    let stream: MediaStream | undefined, ctx: AudioContext | undefined;
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error("当前浏览器不支持录音，请用 Edge 打开本站。");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (job !== sequence.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      ctx = new AudioContext();
      await ctx.resume();
      await ctx.audioWorklet.addModule("/recorder.js");
      if (job !== sequence.current) {
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close();
        return;
      }
      const tap = new AudioWorkletNode(ctx, "interview-recorder");
      const c: Capture = { ctx, stream, tap, frames: [], timer: 0 };
      const started = performance.now();
      tap.port.onmessage = (e) => {
        c.frames.push(e.data);
        meter(
          Math.min(
            1,
            Math.sqrt(
              e.data.reduce((v: number, x: number) => v + x * x, 0) /
                e.data.length,
            ) * 9,
          ),
        );
      };
      ctx.createMediaStreamSource(stream).connect(tap);
      tap.connect(ctx.destination);
      mic.current = c;
      c.timer = window.setInterval(() => {
        const elapsed = (performance.now() - started) / 1000;
        time(Math.floor(elapsed));
        if (elapsed >= 120) void finish();
      }, 200);
      stream.getAudioTracks()[0].onended = () => {
        if (mic.current === c) void finish();
      };
      set("recording");
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx) void ctx.close();
      if (job !== sequence.current) return;
      set("idle");
      warn(
        e instanceof DOMException
          ? e.name === "NotAllowedError"
            ? "麦克风权限未开启，请在浏览器站点设置中允许录音。"
            : "麦克风不可用，请检查输入设备或改用文字。"
          : error(e),
      );
    }
  }
  return {
    mode,
    replay,
    clipDuration: clip?.duration,
    progress,
    msg,
    auto,
    playing,
    locked,
    recording,
    level,
    seconds,
    start,
    finish,
    play,
    toggle,
    stop,
  };
}
