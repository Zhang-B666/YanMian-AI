"use client";
import { useState, useEffect } from "react";
import { ArrowRight, Check, LoaderCircle } from "lucide-react";
import { Brand } from "./ui";
import { clock, type PrepProgress, type Target, type Chunk } from "./lib";

export type PreparationState =
  PrepProgress | { stage: "ready"; total: number; completed: number };
export function Preparation({
  target,
  parts,
  progress,
  finish,
}: {
  target: Target;
  parts: Chunk[];
  progress: PreparationState;
  finish: () => void;
}) {
  const [seconds, tick] = useState(0);
  const [start] = useState(Date.now);
  const ready = progress.stage === "ready";
  useEffect(() => {
    if (ready) return;
    const timer = setInterval(
      () => tick(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [start, ready]);
  const { completed, total } = progress;
  const batches = Math.ceil(total / 10);
  const steps = [
    ["verify", "核对材料与报考方向", target.school + " · " + target.major],
    [
      "reading",
      "分析面试材料",
      "已审阅 " +
        completed +
        " / " +
        total +
        " 段" +
        (batches > 1 ? " · 共 " + batches + " 批" : ""),
    ],
    ["planning", "考官准备中", "整理材料依据、专业基础题和追问方向"],
    ["saving", "生成材料预审单", "保存材料定位和待核实的细节"],
  ];
  const current = ready
    ? steps.length
    : steps.findIndex((x) => x[0] === progress.stage);
  return (
    <main className="prepStage">
      <div className="stageBrand">
        <Brand />
      </div>
      <section className="prepSheet" role="status">
        <div className="prepHost">
          <div>
            <strong>陈教授</strong>　AI 模拟考官
            <p>
              {ready
                ? "材料已就绪，可以查看预审结果。"
                : "我会根据你的材料准备这场面试。"}
            </p>
          </div>
        </div>
        <div className="prepareSteps">
          <div className="row spread">
            <h1>{ready ? "预审完成" : "正在准备面试"}</h1>
            <small>{clock(seconds)}</small>
          </div>
          <p>
            {Array.from(new Set(parts.map((x) => x.source))).join("、")} · 共{" "}
            {total} 段
          </p>
          <ol>
            {steps.map(([key, title, detail], i) => (
              <li
                key={key}
                className={
                  i < current ? "passed" : i === current ? "working" : ""
                }
                aria-current={i === current ? "step" : undefined}
              >
                <i>
                  {i < current ? (
                    <Check />
                  ) : i === current ? (
                    <LoaderCircle className="spin" />
                  ) : (
                    i + 1
                  )}
                </i>
                <div>
                  <strong>
                    {i < current && i === 2 ? "考官已准备好" : title}
                  </strong>
                  <p>{detail}</p>
                  {i === 1 && current === 1 && (
                    <progress
                      aria-label="审阅段落"
                      value={completed || undefined}
                      max={total}
                    />
                  )}
                </div>
              </li>
            ))}
          </ol>
          {ready ? (
            <button className="primary big" onClick={finish}>
              查看预审单 <ArrowRight />
            </button>
          ) : (
            <small>按批次更新，等待期间请保留此页。面试尚未计时。</small>
          )}
        </div>
      </section>
    </main>
  );
}
