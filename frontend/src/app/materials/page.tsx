"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useExample } from "@/demoContext";
import { useState, useEffect, useRef } from "react";
import {
  SlidersHorizontal,
  Files,
  ShieldCheck,
  Sparkles,
  ArrowLeft,
  Pencil,
  Headphones,
  ClipboardPaste,
  Trash2,
  Plus,
  TriangleAlert,
  ArrowRight,
  Check,
} from "lucide-react";
import { Header, Loading, Modal, Notice, Text, Source } from "@/ui";
import { useSchools, exact, Profile, badge, tags } from "@/Schools";
import { Folder } from "@/Art";
import { Preparation, type PreparationState } from "@/Preparation";
import { DeviceCheck } from "@/Devices";
import { api, prepare, error, Chunk, Target, Session } from "@/lib";

const initial: Target = {
  school: "",
  major: "",
  kind: "夏令营",
  persona: "学术严谨",
  advisor: "",
  weakness: "",
};
const sources = [
  "简历",
  "论文",
  "成绩单",
  "个人陈述",
  "研究计划",
  "项目经历",
  "竞赛获奖",
  "实习经历",
  "其他材料",
];
const formats = ".pdf,.docx,.pptx,.xlsx,.txt,.csv,.md,.png,.jpg,.jpeg";
function valid(f: File) {
  return (
    f.size <= 10485760 &&
    formats.split(",").some((ext) => f.name.toLowerCase().endsWith(ext))
  );
}
function Choices({
  title,
  options,
  value,
  change,
}: {
  title: string;
  options: string[];
  value: string;
  change: (v: string) => void;
}) {
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className="choices">
        {options.map((v) => (
          <button
            key={v}
            type="button"
            className={value === v ? "selected" : ""}
            aria-pressed={value === v}
            onClick={() => change(v)}
          >
            {v}
            {value === v && (
              <i>
                <Check />
              </i>
            )}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

type Pending = { name: string; parts: Chunk[]; range: string };
function choosePages(file: Pending) {
  const max = Math.max(...file.parts.map((x) => x.page));
  if (!file.range.trim()) return file.parts;
  const pages = new Set<number>();
  for (const part of file.range.split(/[,，]/)) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) return null;
    const a = +match[1],
      b = +(match[2] || match[1]);
    if (a < 1 || a > b || b > max) return null;
    for (let n = a; n <= b; n++) pages.add(n);
  }
  return file.parts.filter((x) => pages.has(x.page));
}
export default function Prep() {
  const router = useRouter();
  const [progress, setProgress] = useState<PreparationState>();
  const [devices, check] = useState(false);
  const [pending, selectPages] = useState<Pending[]>([]);
  const chosen = pending.map(choosePages);
  const selected = chosen.flatMap((x) => x ?? []);
  const badPages = chosen.some((x) => !x?.length);

  const demo = useExample();
  const [testing, test] = useState(false),
    [probe, signal] = useState("");
  async function testModel() {
    if (demo || testing || busy) return;
    test(true);
    signal("");
    try {
      await api("model-check", {});
      signal("模型已回复，可以重新提交预审。");
      setMsg("");
    } catch (e) {
      setMsg(error(e));
    } finally {
      test(false);
    }
  }
  const { schools, sources: urls } = useSchools();
  const [details, show] = useState(false),
    [editing, edit] = useState(-1),
    [revision, revise] = useState("");
  const [target, setTarget] = useState(demo?.session.target ?? initial),
    [chunks, setChunks] = useState<Chunk[]>(
      demo?.session.chunks.map((x) =>
        demo.step === "review" ? x : { ...x, risk: false, reason: "" },
      ) ?? [],
    ),
    [session, setSession] = useState(
      demo?.step === "review" ? demo.session.id : "",
    );
  const [kindPicker, selectFiles] = useState<{ file: File; source: string }[]>(
    [],
  );
  const [busy, setBusy] = useState(""),
    [msg, setMsg] = useState(""),
    [drag, setDrag] = useState(false);
  const [paste, setPaste] = useState(false),
    [source, setSource] = useState(sources[0]),
    [text, setText] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const current = exact(schools, target.school || "");
  const [modalMsg, setModalMsg] = useState("");
  const risks = chunks.filter((x) => x.risk).length;
  const [filter, showOnly] = useState("全部");
  const groups = Array.from(new Set(chunks.map((x) => x.source)));
  function switchFilter(value: string) {
    showOnly(value);
    document.querySelector(".preview")?.scrollTo(0, 0);
  }
  useEffect(() => {
    if (demo) return;
    const id = new URLSearchParams(location.search).get("resume");
    if (id && /^[0-9a-f]{32}$/.test(id)) {
      setBusy("加载预审单");
      api<Session>("session/" + id)
        .then((s) => {
          if (s.status !== "PRE_CHECK") {
            location.replace(
              (s.status === "FINISHED" ? "/report/" : "/interview/") + id,
            );
            return;
          }
          setTarget({ ...s.target, school: s.target.school || "" });
          setChunks(s.chunks);
          setSession(id);
        })
        .catch((e) => setMsg(error(e)))
        .finally(() => setBusy(""));
    } else {
      const saved = JSON.parse(sessionStorage.getItem("settings") || "null");
      if (!saved?.school || !saved?.major) {
        location.replace("/");
        return;
      }
      setTarget(saved);
      const draft = sessionStorage.getItem("materialDraft");
      if (draft) setChunks(JSON.parse(draft));
    }
  }, []);
  function invalidate(items: Chunk[] = chunks) {
    if (demo) return;
    setMsg("");
    setSession("");
    if (filter === "待核实" || !items.some((x) => x.source === filter))
      showOnly("全部");
    const next = items.map((x) => ({ ...x, risk: false, reason: "" }));
    setChunks(next);
    try {
      sessionStorage.setItem("materialDraft", JSON.stringify(next));
    } catch {}
    if (location.search) history.replaceState(null, "", "/materials");
  }
  function update(k: keyof Target, value: string) {
    if (session) invalidate();
    const updated = { ...target, [k]: value };
    setTarget(updated);
    sessionStorage.setItem("settings", JSON.stringify(updated));
    setMsg("");
  }
  function pick(files: File[]) {
    if (busy || !files.length) return;
    setModalMsg("");
    if (files.some((f) => !valid(f))) {
      setMsg("请检查文件格式，单个文件不能超过 10 MB。");
      return;
    }
    selectFiles(
      files.map((file) => ({
        file,
        source: /成绩|transcript/i.test(file.name)
          ? "成绩单"
          : /陈述|statement/i.test(file.name)
            ? "个人陈述"
            : /计划|proposal/i.test(file.name)
              ? "研究计划"
              : /竞赛|奖/i.test(file.name)
                ? "竞赛获奖"
                : /实习/i.test(file.name)
                  ? "实习经历"
                  : /项目|project/i.test(file.name)
                    ? "项目经历"
                    : /论文|paper/i.test(file.name)
                      ? "论文"
                      : source,
      })),
    );
  }
  async function add(files?: File[]) {
    if (busy) return;
    setModalMsg("");
    setMsg("");
    setBusy("解析材料");
    try {
      const batch: Pending[] = [];
      for (const f of files || [null]) {
        const form = new FormData();
        form.append(
          "source",
          kindPicker.find((x) => x.file === f)?.source || source,
        );
        if (f) {
          if (!valid(f))
            throw new Error("请检查文件格式，单个文件不能超过 10 MB。");
          setBusy(
            "解析材料 " +
              (batch.length + 1) +
              " / " +
              files!.length +
              " · " +
              f.name,
          );
          form.append("file", f);
        } else form.append("text", text);
        batch.push({
          name: f?.name || "粘贴文本",
          parts: await api<Chunk[]>("material", form),
          range: "",
        });
      }

      selectFiles([]);
      const additions = batch.flatMap((x) => x.parts);
      if (
        files &&
        batch.some((x) => x.parts.some((y) => y.page > 1)) &&
        (additions.length + chunks.length > 60 || additions.length > 20)
      ) {
        selectPages(batch);
        return;
      }
      invalidate([...chunks, ...additions]);
      setPaste(false);
      setText("");
    } catch (e) {
      (paste || kindPicker.length ? setModalMsg : setMsg)(error(e));
    } finally {
      setBusy("");
    }
  }
  async function submit() {
    if (demo) {
      if (session) return demo.go("turn-1");
      return demo.go("preparing");
    }
    signal("");
    if (busy) return;
    if (!target.major.trim()) {
      setMsg("请先填写报考专业方向。");

      return;
    }
    if (!chunks.length) {
      setMsg("请先上传材料，或粘贴一段学习经历。");
      return;
    }
    if (chunks.length > 60) {
      setMsg("请将材料精简到 60 段以内，优先保留和报考方向相关的内容。");
      return;
    }
    setMsg("");
    if (!target.school) {
      setMsg("请先返回首页选择院校。");
      return;
    }
    setBusy(session ? "进入面试间" : "正在预审材料");
    try {
      if (session) {
        await api("start", { session_id: session });
        router.push("/interview/" + session);
        return;
      }
      showOnly("全部");
      setProgress({ stage: "verify", completed: 0, total: chunks.length });
      const result = await prepare({ target, chunks }, setProgress);
      setProgress({
        stage: "ready",
        completed: chunks.length,
        total: chunks.length,
      });
      sessionStorage.removeItem("materialDraft");
      setSession(result.id);
      setChunks(result.chunks);
      history.replaceState(null, "", "/materials?resume=" + result.id);
      document.querySelector(".preview")?.scrollTo(0, 0);
    } catch (e) {
      setProgress(undefined);
      setMsg(error(e));
    }
    setBusy("");
  }
  if (progress)
    return (
      <Preparation
        target={target}
        parts={chunks}
        progress={progress}
        finish={() => setProgress(undefined)}
      />
    );
  const pasteButton = (
    <button
      className="row link"
      onClick={() => {
        setModalMsg("");
        setPaste(true);
      }}
    >
      <ClipboardPaste />
      粘贴文本
    </button>
  );
  return (
    <>
      <Header />
      <main className="wrap prep">
        <div className="materialTop">
          <Link
            className="row"
            href={demo ? "#target" : "/"}
            onClick={() => {
              if (demo) return;
              sessionStorage.setItem("settings", JSON.stringify(target));
              sessionStorage.setItem(
                "materialDraft",
                JSON.stringify(
                  chunks.map(({ content, title, page, source }) => ({
                    content,
                    title,
                    page,
                    source,
                  })),
                ),
              );
            }}
          >
            <ArrowLeft />
            {demo ? "查看面试目标" : "修改面试目标"}
          </Link>
          <h1>准备面试材料</h1>
        </div>
        <div className="prepGrid">
          <fieldset className="card settings" disabled={!!busy || !!demo}>
            <h2>
              <i className="tile">
                <SlidersHorizontal />
              </i>
              本场面试
            </h2>
            <div className="summaryBox">
              <div className="schoolHeading row">
                {badge(target.school)}
                <div>
                  <h3>{target.school || target.tier}</h3>
                  {current && tags(current)}
                </div>
              </div>
              <p>
                {target.major} ·{" "}
                {target.persona === "学术严谨"
                  ? "严谨"
                  : target.persona.slice(0, 2)}
                模式
              </p>
              {current && !demo ? (
                <button className="link" onClick={() => show(true)}>
                  查看院校档案
                  <ArrowRight />
                </button>
              ) : (
                <small>
                  {demo
                    ? "复旦大学 · 模拟报考目标"
                    : "自填院校，依据专业方向和材料提问。"}
                </small>
              )}
            </div>
            <Choices
              title="面试类型"
              options={["夏令营", "预推免", "九推"]}
              value={target.kind}
              change={(v) => update("kind", v)}
            />
            <Choices
              title="面试时长"
              options={["15 分钟", "25 分钟"]}
              value={(target.minutes || "15") + " 分钟"}
              change={(v) => update("minutes", v.slice(0, 2))}
            />
            <label>
              目标导师研究方向 <small>选填</small>
              <input
                placeholder="例如：自然语言处理、计算机视觉"
                maxLength={600}
                value={target.advisor}
                onChange={(e) => update("advisor", e.target.value)}
              />
            </label>
            <label>
              成绩弱项或跨考说明 <small>选填</small>
              <input
                placeholder="例如：离散数学 72 分，跨专业报考"
                maxLength={600}
                value={target.weakness}
                onChange={(e) => update("weakness", e.target.value)}
              />
            </label>
          </fieldset>
          <div className="rightCol">
            <fieldset className="card materials" disabled={!!busy}>
              <div className="row spread">
                <h2>
                  <i className="tile">
                    <Files />
                  </i>
                  {session ? "材料预审单" : "面试材料"}
                </h2>
                {demo ? (
                  <small>公开资料改编</small>
                ) : !chunks.length ? (
                  <small>支持同时上传多份文件</small>
                ) : (
                  <button
                    className="link"
                    onClick={() => {
                      if (window.confirm("移除本页所有材料？")) invalidate([]);
                    }}
                  >
                    清空材料
                  </button>
                )}
              </div>
              <input
                type="file"
                disabled={!!demo}
                hidden
                multiple
                ref={file}
                accept={formats}
                onChange={(e) => {
                  if (e.target.files?.length) pick(Array.from(e.target.files));
                  e.target.value = "";
                }}
              />
              {!chunks.length ? (
                <div
                  className={"drop " + (drag ? "drag" : "")}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDrag(true);
                  }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDrag(false);
                    if (e.dataTransfer.files.length)
                      pick(Array.from(e.dataTransfer.files));
                  }}
                >
                  <button
                    className="upload"
                    onClick={() => file.current?.click()}
                  >
                    <Folder />
                    <strong>
                      拖拽文件到此处，或<span>点击上传</span>
                    </strong>
                    <p>可上传 PDF 简历、成绩单或论文，也可粘贴课程和自学经历</p>
                    <p>PDF 需有文字层，最多 60 页。扫描件可上传重点页图片。</p>
                    <p>
                      PDF、DOCX、PPTX、XLSX、图片、TXT、CSV、MD · 每份 ≤ 10 MB
                    </p>
                  </button>
                  <div className="or">或</div>
                  {pasteButton}
                </div>
              ) : (
                <>
                  <div className="row bar">
                    {session ? (
                      <strong className={risks ? "amber" : "green"}>
                        {risks
                          ? "有 " + risks + " 处细节值得准备"
                          : "未发现明显疑点"}
                      </strong>
                    ) : (
                      <span className="caption">已解析 {chunks.length} 段</span>
                    )}
                    <span className="compact" />
                    {!demo && (
                      <>
                        <button
                          className="row link"
                          onClick={() => file.current?.click()}
                        >
                          <Plus />
                          上传
                        </button>
                        {pasteButton}
                      </>
                    )}
                  </div>
                  <div
                    className="sourceCounts"
                    role="group"
                    aria-label="筛选预览段落"
                  >
                    {[
                      "全部",
                      ...groups,
                      ...(risks && session ? ["待核实"] : []),
                    ].map((name) => (
                      <button
                        key={name}
                        aria-pressed={filter === name}
                        onClick={() => switchFilter(name)}
                      >
                        {name} ·{" "}
                        {name === "全部"
                          ? chunks.length
                          : name === "待核实"
                            ? risks
                            : chunks.filter((x) => x.source === name)
                                .length}{" "}
                        段
                      </button>
                    ))}
                  </div>
                  {filter !== "全部" && (
                    <small className="caption">
                      仅筛选预览，预审仍包含全部材料。
                    </small>
                  )}
                  <div className="preview">
                    {chunks.map((x, i) =>
                      filter === "全部" ||
                      filter === x.source ||
                      (filter === "待核实" && x.risk) ? (
                        <div
                          key={i}
                          className={"segment " + (x.risk ? "flagged" : "")}
                        >
                          <div className="row spread">
                            <Source x={x} />
                            {!demo && (
                              <div className="row">
                                <button
                                  className="icon"
                                  aria-label={"编辑第" + (i + 1) + "段"}
                                  onClick={() => {
                                    revise(x.content);
                                    edit(i);
                                  }}
                                >
                                  <Pencil />
                                </button>
                                <button
                                  className="icon"
                                  aria-label={"移除第" + (i + 1) + "段"}
                                  onClick={() =>
                                    invalidate(chunks.filter((_, j) => i !== j))
                                  }
                                >
                                  <Trash2 />
                                </button>
                              </div>
                            )}
                          </div>
                          <Text text={x.content} />
                          {x.risk && (
                            <p className="risk">
                              <TriangleAlert />
                              {x.reason || "建议准备更具体的事实和证据。"}
                            </p>
                          )}
                        </div>
                      ) : null,
                    )}
                  </div>
                </>
              )}
              {demo && (
                <div className="caseRefs">
                  <span>案例来源</span>
                  <a
                    href="https://si1entt.github.io/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    学术履历
                  </a>
                  <a
                    href="https://dut-future-guide.github.io/stories/huluoming/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    推免自述
                  </a>
                  <a
                    href="https://aclanthology.org/2026.acl-long.1410.pdf"
                    target="_blank"
                    rel="noreferrer"
                  >
                    ACL 论文原文
                  </a>
                </div>
              )}
              <div className="privacy row">
                <ShieldCheck />
                {demo
                  ? "材料为公开履历与论文摘要，模拟问答和评分均与本人无关。"
                  : session
                    ? "预审已完成，开始模拟后计时。"
                    : "文件在本机解析。请核对数字与隐私，生成预审单时才会将选中的文字发送给外部模型。"}
              </div>
              <Notice msg={msg} />
              {!demo && msg && /模型|服务商/.test(msg) && (
                <div className="modelHelp">
                  <span>
                    材料已保留。检测只发送一条简短测试消息，会使用少量模型额度。
                  </span>
                  <div className="row spread">
                    <button
                      className="link"
                      disabled={testing}
                      onClick={testModel}
                    >
                      {testing ? "正在检测…" : "检测模型连接"}
                    </button>
                  </div>
                </div>
              )}
              {session && !demo && (
                <button className="link" onClick={() => check(true)}>
                  <Headphones />
                  面试前检查设备
                </button>
              )}
              {probe && (
                <span className="green" role="status">
                  {probe}
                </span>
              )}
              <button
                className="primary big"
                disabled={!!busy || testing}
                onClick={submit}
              >
                {busy ? (
                  <Loading label={busy} />
                ) : session ? (
                  <>
                    开始模拟面试
                    <ArrowRight />
                  </>
                ) : (
                  <>
                    <Sparkles />
                    生成材料预审单
                  </>
                )}
              </button>
            </fieldset>
          </div>
        </div>
      </main>
      {devices && <DeviceCheck close={() => check(false)} />}
      {details && current && (
        <Profile close={() => show(false)} school={current} sources={urls} />
      )}
      {editing >= 0 && (
        <Modal title="校对材料" close={() => edit(-1)}>
          <textarea
            rows={9}
            aria-label="编辑段落"
            value={revision}
            onChange={(e) => revise(e.target.value)}
            maxLength={400}
          />
          <button
            className="primary"
            disabled={!revision.trim()}
            onClick={() => {
              invalidate(
                chunks.map((x, i) =>
                  i === editing ? { ...x, content: revision.trim() } : x,
                ),
              );
              edit(-1);
            }}
          >
            保存修改
          </button>
        </Modal>
      )}
      {pending.length > 0 && (
        <Modal title="选取材料页码" close={() => selectPages([])}>
          <p>
            长文建议优先选取摘要、方法和核心实验。页码从文件第一页起算，留空表示全部。
          </p>
          {pending.map((f, i) => (
            <label key={i} className="pageChoice">
              {f.name}
              <small>
                已识别到第 {Math.max(...f.parts.map((x) => x.page))} 页，共{" "}
                {f.parts.length} 段
              </small>
              <input
                value={f.range}
                placeholder="例如 1, 4-5, 8"
                onChange={(e) =>
                  selectPages(
                    pending.map((v, j) =>
                      i === j ? { ...v, range: e.target.value } : v,
                    ),
                  )
                }
              />
            </label>
          ))}
          <span
            className={
              badPages || selected.length + chunks.length > 60 ? "red" : "green"
            }
            role="status"
          >
            {badPages
              ? "请检查页码范围，选取有文字的页面。"
              : "合计 " +
                (selected.length + chunks.length) +
                " / 60 段（含已有材料）"}
          </span>
          <button
            className="primary"
            disabled={
              badPages ||
              !selected.length ||
              selected.length + chunks.length > 60
            }
            onClick={() => {
              invalidate([...chunks, ...selected]);
              selectPages([]);
            }}
          >
            加入预览
          </button>
        </Modal>
      )}
      {kindPicker.length > 0 && (
        <Modal
          title="确认材料类型"
          close={() => {
            if (!busy) {
              selectFiles([]);
              setModalMsg("");
            }
          }}
        >
          {kindPicker.map((x, i) => (
            <Choices
              key={i}
              title={x.file.name}
              options={sources}
              value={x.source}
              change={(v) =>
                selectFiles(
                  kindPicker.map((y, j) => (i === j ? { ...y, source: v } : y)),
                )
              }
            />
          ))}
          <Notice msg={modalMsg} />
          <button
            className="primary big"
            disabled={!!busy}
            onClick={() => add(kindPicker.map((x) => x.file))}
          >
            {busy || "解析并预览"}
          </button>
        </Modal>
      )}
      {paste && (
        <Modal title="粘贴文本" close={() => !busy && setPaste(false)}>
          <Choices
            title="材料类型"
            options={sources}
            value={source}
            change={setSource}
          />
          <textarea
            aria-label="材料正文"
            autoFocus
            rows={9}
            placeholder="粘贴这份材料的文字内容…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={60000}
          />
          <Notice msg={modalMsg} />
          <button
            className="primary big"
            disabled={!text.trim() || !!busy}
            onClick={() => add()}
          >
            {busy || "添加材料"}
          </button>
        </Modal>
      )}
    </>
  );
}
