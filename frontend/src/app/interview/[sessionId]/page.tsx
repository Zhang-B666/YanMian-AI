"use client";
import { useVoice } from "@/voice";
import {
  Video,
  VideoOff,
  Scan,
  Shrink,
  Mic,
  Square,
  Volume2,
  VolumeX,
  Play,
  X,
  Captions,
  CaptionsOff,
  PhoneOff,
  MessagesSquare,
  NotebookTabs,
  ArrowUp,
  AudioLines,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { useExample } from "@/demoContext";
import { use, useState, useRef, useEffect, useCallback } from "react";
import { Clock3, Files, ArrowRight } from "lucide-react";
import { Brand, Source, Text, Modal, Back, Loading, Notice } from "@/ui";
import { api, stream, error, clock, Session, Meta, phases } from "@/lib";

import { Mirror } from "@/Devices";
import { Portrait, examiner } from "@/Panel";
function Question({
  role,
  phase,
  text,
}: {
  role: string;
  phase: number;
  text: string;
}) {
  const who = examiner(role);
  return (
    <div className="message seat">
      <div className="row">
        <Portrait role={role} />
        <strong>{who.name}</strong>
        <small>{who.field}</small>
        {phase === 3 && <span className="tag">English</span>}
      </div>
      <div className="bubble">{text || "…"}</div>
    </div>
  );
}
export default function Room({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId: id } = use(params);
  const demo = useExample();
  const [s, set] = useState<Session>(),
    [now, tick] = useState(0),
    [coach, toggle] = useState(false),
    [transcript, showLog] = useState(false),
    [captions, setCaptions] = useState(true),
    [large, expand] = useState(false),
    [show, open] = useState(false);
  const [busy, lock] = useState(false),
    [msg, warn] = useState(""),
    [draft, write] = useState(""),
    [confirm, ask] = useState(false);
  const [meta, inform] = useState<Meta>(),
    [question, display] = useState("");
  const chat = useRef<HTMLDivElement>(null),
    field = useRef<HTMLTextAreaElement>(null),
    delta = useRef(0),
    sending = useRef(false);
  const accept = useCallback(
    (v: Session) => {
      if (v.status === "PRE_CHECK") {
        location.replace("/materials?resume=" + id);
        return;
      }
      delta.current = v.now - Date.now() / 1000;
      tick(v.now);
      set(v);
      if (!demo) {
        try {
          const key = "answer:" + id;
          const saved = JSON.parse(sessionStorage.getItem(key) || "null");
          if (
            saved &&
            v.status === "IN_PROGRESS" &&
            saved.turn === v.turns.at(-1)?.id
          )
            write(saved.text);
          else sessionStorage.removeItem(key);
        } catch {
          /* Storage may be disabled. */
        }
      }
    },
    [id, demo],
  );
  useEffect(() => {
    if (demo) {
      const { session, index, states } = demo;
      if (index < 0) {
        accept(session);
        return;
      }
      const current = session.turns[index];
      write(current.answer ?? "");
      accept({
        ...session,
        status: "IN_PROGRESS",
        state: states[index],
        now: current.created + 30,
        turns: [
          ...session.turns.slice(0, index),
          { ...current, answer: null, critique: undefined },
        ],
      });
      return;
    }
    api<Session>("session/" + id)
      .then(accept)
      .catch((e) => warn(error(e)));
    const timer = setInterval(
      () => tick(Date.now() / 1000 + delta.current),
      500,
    );
    return () => clearInterval(timer);
  }, [accept, id, demo]);
  const state = meta?.state || s?.state,
    last = s?.turns.at(-1),
    ended = s?.status === "FINISHED";
  const elapsed = Math.floor(
      (ended ? s?.ended || now : now) - (s?.started || now),
    ),
    duration = s?.target.minutes === "25" ? 1500 : 900;
  const [mirror, toggleMirror] = useState(false),
    [full, setFull] = useState(false);
  useEffect(() => {
    const change = () => setFull(!!document.fullscreenElement);
    change();
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      warn("当前浏览器不支持全屏，可按 F11 进入全屏。");
    }
  }
  const [trying, tryMic] = useState(false);
  const voice = useVoice(
    ended ? "closing" : last?.id,
    ended ? s?.state.role || "" : last?.role || "",
    ended ? s?.closing || "" : last?.question || "",
    !!demo,
    (t) => {
      if (demo && !trying) {
        write(t);
        tryMic(true);
      } else write((old) => (old ? old + " " : "") + t);
    },
    !ended && last?.phase === 3,
  );
  useEffect(() => {
    if (demo || !last || ended) return;
    try {
      const key = "answer:" + id;
      if (draft)
        sessionStorage.setItem(
          key,
          JSON.stringify({ turn: last.id, text: draft }),
        );
      else sessionStorage.removeItem(key);
    } catch {
      /* Continue in memory in private browsing. */
    }
  }, [demo, last, ended, id, draft]);
  useEffect(() => {
    if (voice.msg) setCaptions(true);
  }, [voice.msg]);
  const finish = useCallback(async () => {
    if (demo) return demo.go("closing");
    if (sending.current) return;
    sending.current = true;
    lock(true);
    ask(false);
    warn("");
    try {
      accept(await api<Session>("finish", { session_id: id }));
    } catch (e) {
      warn(error(e));
    } finally {
      lock(false);
      sending.current = false;
    }
  }, [id, accept, demo]);
  useEffect(() => {
    if (s && !ended && elapsed >= duration + 50 && !busy && !msg) void finish();
  }, [elapsed, s, busy, ended, finish, msg]);
  useEffect(() => {
    if (ended && !demo && !voice.playing) {
      const t = setTimeout(
        () => location.replace("/report/" + id),
        s?.state.action === "CLOSE" ? 9000 : 2200,
      );
      return () => clearTimeout(t);
    }
  }, [ended, id, s, demo, voice.playing]);
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [s, question, busy, transcript, meta]);
  useEffect(() => {
    if (show && state?.anchor) {
      const frame = requestAnimationFrame(() =>
        document.getElementById(state.anchor!)?.scrollIntoView({
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
          block: "center",
        }),
      );
      return () => cancelAnimationFrame(frame);
    }
  }, [state, show]);
  async function send() {
    if (voice.locked || trying || draft.length > 3000 || busy || ended) return;
    voice.stop();
    if (demo)
      return demo.go(demo.session.turns[demo.index + 1]?.id ?? "closing");
    if (sending.current || !draft.trim() || !last || ended) return;
    lock(true);
    sending.current = true;
    warn("");
    try {
      const v = await stream(
        { session_id: id, turn_id: last.id, user_answer: draft },
        inform,
        display,
      );
      accept(v);
      expand(false);
      write("");
    } catch (e) {
      warn(error(e));
    } finally {
      lock(false);
      sending.current = false;
      inform(undefined);
      display("");
      requestAnimationFrame(() => field.current?.focus());
    }
  }
  if (!s || !state)
    return (
      <main className="wrap content">
        {msg ? (
          <>
            <Notice msg={msg} />
            <Back />
          </>
        ) : (
          <Loading label="正在进入面试间" />
        )}
      </main>
    );
  const crit =
    meta?.critique || s.turns.filter((t) => t.critique).at(-1)?.critique;
  const materials = () => (
    <>
      {s.chunks.map((x) => (
        <div
          id={x.id}
          key={x.id}
          className={"segment " + (x.id === state.anchor ? "anchor" : "")}
        >
          <div>
            <Source x={x} />
          </div>
          <Text text={x.content} />
        </div>
      ))}
    </>
  );
  const coaching = (
    <>
      {crit ? (
        <>
          <span className={"tag " + crit.quality}>
            {
              {
                solid: "回答扎实",
                vague: "回答模糊",
                bluffing: "存在矛盾",
                honest_limit: "坦诚说明边界",
              }[crit.quality]
            }
          </span>
          <h3>{crit.critique_note}</h3>
          {crit.evidence_gap !== "无" && (
            <>
              <h4>待补充的证据</h4>
              <p>{crit.evidence_gap}</p>
            </>
          )}
        </>
      ) : (
        <p>提交回答后，这里会显示上一轮的反馈。</p>
      )}
      <hr />
      <div className="row spread">
        坦诚说明边界<strong className="green">{state.honest} 次</strong>
      </div>
      <div className="row spread">
        疑似矛盾<strong className="red">{state.bluff} 次</strong>
      </div>
    </>
  );
  const current = ended ? s.closing : busy ? question : last?.question;
  const round =
    s.turns.length + (meta && !["END", "CLOSE"].includes(state.action) ? 1 : 0);
  const live = voice.mode === "speaking";
  const status = live
    ? "正在发言"
    : voice.mode === "loading"
      ? "准备播报"
      : ended
        ? "面试结束"
        : busy
          ? meta
            ? "正在提问"
            : "正在评议"
          : voice.recording
            ? "正在听你回答"
            : voice.mode === "processing"
              ? "本机转写中"
              : voice.mode === "replaying"
                ? "正在回听"
                : "等待作答";
  return (
    <main className="studio">
      <header className="studioTop">
        <Brand />
        <span className="roomInfo">
          {s.target.school} · {s.target.major} · {s.target.kind}
        </span>
        <div
          className={
            "row countdown " +
            (elapsed >= duration - 120 && !ended ? "urgent" : "")
          }
          aria-label="剩余时间"
        >
          <Clock3 />
          {clock(duration - elapsed)}
          <small>/ {clock(duration)}</small>
        </div>
        <button
          className="hangup"
          disabled={busy || ended || voice.locked}
          onClick={() => (demo ? demo.go("closing") : ask(true))}
        >
          <PhoneOff />
          结束面试
        </button>
        <div className="timeTrack">
          <i
            style={{
              width:
                Math.max(0, Math.min(100, (elapsed / duration) * 100)) + "%",
            }}
          />
        </div>
      </header>
      <div className="studioBody">
        <div className="studioBar">
          <div className="row">
            <strong>第 {round} 轮</strong>
            <span>
              {ended
                ? "结束语"
                : state.action === "HOOK"
                  ? "材料追问"
                  : phases[state.phase - 1]}
            </span>
          </div>
          <div className="roomTools">
            {!ended && (
              <button
                onClick={() => toggleMirror(!mirror)}
                aria-pressed={mirror}
                title="仅在本机显示，不上传或录制"
              >
                {mirror ? <VideoOff /> : <Video />}
                {mirror ? "关闭镜像" : "本机镜像"}
              </button>
            )}
            <button onClick={fullscreen} aria-pressed={full}>
              {full ? <Shrink /> : <Scan />}
              {full ? "退出全屏" : "全屏"}
            </button>
            <button onClick={() => open(true)}>
              <Files />
              材料
            </button>
            <button onClick={() => showLog(true)}>
              <MessagesSquare />
              对话
            </button>
            <button onClick={() => toggle(true)}>
              <NotebookTabs />
              教练反馈
            </button>
          </div>
        </div>
        <section className="stage" aria-label="模拟面试">
          <div className="camera">
            <div className="lightThrough" aria-hidden="true" />
            <div className="dust" aria-hidden="true">
              {Array.from({ length: 14 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    left: 4 + ((i * 7) % 29) + "%",
                    top: 8 + ((i * 29) % 74) + "%",
                    animationDelay: -i * 1.7 + "s",
                    animationDuration: 8 + (i % 6) + "s",
                  }}
                />
              ))}
            </div>
            <div className="cameraBadge">
              <i /> 陈教授 · AI 模拟考官
            </div>
            <div className="nameplate">
              <div
                className={
                  "voiceState" + (live || voice.recording ? " sounding" : "")
                }
                role="status"
              >
                <span aria-hidden>
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                {status}
              </div>
            </div>
            {voice.playing && (
              <button className="interrupt" onClick={voice.stop}>
                <span>点击打断</span>
                <i style={{ width: voice.progress * 100 + "%" }} />
              </button>
            )}
          </div>
          {mirror && !ended && <Mirror close={() => toggleMirror(false)} />}
          <div className="questionPane">
            <div
              className="spoken"
              key={last?.id + String(busy)}
              tabIndex={0}
              aria-label="当前问题"
              aria-live="polite"
              aria-busy={busy}
            >
              {busy && !current ? (
                <Loading
                  label={meta ? "正在准备下一句…" : "正在分析你的回答…"}
                />
              ) : captions || ended ? (
                current
              ) : (
                <div className="noCaption">
                  <AudioLines />
                  字幕已隐藏，点击下方按钮可恢复
                </div>
              )}
            </div>
            <div className="soundBar">
              <button
                role="switch"
                aria-checked={voice.auto}
                disabled={voice.locked}
                onClick={() => voice.toggle(!busy)}
              >
                {voice.auto ? <Volume2 /> : <VolumeX />}自动播放语音
                <span className="autoTrack" aria-hidden="true" />
              </button>
              {!ended && (
                <button onClick={() => setCaptions(!captions)}>
                  {captions ? <Captions /> : <CaptionsOff />}
                  {captions ? "隐藏字幕" : "显示字幕"}
                </button>
              )}
            </div>
          </div>
        </section>
        {elapsed >= duration - 120 && !ended && (
          <div className="warning" role="status">
            {elapsed >= duration
              ? "时间已到，请在 " +
                Math.max(0, duration + 50 - elapsed) +
                " 秒内提交最后的回答。"
              : "剩余不到 2 分钟，请抓住重点作答。"}
          </div>
        )}
        <Notice msg={msg} />
        {draft.length > 3000 && !ended && (
          <div role="status" className="voiceWarn">
            回答超过 3000 字，请删减 {draft.length - 3000} 字后再提交。
          </div>
        )}
        {voice.msg && (
          <div role="status" className="voiceWarn">
            {voice.msg}
            <button aria-label="关闭语音提示" onClick={voice.stop}>
              <X />
            </button>
          </div>
        )}
        {ended ? (
          <a href={demo ? "#report" : "/report/" + id} className="primary big">
            查看面试复盘
            <ArrowRight />
          </a>
        ) : (
          <div
            className={
              "composer" +
              (voice.recording ? " listening" : "") +
              (large ? " tall" : "")
            }
          >
            {voice.locked ? (
              <div className="listeningText" role="status">
                {voice.recording ? (
                  <>
                    <span className="meter">
                      <i style={{ width: 5 + 95 * voice.level + "%" }} />
                    </span>
                    录音中 {clock(voice.seconds)} / 02:00
                  </>
                ) : voice.mode === "processing" ? (
                  "正在本机转写…"
                ) : (
                  "等待麦克风权限…"
                )}
                <button className="link" onClick={voice.stop}>
                  取消
                </button>
              </div>
            ) : (
              <>
                <button
                  className="enlarge"
                  onClick={() => expand(!large)}
                  aria-label={large ? "收起输入框" : "展开输入框"}
                >
                  {large ? <Minimize2 /> : <Maximize2 />}
                </button>
                <textarea
                  disabled={busy}
                  ref={field}
                  rows={3}
                  value={busy ? "" : draft}
                  maxLength={3000}
                  aria-label="我的回答"
                  placeholder={
                    busy
                      ? "等待考官回复…"
                      : state.phase === 3
                        ? "Answer in English…"
                        : "输入回答，或点击麦克风开始说话…"
                  }
                  onChange={(e) => {
                    write(e.target.value);
                    if (demo) tryMic(true);
                  }}
                  onKeyDown={(e) => {
                    if (
                      (e.metaKey || e.ctrlKey) &&
                      e.key === "Enter" &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
              </>
            )}
            <div className="composerBar">
              <button
                className="mic"
                title="录音在本机转写，完成后可校对"
                onClick={voice.recording ? voice.finish : voice.start}
                disabled={busy || (voice.locked && !voice.recording)}
              >
                {voice.recording ? <Square /> : <Mic />}
                {voice.recording
                  ? "结束录音"
                  : voice.mode === "processing"
                    ? "转写中"
                    : demo
                      ? "试用语音"
                      : "语音作答"}
              </button>
              {!!voice.clipDuration && !voice.locked && !busy && (
                <button
                  className="mic"
                  title="仅保留本题最近一次录音，切题后清除"
                  onClick={
                    voice.mode === "replaying" ? voice.stop : voice.replay
                  }
                >
                  {voice.mode === "replaying" ? (
                    <>
                      <Square />
                      停止回听
                    </>
                  ) : (
                    <>
                      <Play />
                      回听 {clock(Math.ceil(voice.clipDuration))}
                    </>
                  )}
                </button>
              )}
              <small>
                {voice.locked
                  ? "本机转写"
                  : demo
                    ? trying
                      ? "试答不提交"
                      : "预设回答 · 计时暂停"
                    : "本轮 " + clock(now - (last?.created || now))}
              </small>
              <span className="composerSpace" />
              {!voice.locked && !busy && (
                <small className="counter">{draft.length} / 3000</small>
              )}
              {trying ? (
                <button
                  className="restore"
                  disabled={voice.locked}
                  onClick={() => {
                    write(demo?.session.turns[demo.index].answer || "");
                    tryMic(false);
                  }}
                >
                  恢复示例
                </button>
              ) : (
                <button
                  className="submitAnswer"
                  aria-label={demo ? "发送示例回答" : "提交回答"}
                  title={demo ? "发送示例回答" : "提交回答 (Ctrl + Enter)"}
                  disabled={
                    busy || !draft.trim() || draft.length > 3000 || voice.locked
                  }
                  onClick={send}
                >
                  {busy ? <Loading label="" /> : <ArrowUp />}
                </button>
              )}
            </div>
          </div>
        )}
        {!ended && (
          <small className="studioHint">
            {demo
              ? "演示只发送预设回答。可试用打字或语音，恢复示例后继续。"
              : "录音在本机转写，校对后点击 ↑ 或按 Ctrl + Enter 提交。"}
          </small>
        )}
      </div>
      {show && (
        <Modal drawer title="面试材料" close={() => open(false)}>
          <div>{materials()}</div>
        </Modal>
      )}
      {coach && (
        <Modal drawer title="教练反馈" close={() => toggle(false)}>
          {coaching}
        </Modal>
      )}
      {transcript && (
        <Modal drawer title="面试对话" close={() => showLog(false)}>
          <div className="conversation" ref={chat} role="log">
            {s.turns.map((t) => (
              <div key={t.id}>
                <Question {...t} text={t.question} />
                {t.answer && (
                  <div className="message mine">
                    <div className="bubble">{t.answer}</div>
                  </div>
                )}
              </div>
            ))}
            {busy && <Loading label="提交中" />}
            {ended && <Question {...state} text={s.closing} />}
          </div>
        </Modal>
      )}
      {confirm && (
        <Modal title="提前结束面试？" close={() => ask(false)}>
          <p>
            未提交的内容不会计入复盘。
            {s.turns.some((t) => t.answer)
              ? "报告将根据已提交的回答生成。"
              : "目前还没有提交回答，结束后将没有评分。"}
          </p>
          <div className="row spread">
            <button className="secondary" onClick={() => ask(false)}>
              继续面试
            </button>
            <button className="primary danger" onClick={finish}>
              确认结束
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
