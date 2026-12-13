"use client";
import { useExample } from "@/demoContext";
import { use, useState, useEffect } from "react";

import "./review.css";
import {
  Crosshair,
  BookOpenCheck,
  MessagesSquare,
  ChevronDown,
  RotateCcw,
  Copy,
  Check,
  Printer,
  FilePenLine,
  ListChecks,
  ArrowRight,
  ClipboardCheck,
} from "lucide-react";
import { Modal, Header, Back, Notice, Loading, Source, Text } from "@/ui";
import { api, error, Report, Turn, Session, Chunk, phases, clock } from "@/lib";

type Result = { status: string; data: Report };
const dimensions = [
  ["academic_foundation", "专业基础"],
  ["research_depth", "分析深度"],
  ["academic_honesty", "学术诚实"],
  ["pressure_resilience", "表达应变"],
];
function satisfaction(tag: string) {
  return tag === "green" ? "satisfied" : "unsatisfied";
}
const verdict = { satisfied: "满意", unsatisfied: "不满意" };

function Scores({ report: d, session }: { report: Report; session: Session }) {
  const demo = useExample();
  return (
    <details className="scoreDetails">
      <summary>
        查看分项评分 <ChevronDown />
      </summary>
      <div className="performance">
        {dimensions.map(([key, label]) => (
          <div key={key}>
            <span>{label}</span>
            <i>
              <b style={{ width: d.scores[key] + "%" }} />
            </i>
            <strong>{d.scores[key]}</strong>
          </div>
        ))}
      </div>
      <p className="reviewFoot">
        {demo
          ? "预设回答的演示分数，与论文作者无关。"
          : "满分 100 分，评分仅依据提交的文字。"}
        {new Set(session.turns.filter((t) => t.answer).map((t) => t.phase))
          .size < 5 && "本场未覆盖全部环节，部分维度的依据有限。"}
      </p>
    </details>
  );
}

function Retry({
  id,
  turn,
  chunk,
  task,
  criterion,
  close,
}: {
  id: string;
  turn: Turn;
  chunk?: Chunk;
  task?: string;
  criterion?: string;
  close: () => void;
}) {
  const demo = useExample();
  const diagnosis = demo?.report.turn_diagnostics.find(
    (x) =>
      x.turn_index ===
      demo.session.turns.findIndex((t) => t.id === turn.id) + 1,
  );
  const exercise =
    demo && turn.id !== demo.session.turns[5].id
      ? {
          answer: diagnosis?.star_l_rewrite || "",
          passed: true,
          coach_feedback:
            "示例覆盖了以下要点：" + diagnosis?.checkpoints?.join("、") + "。",
        }
      : demo?.retry;
  const [draft, write] = useState(exercise?.answer ?? ""),
    [msg, warn] = useState(""),
    [busy, lock] = useState(false);
  const [results, add] = useState<
    {
      passed: boolean;
      coach_feedback: string;
      answer?: string;
      created?: number;
    }[]
  >(
    demo &&
      turn.id === demo.session.turns[5].id &&
      demo.step.startsWith("retry")
      ? [demo.retry]
      : [],
  );
  const [reading, read] = useState(!demo);
  const [loadError, fail] = useState("");
  useEffect(() => {
    if (demo) return;
    let active = true;
    api<typeof results>("practice/" + id + "/" + turn.id)
      .then((r) => {
        if (active) add(r);
      })
      .catch((e) => {
        if (active) fail(error(e));
      })
      .finally(() => {
        if (active) read(false);
      });
    return () => {
      active = false;
    };
  }, [id, turn.id, demo]);
  async function submit() {
    if (demo) {
      if (exercise) add([exercise]);
      return;
    }
    if (busy || !draft.trim()) return;
    lock(true);
    warn("");
    try {
      const d = await api<(typeof results)[number]>("interview/retry-turn", {
        session_id: id,
        target_turn_id: turn.id,
        new_user_answer: draft,
      });
      add([{ ...d, answer: draft, created: Date.now() / 1000 }, ...results]);
    } catch (e) {
      warn(error(e));
    } finally {
      lock(false);
    }
  }
  return (
    <Modal drawer title="专项重练" close={close}>
      <div className="prompt">
        <small>陈教授 · {phases[turn.phase - 1]}</small>
        <h3>{turn.question}</h3>
        {task && (
          <p>
            <strong>重练任务</strong>　{task}
          </p>
        )}
        {criterion && (
          <p>
            <strong>过关标准</strong>　{criterion}
          </p>
        )}
        {chunk && (
          <p>
            <Text text={chunk.content} />
          </p>
        )}
      </div>
      <label>
        重新作答
        <textarea
          rows={7}
          readOnly={!!demo}
          placeholder="试着换一种方式回答…"
          maxLength={3000}
          value={draft}
          disabled={busy}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className="row spread">
        <small>{demo ? "示例回答 · 不调用模型" : "不影响正式面试成绩"}</small>
        <button
          className="primary"
          onClick={demo && results.length ? close : submit}
          disabled={!draft.trim() || busy || reading}
        >
          {busy ? (
            <Loading label="正在评估" />
          ) : (
            <>
              <RotateCcw />
              {demo
                ? results.length
                  ? demo.step.startsWith("retry-")
                    ? "返回清单"
                    : "返回复盘"
                  : "查看重练反馈"
                : results.length
                  ? "再次提交"
                  : "提交重练"}
            </>
          )}
        </button>
      </div>
      <Notice msg={msg} />
      <Notice msg={loadError} />
      {reading && <Loading label="读取历次重练…" />}
      {!demo && results.length > 0 && (
        <a className="link" href="/history">
          查看重练清单与复习日期 <ArrowRight />
        </a>
      )}
      {results.map((r, i) => (
        <div
          key={results.length - i}
          className={"feedback " + (r.passed ? "solid" : "vague")}
        >
          <strong>
            第 {results.length - i} 次 · {r.passed ? "本次过关" : "仍需打磨"}
          </strong>
          {r.created && (
            <small>
              　
              {new Date(r.created * 1000).toLocaleString("zh-CN", {
                hour12: false,
              })}
            </small>
          )}
          <div>{r.coach_feedback}</div>
          {r.answer && (
            <details className="pastAnswer">
              <summary>查看本次回答</summary>
              {r.answer}
            </details>
          )}
        </div>
      ))}
    </Modal>
  );
}
function CopyButton({ value }: { value: string }) {
  const [copied, set] = useState("");
  return (
    <button
      className="link"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set("已复制");
        } catch {
          set("请手动复制");
        }
        setTimeout(() => set(""), 2000);
      }}
    >
      {copied ? <Check /> : <Copy />}
      {copied || "复制"}
    </button>
  );
}
function Wait() {
  const [i, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => Math.min(2, n + 1)), 6000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="card waiting">
      <Loading
        label={["正在整理材料建议", "正在分析面试表现", "正在汇总逐题反馈"][i]}
      />
      <div />
      <div />
      <div />
      <p>可以稍后在面试记录中查看结果。</p>
    </div>
  );
}
export default function Review({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId: id } = use(params);
  const demo = useExample();
  const [s, set] = useState<Session | undefined>(demo?.session),
    [r, receive] = useState<Result | undefined>(
      demo ? { status: "READY", data: demo.report } : undefined,
    ),
    [msg, warn] = useState(""),
    [round, refresh] = useState(0);
  const [filter, choose] = useState("all"),
    [retry, open] = useState<Turn | undefined>(
      demo?.step === "retry"
        ? demo.session.turns[5]
        : demo?.step.startsWith("retry-")
          ? demo.session.turns[Number(demo.step.slice(6)) - 1]
          : undefined,
    ),
    [peek, show] = useState<Chunk>();
  useEffect(() => {
    if (demo) return;
    let active = true,
      timeout: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const res = await api<Result>("report/" + id);
      if (!active) return;
      receive(res);
      if (res.status === "GENERATING")
        timeout = setTimeout(() => poll().catch((e) => warn(error(e))), 2500);
    };
    api<Session>("session/" + id)
      .then((v) => {
        if (!active) return;
        if (v.status !== "FINISHED") {
          location.replace("/interview/" + id);
          return;
        }
        set(v);
        return poll();
      })
      .catch((e) => warn(error(e)));
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [id, round]);
  async function regenerate() {
    warn("");
    receive(undefined);
    try {
      await api("regenerate", { session_id: id });
      refresh(round + 1);
    } catch (e) {
      warn(error(e));
      receive(r);
    }
  }
  const d = r?.data;
  useEffect(() => {
    if (!s || !d || demo) return;
    const wanted = Number(new URLSearchParams(location.search).get("retry"));
    if (!d.turn_diagnostics.some((x) => x.turn_index === wanted)) return;
    const turn = s.turns[wanted - 1];
    if (turn?.answer) open(turn);
  }, [s, d, demo]);
  const find = (key: string | null) => s?.chunks.find((x) => x.id === key);
  function jump(i: number) {
    choose("all");
    requestAnimationFrame(() => {
      const item = document.getElementById(
        "diagnosis-" + i,
      ) as HTMLDetailsElement | null;
      if (!item) return;
      item.open = true;
      item.scrollIntoView({ block: "start", behavior: "instant" });
      item.querySelector("summary")?.focus({ preventScroll: true });
    });
  }
  const retryIndex = retry && s ? s.turns.indexOf(retry) + 1 : 0;
  const drill = d?.practice_plan?.find((x) => x.turn_index === retryIndex);
  const checkpoints = d?.turn_diagnostics.find(
    (x) => x.turn_index === retryIndex,
  )?.checkpoints;
  const rows = d?.turn_diagnostics ?? [];
  const counts = {
    all: rows.length,
    satisfied: rows.filter((x) => satisfaction(x.tag) === "satisfied").length,
    unsatisfied: rows.filter((x) => satisfaction(x.tag) === "unsatisfied")
      .length,
  };
  return (
    <>
      <Header history />
      <main className="wrap content report">
        <div className="row spread">
          <div>
            <h1>面试复盘</h1>
            {s && (
              <p>
                {s.target.school} · {s.target.major} · {s.target.kind} ·{" "}
                {s.turns.filter((t) => t.answer).length} 轮作答 ·{" "}
                {clock(s.ended - s.started)}
              </p>
            )}
          </div>
          {d && (
            <button
              className="secondary"
              onClick={() => {
                const rows = Array.from(document.querySelectorAll("details"));
                const states = rows.map((t) => t.open);
                rows.forEach((t) => (t.open = true));
                window.print();
                rows.forEach((t, i) => (t.open = states[i]));
              }}
            >
              <Printer />
              打印报告
            </button>
          )}
        </div>
        {msg ? (
          <>
            <Notice msg={msg} />
            <button className="link" onClick={() => location.reload()}>
              重新加载
            </button>
            <Back />
          </>
        ) : !r || r.status === "GENERATING" ? (
          <Wait />
        ) : r.status === "EMPTY" ? (
          <div className="card empty">
            <ClipboardCheck />
            <h2>没有已提交的回答</h2>
            <p>本场未评分。</p>
            <Back />
          </div>
        ) : !d || !s ? (
          <div className="card empty">
            <h2>复盘暂时未生成</h2>
            <p>正式回答已保存，可以重新生成报告。</p>
            <button onClick={regenerate} className="primary">
              重新生成
            </button>
          </div>
        ) : (
          <>
            <section className="card fixes reviewBlock">
              <h2>
                <i className="tile">
                  <FilePenLine />
                </i>
                一、材料分析
              </h2>
              <p className="reportBrief">
                {d.material_summary ||
                  d.resume_fixes[0]?.issue ||
                  "本场没有发现需要改写的材料内容。"}
              </p>
              {!!d.resume_fixes.length && (
                <details className="edits">
                  <summary>
                    查看原文和修改建议 · {d.resume_fixes.length} 处{" "}
                    <ChevronDown />
                  </summary>
                  {d.resume_fixes.map((x, i) => {
                    const material = find(x.chunk_id);
                    return (
                      <article key={i}>
                        <div>
                          {material ? (
                            <Source x={material} />
                          ) : (
                            <small>材料原文</small>
                          )}
                          <p>{material?.content || "无法定位原文"}</p>
                          <strong className="issue">{x.issue}</strong>
                        </div>
                        <ArrowRight />
                        <div>
                          <strong className="green">建议改写</strong>
                          <p>{x.rewrite_suggestion}</p>
                          <CopyButton value={x.rewrite_suggestion} />
                        </div>
                      </article>
                    );
                  })}
                </details>
              )}
            </section>
            <section className="card diagnoses reviewBlock">
              <div className="row spread">
                <h2>
                  <i className="tile">
                    <MessagesSquare />
                  </i>
                  二、面试分析
                </h2>
                <span className="scoreLabel">
                  综合评分 <strong>{d.scores.overall_score}</strong> / 100
                </span>
              </div>
              <p className="reportBrief">{d.advisor_truth_summary}</p>
              {!!d.practice_plan?.length && (
                <div className="targetsReview">
                  <strong>
                    <Crosshair />
                    优先练习
                  </strong>
                  {d.practice_plan.map((task) => {
                    const row = rows.find(
                      (x) => x.turn_index === task.turn_index,
                    );
                    return (
                      <button
                        className="link"
                        key={task.turn_index}
                        onClick={() => jump(task.turn_index)}
                      >
                        第 {task.turn_index} 题 · {row?.topic || "查看建议"}{" "}
                        <ArrowRight />
                      </button>
                    );
                  })}
                </div>
              )}
              <Scores report={d} session={s} />
              <div className="row spread filters">
                <h3>
                  <ListChecks />
                  逐题反馈
                </h3>
                <div className="row">
                  {(["all", "satisfied", "unsatisfied"] as const).map((k) => (
                    <button
                      key={k}
                      aria-pressed={filter === k}
                      className={filter === k ? "on" : ""}
                      onClick={() => choose(k)}
                    >
                      {k === "all" ? "全部" : verdict[k]} {counts[k]}
                    </button>
                  ))}
                </div>
              </div>
              {filter !== "all" &&
                !rows.some((x) => satisfaction(x.tag) === filter) && (
                  <p className="noMatches">没有符合条件的回答。</p>
                )}
              {rows.map((x) => {
                const t = s.turns[x.turn_index - 1],
                  c = find(t.anchor);
                const rating = satisfaction(x.tag);
                const practice = d.practice_plan?.find(
                  (a) => a.turn_index === x.turn_index,
                );
                return (
                  <details
                    key={t.id}
                    id={"diagnosis-" + x.turn_index}
                    className="questionReview"
                    hidden={filter !== "all" && filter !== rating}
                  >
                    <summary>
                      <span className="num">
                        {String(x.turn_index).padStart(2, "0")}
                      </span>
                      <strong>{t.question}</strong>
                      <span className={"rating " + rating}>
                        {verdict[rating]}
                      </span>
                      <ChevronDown />
                    </summary>
                    <div className="detail">
                      <div className="verdictLine">
                        <span>{x.topic || phases[t.phase - 1]}</span>
                        {x.short_verdict}
                      </div>
                      {c && (
                        <button
                          className="chip"
                          title={c.content}
                          onClick={() => show(c)}
                        >
                          <Source x={c} />
                        </button>
                      )}
                      <div className="reviewPair">
                        <article>
                          <strong>
                            <MessagesSquare />
                            我的回答
                          </strong>
                          <p>{t.answer}</p>
                        </article>
                        <article>
                          <strong>
                            <BookOpenCheck />
                            {rating === "satisfied"
                              ? "考官满意的原因"
                              : "考官希望你补充的地方"}
                          </strong>
                          <p>
                            {x.assessment ||
                              [
                                t.critique?.critique_note,
                                t.critique?.evidence_gap === "无"
                                  ? ""
                                  : t.critique?.evidence_gap,
                              ].join(" ")}
                          </p>
                          {x.checkpoints?.length ? (
                            <ul>
                              {x.checkpoints.map((v, i) => (
                                <li key={i}>
                                  <span className="checkpoint" />
                                  {v}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </article>
                      </div>
                      <div className="rewrite">
                        <div className="row spread">
                          <strong>
                            {x.tag === "green" ? "值得保持" : "改进回答示范"}
                          </strong>
                          <CopyButton value={x.star_l_rewrite} />
                        </div>
                        {x.star_l_rewrite}
                      </div>
                      {practice && (
                        <div className="practiceAdvice">
                          <p>
                            <b>怎么练</b>
                            {practice.task}
                          </p>
                          <p>
                            <b>练习目标</b>
                            {practice.criterion}
                          </p>
                        </div>
                      )}
                      {demo && (
                        <a className="link row" href={"#" + t.id}>
                          回看第 {x.turn_index} 轮问答 <ArrowRight />
                        </a>
                      )}
                      {(!demo || x.tag !== "green") && (
                        <button className="secondary" onClick={() => open(t)}>
                          <RotateCcw />
                          专项重练此题
                        </button>
                      )}
                    </div>
                  </details>
                );
              })}
            </section>
            <div className="row spread">
              <a href={demo ? "#history" : "/history"} className="link">
                查看面试记录
              </a>
              <a className="primary" href={demo ? "#target" : "/"}>
                {demo ? "重新演示" : "再来一场"}
                <ArrowRight />
              </a>
            </div>
          </>
        )}
      </main>
      {retry && (
        <Retry
          id={id}
          turn={retry}
          chunk={find(retry.anchor)}
          task={drill?.task}
          criterion={drill?.criterion || checkpoints?.join("、")}
          close={() => {
            if (demo?.step === "retry") return demo.go("report");
            if (demo?.step.startsWith("retry-")) return demo.go("history");
            if (!demo && location.search)
              history.replaceState(null, "", location.pathname);
            open(undefined);
          }}
        />
      )}
      {peek && (
        <Modal title={peek.title} close={() => show(undefined)}>
          <p>
            <Text text={peek.content} />
          </p>
        </Modal>
      )}
    </>
  );
}
