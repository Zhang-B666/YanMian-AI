"use client";
import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import {
  Target,
  RotateCcw,
  ArrowRight,
  ChevronDown,
  MessagesSquare,
  History,
  Trash2,
  Mic,
  Square,
  BookOpen,
  PenLine,
  Speech,
  Languages,
  Shuffle,
} from "lucide-react";
import Link from "next/link";
import { Header, Notice, Loading, Modal } from "@/ui";
import { api, error, clock } from "@/lib";
import { useVoice } from "@/voice";
import { Practice } from "@/Practice";
import "./practice.css";

const directions = [
  {
    name: "自我介绍",
    icon: Speech,
    questions: [
      "同学你好，请进行一个简短的自我介绍。",
      "如果只能用一段学习经历介绍你自己，你会选哪一段？为什么？",
    ],
  },
  {
    name: "专业基础",
    icon: BookOpen,
    questions: [
      "请选一门你最熟悉的课程，用一个生活中的例子讲清它的核心概念。",
      "你最近学习的一个专业方法，在什么条件下会失效？请举一个例子。",
    ],
  },
  {
    name: "英语表达",
    icon: Languages,
    questions: [
      "What is one course that changed how you think? Please give an example.",
      "Tell me about a problem you learned to solve on your own. What would you do differently now?",
    ],
  },
  {
    name: "报考动机",
    icon: Target,
    questions: [
      "为什么选择这个方向？请结合一次具体的学习经历谈谈。",
      "如果入学后只能先解决一个问题，你会选择什么？打算如何开始？",
    ],
  },
  { name: "自选题目", icon: PenLine, questions: [""] },
];
type Attempt = {
  id: string;
  category: string;
  question: string;
  answer: string;
  created: number;
  passed: boolean;
  feedback: string;
};
type Records = { items: Attempt[]; more: boolean };
function PracticeRoom() {
  const search = useSearchParams();
  const initial = directions.findIndex((d) => d.name === search.get("topic"));
  const [index, change] = useState(initial < 0 ? 0 : initial),
    [variant, pick] = useState(0),
    [custom, edit] = useState(""),
    [draft, write] = useState(""),
    [busy, lock] = useState(false),
    [msg, warn] = useState(""),
    [feedback, report] = useState<Attempt>(),
    [records, update] = useState<Records>(),
    [loading, wait] = useState(false),
    [failed, fail] = useState(""),
    [removal, ask] = useState<Attempt>();
  const input = useRef<HTMLTextAreaElement>(null);
  const current = directions[index];
  const manual = current.name === "自选题目";
  const question = manual ? custom : current.questions[variant];
  const voice = useVoice(undefined, "陈教授", "", true, (t) =>
    write((old) => old + (old ? " " : "") + t),
  );
  const disabled = busy || voice.locked;
  async function read(offset = 0) {
    wait(true);
    fail("");
    try {
      const r = await api<Records>("practice/drills?offset=" + offset);
      update((old) =>
        offset && old ? { items: [...old.items, ...r.items], more: r.more } : r,
      );
    } catch (e) {
      fail(error(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void read();
  }, []);
  function reset(n: number, v = 0, text = "") {
    if (disabled) return;
    voice.stop();
    change(n);
    pick(v);
    edit(text);
    write("");
    report(undefined);
    warn("");
  }
  function repeat(x: Attempt) {
    const i = directions.findIndex((d) => d.name === x.category);
    const v = directions[i]?.questions.indexOf(x.question) ?? -1;
    if (v >= 0) reset(i, v);
    else reset(directions.length - 1, 0, x.question);
    input.current?.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function submit() {
    if (disabled || !draft.trim() || !question.trim()) return;
    warn("");
    lock(true);
    try {
      const r = await api<Attempt>("practice/drills", {
        category: current.name,
        question,
        answer: draft,
      });
      report(r);
      update((old) => ({
        items: [r, ...(old?.items ?? [])],
        more: old?.more ?? false,
      }));
    } catch (e) {
      warn(error(e));
    } finally {
      lock(false);
    }
  }
  async function remove() {
    if (!removal) return;
    try {
      await api("practice/drills/" + removal.id, undefined, "DELETE");
      update(
        (old) =>
          old && {
            ...old,
            items: old.items.filter((x) => x.id !== removal.id),
          },
      );
      if (feedback?.id === removal.id) {
        report(undefined);
        write("");
      }
    } catch (e) {
      fail(error(e));
    } finally {
      ask(undefined);
    }
  }
  return (
    <main className="wrap content training">
      <div className="row spread">
        <div>
          <h1>专项重练</h1>
          <p>选一个方向练一题，或从下方清单重答面试原题。</p>
        </div>
        <Link href="/history" className="secondary">
          <History />
          面试记录
        </Link>
      </div>
      <section className="card trainingBoard">
        <div className="topicMenu">
          {directions.map(({ name, icon: Icon }, i) => (
            <button
              key={name}
              disabled={disabled}
              aria-pressed={index === i}
              onClick={() => {
                if (i !== index) reset(i);
              }}
            >
              <Icon />
              {name}
            </button>
          ))}
        </div>
        <div className="workspace">
          <div className="row spread">
            <strong className="row">
              <MessagesSquare />
              {current.name}
            </strong>
            {!manual && (
              <button
                className="link"
                disabled={disabled}
                onClick={() =>
                  reset(index, (variant + 1) % current.questions.length)
                }
              >
                <Shuffle />
                换一题
              </button>
            )}
          </div>
          {manual ? (
            <textarea
              className="ownQuestion"
              disabled={disabled}
              placeholder="输入想练习的题目"
              aria-label="自选题目内容"
              maxLength={500}
              value={custom}
              onChange={(e) => {
                edit(e.target.value);
                report(undefined);
              }}
            />
          ) : (
            <h2>{question}</h2>
          )}
          <textarea
            aria-label="专项回答"
            ref={input}
            readOnly={disabled}
            value={draft}
            onChange={(e) => {
              write(e.target.value);
              report(undefined);
            }}
            placeholder="写下回答，或使用下方的语音作答…"
            rows={5}
            maxLength={3000}
          />
          <div className="row spread practiceActions">
            <div className="row">
              <button
                className="secondary"
                disabled={busy || (voice.locked && !voice.recording)}
                onClick={voice.recording ? voice.finish : voice.start}
              >
                {voice.recording ? (
                  <>
                    <Square />
                    结束录音 {clock(voice.seconds)}
                  </>
                ) : (
                  <>
                    <Mic />
                    {voice.locked ? "准备语音中" : "语音作答"}
                  </>
                )}
              </button>
              <small>{draft.length} / 3000</small>
            </div>
            {feedback ? (
              <button
                className="primary"
                onClick={() => {
                  write("");
                  report(undefined);
                  input.current?.focus();
                }}
              >
                <RotateCcw />
                再练一次
              </button>
            ) : (
              <button
                className="primary"
                disabled={
                  disabled ||
                  loading ||
                  !draft.trim() ||
                  !question.trim() ||
                  draft.length > 3000
                }
                onClick={submit}
              >
                {busy ? (
                  <Loading label="正在分析回答" />
                ) : (
                  <>
                    获取反馈
                    <ArrowRight />
                  </>
                )}
              </button>
            )}
          </div>
          <Notice msg={msg || voice.msg} />
          {feedback ? (
            <div role="status" className="practiceResult">
              <strong>
                {feedback.passed ? "已达到本题要求" : "建议再练一次"}
              </strong>
              <p>{feedback.feedback}</p>
            </div>
          ) : (
            <small>
              提交后会将题目和回答发送给模型，保存到专项记录，不影响正式面试评分。
            </small>
          )}
        </div>
      </section>
      <Practice standalone />
      <section className="card archive">
        <h2>
          <History />
          专项记录
        </h2>
        <Notice msg={failed} />
        {failed && (
          <button onClick={() => read()} className="link">
            重新加载
          </button>
        )}
        {records?.items.map((x) => (
          <details key={x.id}>
            <summary>
              <small>{x.category}</small>
              <strong>{x.question}</strong>
              <span>{x.passed ? "已达标" : "待加强"}</span>
              <ChevronDown />
            </summary>
            <small>{new Date(x.created * 1000).toLocaleString("zh-CN")}</small>
            <p>{x.answer}</p>
            <p className="practiceResult">{x.feedback}</p>
            <div className="row spread">
              <button
                disabled={disabled || loading}
                onClick={() => repeat(x)}
                className="link"
              >
                <RotateCcw />
                重练原题
              </button>
              <button
                disabled={disabled || loading}
                className="row"
                onClick={() => ask(x)}
              >
                <Trash2 />
                删除记录
              </button>
            </div>
          </details>
        ))}
        {loading ? (
          <Loading />
        ) : records?.more ? (
          <button className="link" onClick={() => read(records.items.length)}>
            加载更多
          </button>
        ) : (
          !records?.items.length &&
          !failed && <p>完成一次练习后，可以在这里回看回答和反馈。</p>
        )}
      </section>
      {removal && (
        <Modal title="删除这次专项记录？" close={() => ask(undefined)}>
          <p>只删除这次的回答和反馈，不影响其他练习。</p>
          <button className="primary danger" onClick={remove}>
            确认删除
          </button>
        </Modal>
      )}
    </main>
  );
}
export default function Training() {
  return (
    <>
      <Header practice />
      <Suspense fallback={<Loading />}>
        <PracticeRoom />
      </Suspense>
    </>
  );
}
