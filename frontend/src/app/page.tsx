"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DeviceCheck } from "@/Devices";
import { useExample } from "@/demoContext";
import { useState, useEffect } from "react";
import {
  Headphones,
  Speech,
  BookOpen,
  Languages,
  Target as TargetIcon,
  Flame,
  Feather,
  Scale,
  ArrowRight,
  ChevronRight,
  SlidersHorizontal,
  Shuffle,
  Check,
} from "lucide-react";
import { Header, Notice } from "@/ui";
import {
  useSchools,
  School,
  Profile,
  SelectBox,
  matching,
  exact,
  featured,
  SchoolCards,
} from "@/Schools";
import { Target } from "@/lib";

const modes = [
  {
    title: "温和",
    value: "温和启发",
    tip: "循序引导，适合初次练习",
    icon: Feather,
  },
  {
    title: "严谨",
    value: "学术严谨",
    tip: "注重逻辑，深入追问细节",
    icon: Scale,
  },
  {
    title: "高压",
    value: "高压挑刺",
    tip: "密集追问，锻炼临场应变",
    icon: Flame,
  },
];
const majors = [
  "计算机科学与技术",
  "人工智能",
  "电子信息",
  "金融学",
  "法学",
  "临床医学",
  "数学",
  "生物学",
  "教育学",
  "应用经济学",
  "机械工程",
  "软件工程",
];
const blank: Target = {
  school: "",
  major: "",
  persona: "学术严谨",
  kind: "夏令营",
  weakness: "",
  advisor: "",
};
export default function Home() {
  const demo = useExample();
  const router = useRouter();
  const [checkDevices, setCheckDevices] = useState(false);
  const { schools, sources, problem } = useSchools();
  const [target, set] = useState(demo?.session.target ?? blank),
    [message, warn] = useState(""),
    [school, open] = useState<School>(),
    [page, shuffle] = useState(0);
  const current = exact(schools, target.school);
  const popular = featured.flatMap((name) =>
    schools.filter((x) => x.name === name),
  );
  const cards = popular.length
    ? Array.from(
        { length: 4 },
        (_, i) => popular[(page * 4 + i) % popular.length],
      )
    : [];
  const subjects = Array.from(
    new Set([
      ...(current?.disciplines || []),
      ...(current?.featured || []),
      ...majors,
    ]),
  );
  const choices = subjects
    .filter((sub) => sub.includes(target.major.trim()))
    .sort((a, b) => Number(b === target.major) - Number(a === target.major))
    .slice(0, 9);
  useEffect(() => {
    if (demo) return;
    const params = new URLSearchParams(location.search);
    if (params.has("resume")) {
      location.replace("/materials" + location.search);
      return;
    }
    const draft =
      JSON.parse(sessionStorage.getItem("settings") || "null") || blank;
    if (params.has("select")) {
      draft.school = sessionStorage.getItem("selectedSchool") || draft.school;
      sessionStorage.removeItem("selectedSchool");
      history.replaceState(null, "", "/");
    }
    set(draft);
  }, []);
  function update(key: keyof Target, v: string) {
    if (demo) return;
    const next = { ...target, [key]: v };
    set(next);
    warn("");
    sessionStorage.setItem("settings", JSON.stringify(next));
  }
  function selectSchool(name: string) {
    update("school", name);
    open(undefined);
    requestAnimationFrame(() => document.getElementById("major")?.focus());
  }
  function proceed() {
    if (demo) return demo.go("materials");
    if (target.school.trim().length < 2) {
      warn("请选择或填写目标院校。");
      document.getElementById("school")?.focus();
      return;
    }
    if (!target.major.trim()) {
      warn("请填写报考方向。");
      document.getElementById("major")?.focus();
      return;
    }
    sessionStorage.setItem(
      "settings",
      JSON.stringify({
        ...target,
        school: current?.name || target.school.trim(),
        major: target.major.trim(),
      }),
    );
    router.push("/materials");
  }
  return (
    <>
      <Header />
      <main className="homepage">
        <div className="skyline" aria-hidden="true" />
        <section className="welcome">
          <h1>
            <span>AI</span> 保研模拟面试
          </h1>
          <p>一对一模拟复试，从你的自我介绍和材料出发</p>
        </section>
        <div className="homeWidth">
          <div className={demo ? "" : "reception"}>
            <form
              className="setup"
              onFocus={() => {
                if (!demo) router.prefetch("/materials");
              }}
              onSubmit={(e) => {
                e.preventDefault();
                proceed();
              }}
            >
              <div className="targets" inert={!!demo}>
                <SelectBox
                  school
                  label="目标院校"
                  value={target.school}
                  placeholder="搜索或输入目标院校"
                  change={(v) => update("school", v)}
                  options={
                    target.school
                      ? matching(schools, target.school).slice(0, 8)
                      : popular.slice(0, 7)
                  }
                  choose={selectSchool}
                />
                <SelectBox
                  label="报考方向"
                  value={target.major}
                  placeholder="输入专业或研究方向"
                  change={(v) => update("major", v)}
                  options={choices}
                  choose={(v) => update("major", v)}
                />
              </div>
              {current && (
                <button
                  type="button"
                  onClick={() => open(current)}
                  className="matched row"
                >
                  {current.name} · {current.city} {current.tags.join(" / ")}
                  <span>查看档案</span>
                  <ChevronRight />
                </button>
              )}
              {problem && (
                <Notice msg="院校库暂时不可用，可直接填写院校全名。" />
              )}
              <fieldset disabled={!!demo}>
                <legend>
                  <SlidersHorizontal />
                  面试强度
                </legend>
                <div className="modes">
                  {modes.map(({ icon: Icon, value, title, tip }) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={target.persona === value}
                      onClick={() => update("persona", value)}
                    >
                      <i>
                        <Icon />
                      </i>
                      <span>
                        <strong>{title}</strong>
                        <small>{tip}</small>
                      </span>
                      <b>{target.persona === value && <Check />}</b>
                    </button>
                  ))}
                </div>
              </fieldset>
              <Notice msg={message} />
              <button className="primary next" type="submit">
                下一步，准备面试材料
                <ArrowRight />
              </button>
            </form>
            {!demo && (
              <aside className="hostCard" aria-label="本场考官">
                <div>
                  <strong>陈教授</strong>
                  <span>AI 模拟考官</span>
                  <p>专业基础 · 学术英语 · 个性化追问</p>
                  <button onClick={() => setCheckDevices(true)}>
                    <Headphones />
                    面试前检查设备
                  </button>
                </div>
              </aside>
            )}
          </div>
          {demo ? (
            <div className="sampleEntry">
              公开学术履历与 ACL 论文改编 ·
              问答和评分为虚构演示，可从顶部跳转至任一环节。
            </div>
          ) : (
            <>
              <section className="trainLinks" aria-label="专项重练">
                <Link href="/practice" className="trainTitle">
                  <span>
                    <TargetIcon />
                    专项重练
                  </span>
                  <small>
                    全部练习与记录 <ChevronRight />
                  </small>
                </Link>
                {[
                  { name: "自我介绍", icon: Speech },
                  { name: "专业基础", icon: BookOpen },
                  { name: "英语表达", icon: Languages },
                  { name: "报考动机", icon: TargetIcon },
                ].map(({ name, icon: Icon }) => (
                  <Link
                    key={name}
                    href={"/practice?topic=" + encodeURIComponent(name)}
                    prefetch={false}
                  >
                    <i>
                      <Icon />
                    </i>
                    {name}
                    <ChevronRight />
                  </Link>
                ))}
              </section>
              <section className="popular">
                <div className="row spread">
                  <h2>热门院校</h2>
                  <div className="row">
                    <button className="row" onClick={() => shuffle(page + 1)}>
                      <Shuffle />
                      换一批
                    </button>
                    <i className="divider" />
                    <Link className="row" href="/schools">
                      全部院校
                      <ChevronRight />
                    </Link>
                  </div>
                </div>
                <SchoolCards schools={cards} select={open} />
              </section>
            </>
          )}
        </div>
      </main>
      {checkDevices && <DeviceCheck close={() => setCheckDevices(false)} />}
      {school && (
        <Profile
          school={school}
          sources={sources}
          choose={demo ? undefined : (s) => selectSchool(s.name)}
          close={() => open(undefined)}
        />
      )}
    </>
  );
}
