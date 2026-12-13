"use client";
import Link from "next/link";
import { Practice } from "@/Practice";
import { useExample } from "@/demoContext";
import { useEffect, useState } from "react";
import { Header, Modal, Notice, Loading } from "@/ui";
import { api, Session, error } from "@/lib";
import {
  History,
  ChevronRight,
  Trash2,
  Plus,
  GraduationCap,
} from "lucide-react";
export default function HistoryPage() {
  const demo = useExample();
  const [list, set] = useState<Session[] | undefined>(
      demo ? [demo.session] : undefined,
    ),
    [msg, warn] = useState(""),
    [remove, ask] = useState("");
  useEffect(() => {
    if (demo) return;
    api<Session[]>("history")
      .then(set)
      .catch((e) => warn(error(e)));
  }, []);
  async function del() {
    try {
      await api("session/" + remove, undefined, "DELETE");
      sessionStorage.removeItem("answer:" + remove);
      set(list?.filter((s) => s.id !== remove));
    } catch (e) {
      warn(error(e));
    }
    ask("");
  }
  return (
    <>
      <Header history />
      <main className="wrap content">
        <div className="row spread">
          <h1>面试记录</h1>
          <Link href={demo ? "#target" : "/"} className="primary">
            <Plus />
            {demo ? "重新演示" : "新建面试"}
          </Link>
        </div>
        <Notice msg={msg} />
        <Practice key={list?.length} />
        {!list && !msg ? (
          <Loading />
        ) : list?.length === 0 ? (
          <div className="card empty">
            <History />
            <h2>还没有面试记录</h2>
            <p>完成首次材料预审后，可以在这里继续面试或查看复盘。</p>
          </div>
        ) : (
          list?.map((s) => {
            const done = s.status === "FINISHED",
              prep = s.status === "PRE_CHECK";
            return (
              <div key={s.id} className="card row record">
                <i className="tile">
                  <GraduationCap />
                </i>
                <Link
                  className="row spread"
                  href={
                    demo
                      ? "#report"
                      : (done
                          ? "/report/"
                          : prep
                            ? "/materials?resume="
                            : "/interview/") + s.id
                  }
                >
                  <div>
                    <h3>{s.target.major}</h3>
                    <p>
                      {s.target.school || s.target.tier} · {s.target.kind} ·{" "}
                      {s.target.persona}
                    </p>
                    <small>
                      {new Date(s.created * 1000).toLocaleString("zh-CN", {
                        hour12: false,
                      })}
                    </small>
                  </div>
                  <span className="row link">
                    {done ? "查看复盘" : prep ? "查看预审" : "继续面试"}
                    <ChevronRight />
                  </span>
                </Link>
                {!demo && (
                  <button
                    className="icon"
                    aria-label="删除记录"
                    onClick={() => ask(s.id)}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            );
          })
        )}
      </main>
      {remove && (
        <Modal title="删除这场面试？" close={() => ask("")}>
          <p>本机保存的材料、对话、重练和报告将一并删除，无法恢复。</p>
          <button className="primary danger" onClick={del}>
            确认删除
          </button>
        </Modal>
      )}
    </>
  );
}
