"use client";
import Link from "next/link";
import { useExample } from "@/demoContext";
import * as Dialog from "@radix-ui/react-dialog";
import {
  CircleHelp,
  Target,
  History,
  LoaderCircle,
  MessagesSquare,
  X,
  ArrowLeft,
  Landmark,
} from "lucide-react";
import { useState } from "react";
import { Chunk } from "./lib";

export function Modal({
  title,
  close,
  children,
  drawer = false,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
  drawer?: boolean;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          aria-describedby={undefined}
          className={"modal " + (drawer ? "drawer" : "")}
        >
          <div className="row spread">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon" aria-label="关闭">
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Brand() {
  const demo = useExample();
  return (
    <Link
      className="row brand"
      href={demo ? "#target" : "/"}
      aria-label="研面 AI 首页"
    >
      <svg width="39" height="39" viewBox="0 0 40 40" fill="none">
        <rect width="40" height="40" rx="12" fill="#5354E8" />
        <path fill="white" d="M4 16.2 20 8l16 8.2-16 8.1Z" />
        <path fill="white" d="M10 21.5v6q10 7 20 0v-6l-10 5Z" />
        <path
          d="M34 17v8"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      研面 <span>AI</span>
    </Link>
  );
}
export function Header({
  history = false,
  directory = false,
  practice = false,
}: {
  history?: boolean;
  directory?: boolean;
  practice?: boolean;
}) {
  const [help, set] = useState(false);
  const demo = useExample();
  if (demo) return null;
  return (
    <header className="site">
      <div className="wrap row">
        <Brand />
        <nav>
          <Link
            className={!history && !directory && !practice ? "active" : ""}
            href="/"
          >
            <MessagesSquare />
            模拟面试
          </Link>
          <Link className={practice ? "active" : ""} href="/practice">
            <Target />
            专项重练
          </Link>
          <Link className={directory ? "active" : ""} href="/schools">
            <Landmark />
            院校库
          </Link>
          <Link className={history ? "active" : ""} href="/history">
            <History />
            面试记录
          </Link>
        </nav>
        <button
          className="row help"
          aria-label="使用指南"
          onClick={() => set(true)}
        >
          <CircleHelp />
          <span>使用指南</span>
        </button>
        <i className="divider" />
        <button
          className="avatar"
          aria-label="个人面试记录"
          onClick={() => location.assign("/history")}
        >
          <svg viewBox="0 0 40 40" aria-hidden="true">
            <circle cx="20" cy="20" r="20" fill="#dee4ff" />
            <clipPath id="head">
              <circle cx="20" cy="20" r="20" />
            </clipPath>
            <g clipPath="url(#head)">
              <path d="M4 43q1-14 16-14t16 14" fill="#5e68ce" />
              <path fill="#fff" d="m13 30 7 11 7-11-7-2Z" />
              <path d="M16 25v6l4 3 4-3v-6Z" fill="#efbf9e" />
              <path d="M10 19Q6 4 20 5q13-1 11 15l-4 4H13Z" fill="#202846" />
              <path
                fill="#ffdcbd"
                d="M12 16q5 0 10-5l6 5v3q6-3 1 4h-1q-1 6-8 6t-8-6q-5-3-3-5l3 1Z"
              />
              <g stroke="#30334e" fill="none">
                <circle cx="16" cy="20" r="3.3" />
                <circle cx="24" cy="20" r="3.3" />
                <path d="M19 20h2m-3 5q2 1.5 4 0" />
              </g>
            </g>
          </svg>
        </button>
      </div>
      {help && (
        <Modal title="使用指南" close={() => set(false)}>
          <div className="guide">
            <h3>准备材料</h3>
            <p>
              先选目标院校、报考方向和面试强度。院校可搜索或自行填写。进入材料页后，上传简历、论文、成绩单、研究计划等，或直接粘贴经历。
            </p>
            <h3>预审与隐私</h3>
            <p>
              先检查文字预览，可移除无关段落。系统会遮盖常见手机号、邮箱、身份证号。姓名、学校等信息请自行处理。预审、答题与复盘所需的文本将发送给
              RayinAI。原始文件不保存。
            </p>
            <h3>完成面试</h3>
            <p>
              陈教授全程一对一提问。开始前可检查麦克风和扬声器，进入面试后可选全屏和本机镜像。可隐藏字幕练听力，在「对话」回看各轮回答，在「材料」查看当前问题对应的段落。用「自动播放语音」开关控制考官声音。点击「语音作答」录音，每段最多两分钟，结束后在本机转写，可校对或直接打字。按
              Ctrl + Enter 提交。
            </p>
            <p>
              确认预审并开始面试后计时。支持 15 或 25
              分钟，最后两分钟优先讨论研究计划，另有 50
              秒提交宽限。关闭页面不会暂停计时。
            </p>
            <h3>回看与重练</h3>
            <p>
              在面试记录中继续面试或查看报告。点击题号回看原话、考查要点与改进示范，按优先练习里的过关标准重练。重练单独评分，历次反馈可在原题回看。「面试记录」会汇总多场的重练清单。记录保存在本机，可在记录页删除。
            </p>
          </div>
        </Modal>
      )}
    </header>
  );
}
export function Loading({ label = "正在加载" }: { label?: string }) {
  return (
    <span className="row center">
      <LoaderCircle className="spin" />
      {label}
    </span>
  );
}
export function Notice({ msg }: { msg: string }) {
  return msg ? (
    <div role="alert" className="notice">
      {msg}
    </div>
  ) : null;
}
export function Back() {
  return (
    <Link href="/" className="link row">
      <ArrowLeft />
      返回首页
    </Link>
  );
}
export function Text({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\[(?:EMAIL|PHONE|ID_CARD)\])/)
        .map((s, i) => (i % 2 ? <code key={i}>{s}</code> : s))}
    </>
  );
}
export function Source({ x }: { x: Chunk }) {
  return (
    <span className="caption">
      {x.title === x.source ? x.title : x.source + " · " + x.title} · 第{" "}
      {x.page} 页
    </span>
  );
}
