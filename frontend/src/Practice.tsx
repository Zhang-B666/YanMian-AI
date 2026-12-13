"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarCheck,
  ChevronRight,
  ListRestart,
} from "lucide-react";
import { api, error } from "./lib";
import { useExample } from "./demoContext";
import { Notice } from "./ui";

export type Exercise = {
  session_id: string;
  school: string;
  major: string;
  turn_index: number;
  topic: string;
  task: string;
  criterion: string;
  status: "due" | "later" | "done";
  next_date: string | null;
  attempts: number;
  passed: boolean | null;
};
const tabs = { due: "待练", later: "已安排", done: "已完成" };
export function Practice({ compact = false }: { compact?: boolean }) {
  const demo = useExample();
  const [items, set] = useState<Exercise[] | undefined>(demo?.practice);
  const [tab, select] = useState<Exercise["status"]>();
  const [msg, warn] = useState("");
  const [limit, more] = useState(4);
  useEffect(() => {
    if (demo) return;
    let active = true;
    function refresh() {
      api<{ items: Exercise[] }>("practice")
        .then((r) => {
          if (active) {
            set(r.items);
            warn("");
          }
        })
        .catch((e) => {
          if (active) warn(error(e));
        });
    }
    function visible() {
      if (document.visibilityState === "visible") refresh();
    }
    refresh();
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", visible);
    };
  }, [demo]);
  if (msg && !compact) return <Notice msg={"无法读取重练清单。" + msg} />;
  if (!items?.length) return null;
  const due = items.filter((x) => x.status === "due");
  const current = tab ?? items[0].status;
  const list = items.filter((x) => x.status === current);
  const link = (x: Exercise) =>
    demo
      ? "#retry-" + x.turn_index
      : "/report/" + x.session_id + "?retry=" + x.turn_index;
  if (compact) {
    const first = due[0];
    return (
      <a className="continuePractice" href={first ? link(first) : "/history"}>
        <CalendarCheck />{" "}
        {first ? (
          <>
            <strong>待练 {due.length} 题</strong>
            <span>
              {first.topic} · {first.school}
            </span>
            <b>继续重练</b>
          </>
        ) : (
          <>
            <strong>今日练习已完成</strong>
            <span>
              {items[0].next_date && "下次复习 " + items[0].next_date}
            </span>
            <b>查看清单</b>
          </>
        )}
        <ArrowRight />
      </a>
    );
  }
  return (
    <section className="card practiceDesk">
      <div className="row spread">
        <h2>
          <ListRestart />
          重练清单
        </h2>
        <div className="row">
          {(Object.keys(tabs) as Exercise["status"][]).map((k) => (
            <button
              key={k}
              aria-pressed={current === k}
              onClick={() => {
                select(k);
                more(4);
              }}
            >
              {tabs[k]} {items.filter((x) => x.status === k).length}
            </button>
          ))}
        </div>
      </div>
      <p>
        汇总各场的优先练习、待改进题和已重练题。过关后间隔 1、3、7
        天复习，到期再过关才会推进。{demo && "演示日期固定，试答不会改变安排。"}
      </p>
      {list.slice(0, limit).map((x) => (
        <a
          className="exerciseRow"
          key={x.session_id + x.turn_index}
          href={link(x)}
        >
          <div>
            <small>
              {x.school} · {x.major} · 第 {x.turn_index} 轮
            </small>
            <h3>{x.topic}</h3>
            <p>{x.task}</p>
          </div>
          <div>
            <small>
              {x.status === "later"
                ? x.next_date + " 复习"
                : x.attempts
                  ? "已练 " + x.attempts + " 次"
                  : "尚未重练"}
            </small>
            <span className="link">
              {x.status === "due" ? "立即重练" : "回看原题"}
              <ChevronRight />
            </span>
          </div>
        </a>
      ))}
      {!list.length && <p>暂无{tabs[current]}的题目。</p>}
      {list.length > limit && (
        <button className="link" onClick={() => more(limit + 8)}>
          显示更多
        </button>
      )}
    </section>
  );
}
