"use client";
import { useState, useEffect, useRef } from "react";
import { Mic, Video, Volume2, X, Square } from "lucide-react";
import { Modal } from "./ui";
import { useVoice } from "./voice";

export function Mirror({ close }: { close: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState("等待摄像头权限…");
  useEffect(() => {
    let disposed = false,
      stream: MediaStream | undefined;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 360 } },
          audio: false,
        });
        if (disposed || !ref.current) {
          stop();
          return;
        }
        ref.current.srcObject = stream;
        stream.getVideoTracks()[0].onended = () => setStatus("摄像头已断开");
        await ref.current.play();
        if (!disposed) setStatus("");
      } catch {
        stop();
        if (!disposed) setStatus("摄像头不可用，请检查权限或设备。");
      }
    }
    void open();
    const leave = () => {
      disposed = true;
      stop();
    };
    window.addEventListener("pagehide", leave);
    return () => {
      leave();
      window.removeEventListener("pagehide", leave);
    };
  }, []);
  return (
    <div className="mirror">
      <video ref={ref} muted playsInline autoPlay aria-label="本机镜像" />
      {status && <span role="status">{status}</span>}
      <small>仅自己可见</small>
      <button onClick={close} aria-label="关闭摄像头">
        <X />
      </button>
    </div>
  );
}

function MicTest() {
  const meter = useRef<HTMLMeterElement>(null);
  const [note, say] = useState("等待麦克风权限…");
  useEffect(() => {
    let active = true,
      stream: MediaStream | undefined,
      ctx: AudioContext | undefined,
      frame = 0;
    const stop = () => {
      active = false;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== "closed") void ctx.close();
    };
    async function listen() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active) {
          stop();
          return;
        }
        ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        say("请说一句话，观察音量条是否变化。");
        function measure() {
          if (!active || !meter.current) return;
          analyser.getByteTimeDomainData(data);
          meter.current.value = Math.min(
            1,
            Math.max(...data.map((n) => Math.abs(n - 128))) / 45,
          );
          frame = requestAnimationFrame(measure);
        }
        stream.getAudioTracks()[0].onended = () => {
          if (active) say("麦克风已断开。");
          stop();
        };
        measure();
      } catch {
        if (active) say("无法使用麦克风，请检查设备或权限。");
        stop();
      }
    }
    void listen();
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, []);
  return (
    <div className="micTest">
      <meter ref={meter} min={0} max={1} aria-label="麦克风音量" />
      <p role="status">{note}</p>
    </div>
  );
}

export function DeviceCheck({ close }: { close: () => void }) {
  const [mic, setMic] = useState(false),
    [video, setVideo] = useState(false);
  const voice = useVoice(
    undefined,
    "陈教授",
    "同学你好，请进行一个简短的自我介绍。",
    true,
    () => {},
  );
  return (
    <Modal title="面试前检查设备" close={close}>
      <p>
        检查不计入面试时间。麦克风只显示音量，摄像头只在本机预览。关闭窗口会停止检查。
      </p>
      <button
        className="secondary"
        onClick={() => {
          setMic(false);
          if (voice.playing) voice.stop();
          else void voice.play();
        }}
      >
        {voice.playing ? <Square /> : <Volume2 />}
        {voice.playing ? "停止试听" : "试听考官声音"}
      </button>
      {voice.msg && <p role="alert">{voice.msg}</p>}
      <button
        className="secondary"
        onClick={() => {
          voice.stop();
          setMic(!mic);
        }}
      >
        <Mic />
        {mic ? "停止检查麦克风" : "检查麦克风"}
      </button>
      {mic && <MicTest />}
      <button className="secondary" onClick={() => setVideo(!video)}>
        <Video />
        {video ? "关闭镜像" : "预览摄像头"}
      </button>
      {video && <Mirror close={() => setVideo(false)} />}
      <button className="primary" onClick={close}>
        完成检查
      </button>
    </Modal>
  );
}
