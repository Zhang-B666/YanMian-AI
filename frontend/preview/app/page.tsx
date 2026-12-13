"use client";
import { useState, useEffect, Suspense } from "react";
import { Clapperboard, ChevronLeft, ChevronRight } from "lucide-react";
import Home from "@/app/page";
import Materials from "@/app/materials/page";
import Room from "@/app/interview/[sessionId]/page";
import ReportPage from "@/app/report/[sessionId]/page";
import HistoryPage from "@/app/history/page";
import { ExampleContext, type Example } from "@/demoContext";
import data from "../demo.json";
import { Preparation, type PreparationState } from "@/Preparation";
import "./demo.css";

const sample = data as Example;
const retries = sample.practice.map((x) => "retry-" + x.turn_index);
const params = Promise.resolve({ sessionId: sample.session.id });
const chapters = [
  ["target", "面试目标"],
  ["materials", "个人材料"],
  ["review", "材料预审"],
  ["turn-1", "模拟面试"],
  ["report", "面试复盘"],
  ["retry", "专项重练"],
  ["history", "面试记录"],
];
const rounds = sample.report.turn_diagnostics.map((x) => x.topic);
const timeline = [
  "target",
  "materials",
  "preparing",
  "review",
  ...sample.session.turns.map((t) => t.id),
  "closing",
  "report",
  "retry",
  "history",
];
export default function Demo() {
  const [step, set] = useState("target");
  useEffect(() => {
    function read() {
      const h = location.hash.slice(1);
      set(timeline.includes(h) || retries.includes(h) ? h : "target");
    }
    read();
    document.title = "流程演示 · 研面 AI";
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    const nav = document.querySelector(".demoChapters");
    const current = nav?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!nav || !current) return;
    const center = () => {
      nav.scrollLeft =
        current.offsetLeft - nav.clientWidth / 2 + current.clientWidth / 2;
    };
    center();
    window.addEventListener("resize", center);
    return () => window.removeEventListener("resize", center);
  }, [step]);
  const index = sample.session.turns.findIndex((t) => t.id === step);
  const room = index >= 0 || step === "closing";
  const active =
    step === "preparing"
      ? "review"
      : room
        ? "turn-1"
        : retries.includes(step)
          ? "retry"
          : step;
  const go = (key: string) => {
    location.hash = key;
  };
  const position = timeline.indexOf(step);
  return (
    <ExampleContext.Provider value={{ ...sample, step, index, go }}>
      <div className={"showcase" + (room ? " roomDemo" : "")}>
        <div className="demoBar">
          <div className="demoName">
            <Clapperboard />
            <div>
              <strong>流程演示</strong>
              <small>预设案例 · 不计费</small>
            </div>
          </div>
          <nav className="demoChapters" aria-label="演示环节">
            {chapters.map(([key, label]) => (
              <a
                key={key}
                href={"#" + key}
                aria-current={key === active ? "step" : undefined}
              >
                {label}
              </a>
            ))}
          </nav>
          <a className="realLink" href="#target">
            回到开头
          </a>
        </div>
        {room && (
          <div className="rail">
            <button onClick={() => go(timeline[position - 1])}>
              <ChevronLeft />
              {index === 0 ? "预审" : "上一轮"}
            </button>
            <select
              aria-label="选择面试轮次"
              value={step}
              onChange={(e) => go(e.target.value)}
            >
              {sample.session.turns.map((t, i) => (
                <option key={t.id} value={t.id}>
                  第 {i + 1} 轮 · {rounds[i]}
                </option>
              ))}
              <option value="closing">面试结束</option>
            </select>
            <button onClick={() => go(timeline[position + 1])}>
              {step === "closing"
                ? "看复盘"
                : index === sample.session.turns.length - 1
                  ? "结束语"
                  : "下一轮"}
              <ChevronRight />
            </button>
          </div>
        )}
        <Suspense fallback={null}>
          <div key={step} className="demoScene">
            {step === "preparing" ? (
              <DemoPrep />
            ) : step === "target" ? (
              <Home />
            ) : room ? (
              <Room params={params} />
            ) : step === "report" || active === "retry" ? (
              <ReportPage params={params} />
            ) : step === "history" ? (
              <HistoryPage />
            ) : (
              <Materials />
            )}
          </div>
        </Suspense>
      </div>
    </ExampleContext.Provider>
  );
}

function DemoPrep() {
  const total = sample.session.chunks.length;
  const [progress, set] = useState<PreparationState>({
    stage: "verify",
    completed: 0,
    total,
  });
  useEffect(() => {
    const sequence: PreparationState["stage"][] = [
      "reading",
      "planning",
      "saving",
      "ready",
    ];
    const timers = sequence.map((stage, i) =>
      setTimeout(
        () => set({ stage, total, completed: i ? total : 0 }),
        [600, 2800, 4300, 5100][i],
      ),
    );
    return () => timers.forEach(clearTimeout);
  }, [total]);
  return (
    <Preparation
      target={sample.session.target}
      parts={sample.session.chunks}
      progress={progress}
      finish={() => (location.hash = "review")}
    />
  );
}
