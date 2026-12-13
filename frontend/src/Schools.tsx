"use client";
import { useRouter } from "next/navigation";
import { useExample } from "@/demoContext";
import { useState, useEffect, useRef } from "react";
import {
  Landmark,
  MapPin,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  Search,
  ExternalLink,
  BookOpen,
  Check,
} from "lucide-react";
import { api, error } from "./lib";
import extraSeals from "./badges.json";
import { Modal, Notice, Header, Loading } from "./ui";

export type School = {
  name: string;
  city: string;
  province: string;
  authority: string;
  tags: string[];
  disciplines: string[];
  featured: string[];
  aliases: string[];
  search: string[];
  notices: { year: number; description: string; unit: string; url: string }[];
};
type Catalog = { schools: School[]; sources: Record<string, string> };
const seals: Record<string, string> = {
  清华大学: "thu",
  北京大学: "pku",
  复旦大学: "fdu",
  上海交通大学: "sjtu",
  浙江大学: "zju",
  南京大学: "nju",
  中国人民大学: "ruc",
  中山大学: "sysu",
  哈尔滨工业大学: "hit",
  中国科学院大学: "ucas",
  同济大学: "tongji",
  武汉大学: "whu",
  华中科技大学: "hust",
  四川大学: "scu",
  西安交通大学: "xjtu",
};
export const featured = Object.keys(seals);
// The public catalog has no account data. Share its in-flight request across routes.
let cachedCatalog: Catalog | undefined;
let pendingCatalog: Promise<Catalog> | undefined;
function loadCatalog() {
  return (pendingCatalog ??= api<Catalog>("schools")
    .then((data) => (cachedCatalog = data))
    .finally(() => {
      pendingCatalog = undefined;
    }));
}
export function useSchools() {
  const demo = useExample();
  const [catalog, set] = useState<Catalog>(
      cachedCatalog ?? { schools: [], sources: {} },
    ),
    [problem, warn] = useState("");
  useEffect(() => {
    if (demo) return;
    if (cachedCatalog) {
      set(cachedCatalog);
      return;
    }
    loadCatalog()
      .then(set)
      .catch((e) => warn(error(e)));
  }, [demo]);
  return { ...(demo?.catalog ?? catalog), problem };
}
export function badge(s: string) {
  const file = seals[s]
    ? seals[s] +
      (["thu", "pku", "fdu", "sjtu"].includes(seals[s]) ? ".webp" : ".svg")
    : (extraSeals as Record<string, string>)[s];
  return file ? (
    <img
      loading="lazy"
      decoding="async"
      width="50"
      height="50"
      className="seal"
      alt=""
      src={"/badges/" + file}
    />
  ) : (
    <i className="seal">
      <Landmark />
    </i>
  );
}
export function tags(s: School) {
  return (
    <span className="insignia">
      {s.tags.length ? (
        s.tags.map((t) => <em key={t}>{t}</em>)
      ) : (
        <em>{s.city}</em>
      )}
    </span>
  );
}
const clean = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/\s/g, "")
    .replaceAll("(", "（")
    .replaceAll(")", "）");
export function exact(list: School[], q: string) {
  if (!q.trim()) return;
  const value = clean(q);
  const match = list.find((s) => s.name === value);
  if (match) return match;
  const options = list.filter((s) =>
    s.aliases.concat(s.search).some((a) => clean(a) === value),
  );
  return options.length === 1 ? options[0] : undefined;
}
export function matching(list: School[], q: string) {
  const words = q
    .toLowerCase()
    .trim()
    .split(/[，,\s]+/)
    .filter(Boolean);
  if (!q.trim()) return list;
  const needle = clean(q);
  const rank = (s: School) => {
    const names = [s.name, ...s.aliases, ...s.search].map(clean);
    if (names.includes(needle)) return 0;
    if (names.some((x) => x.includes(needle))) return 1;
    const line = [
      ...names,
      s.city,
      s.province,
      ...s.tags,
      ...s.disciplines,
      ...s.featured,
    ].join(" ");
    return words.length && words.every((x) => line.includes(x)) ? 2 : 3;
  };
  return list
    .map((s) => ({ s, r: rank(s) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.s);
}
export function SelectBox({
  school = false,
  value,
  label,
  placeholder,
  change,
  options,
  choose,
}: {
  school?: boolean;
  value: string;
  label: string;
  placeholder: string;
  change: (x: string) => void;
  options: (School | string)[];
  choose: (x: string) => void;
}) {
  const [open, show] = useState(false),
    [cursor, point] = useState(-1);
  const field = useRef<HTMLInputElement>(null);
  const id = school ? "school" : "major";
  const name = (v: School | string) => (typeof v === "string" ? v : v.name);
  const manual =
    value.trim().length >= 2 &&
    !options.some((x) => name(x) === value.trim()) &&
    (!school ||
      !exact(
        options.filter((x) => typeof x !== "string"),
        value,
      ));
  const items = manual ? [...options, value.trim()] : options;
  function pick(v: School | string) {
    choose(name(v));
    show(false);
    point(-1);
    field.current?.blur();
  }
  useEffect(() => {
    if (open && cursor >= 0)
      document
        .getElementById(id + "-" + cursor)
        ?.scrollIntoView({ block: "nearest" });
  }, [cursor, open, id]);
  return (
    <div
      className="picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          show(false);
          point(-1);
        }
      }}
    >
      <label htmlFor={id}>
        {school ? <Landmark /> : <BookOpen />}
        {label}
      </label>
      <div className="inputBox">
        <input
          id={id}
          ref={field}
          value={value}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={id + "List"}
          aria-activedescendant={cursor < 0 ? undefined : id + "-" + cursor}
          placeholder={placeholder}
          maxLength={80}
          onFocus={() => show(true)}
          onClick={() => show(true)}
          onChange={(e) => {
            change(e.target.value);
            point(-1);
            show(true);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") {
              show(false);
              return;
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              show(true);
              point(
                (cursor + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
                  Math.max(1, items.length),
              );
            }
            if (e.key === "Enter" && open && items.length) {
              e.preventDefault();
              pick(items[cursor >= 0 ? cursor : 0]);
            }
          }}
        />
        <button
          type="button"
          aria-label={"展开" + label}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (open) {
              show(false);
              field.current?.blur();
            } else {
              field.current?.focus();
              show(true);
            }
          }}
        >
          <ChevronDown />
        </button>
      </div>
      {open && (
        <div className="suggestions" id={id + "List"} role="listbox">
          <small>
            {value.trim()
              ? options.length
                ? "匹配结果"
                : "未找到匹配项"
              : school
                ? "常用院校"
                : "推荐方向"}
          </small>
          {items.map((x, i) => (
            <button
              key={name(x)}
              id={id + "-" + i}
              role="option"
              aria-selected={i === cursor}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(x)}
            >
              {typeof x === "string" ? (
                manual && i === items.length - 1 ? (
                  <span>
                    使用自填{school ? "院校" : "方向"}「{x}」
                  </span>
                ) : (
                  x
                )
              ) : (
                <>
                  {badge(x.name)}
                  <span>{x.name}</span>
                  <small>{x.city}</small>
                </>
              )}
              {value === name(x) && <Check />}
            </button>
          ))}
          {!items.length && <p>输入完整名称即可自填</p>}
        </div>
      )}
    </div>
  );
}
export function Profile({
  school: s,
  close,
  choose,
  sources,
}: {
  school: School;
  close: () => void;
  choose?: (s: School) => void;
  sources: Catalog["sources"];
}) {
  return (
    <Modal title="院校档案" close={close} drawer>
      <div className="profileBody">
        <div className="schoolHeading row">
          {badge(s.name)}
          <div>
            <h2>{s.name}</h2>
            {tags(s)}
          </div>
        </div>
        <div className="schoolFacts">
          <div>
            <small>所在地</small>
            {s.province === s.city ? s.city : s.province + " · " + s.city}
          </div>
          <div>
            <small>主管单位</small>
            {s.authority}
          </div>
        </div>
        {s.disciplines.length > 0 && (
          <div>
            <h3>第二轮“双一流”建设学科</h3>
            <p className="subjectList">{s.disciplines.join("、")}</p>
          </div>
        )}
        {s.featured.length > 0 && (
          <div>
            <h3>优势学科参考</h3>
            <p className="subjectList">{s.featured.join("、")}</p>
            <small>
              按第四轮学科评估，列出 A 类或该校当轮公开的最高档学科。
            </small>
          </div>
        )}
        <div>
          <h3>推免申请参考</h3>
          {s.notices.map((n) => (
            <article key={n.url} className="unitInfo">
              <a className="row" target="_blank" rel="noreferrer" href={n.url}>
                {n.year} 年 · {n.unit}
                <ExternalLink />
              </a>
              <p>{n.description}</p>
            </article>
          ))}
          <p className="subjectList">
            {!s.notices.length && "暂未收录本校院系细则。"}
            请核对当年报考院系的接收专业、推免资格、外语要求和申请时间。学科信息不代表当年招生范围。
          </p>
        </div>
        <details className="refs">
          <summary>
            资料来源
            <ChevronDown />
          </summary>
          {Object.entries({
            list: "教育部 · 2026 全国高校名单",
            double: "教育部 · 第二轮“双一流”建设名单",
            four: "全国第四轮学科评估结果",
            p985: "原 985 工程高校名单",
            p211: "原 211 工程高校名单",
            c9: "九校联盟成员",
          }).map(([id, title]) => (
            <a target="_blank" rel="noreferrer" key={id} href={sources[id]}>
              {title}
              <ExternalLink />
            </a>
          ))}
        </details>
      </div>
      {choose && (
        <button className="primary big selectSchool" onClick={() => choose(s)}>
          选择这所院校
          <ArrowRight />
        </button>
      )}
    </Modal>
  );
}
export function SchoolCards({
  schools,
  select,
}: {
  schools: School[];
  select: (s: School) => void;
}) {
  return (
    <div className="schoolCards">
      {schools.map((s) => (
        <button key={s.name} className="schoolCard" onClick={() => select(s)}>
          {badge(s.name)}
          <span className="schoolText">
            <strong>{s.name}</strong>
            <span>
              <MapPin />
              {s.city.replace(/市$/, "")}
              <i />{" "}
              {s.tags.includes("985")
                ? "985"
                : s.tags.includes("211")
                  ? "211"
                  : s.tags.includes("双一流")
                    ? "双一流"
                    : s.featured[0]}
            </span>
            <small className="catalogSubjects">
              {(s.disciplines.length ? s.disciplines : s.featured)
                .slice(0, 3)
                .join(" · ")}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </div>
  );
}
export function SchoolLibrary() {
  const router = useRouter();
  const { schools, sources, problem } = useSchools();
  const [q, write] = useState(""),
    [area, locate] = useState(""),
    [tag, filter] = useState(""),
    [limit, more] = useState(24),
    [selected, show] = useState<School>();
  const list = matching(
    schools.filter(
      (x) => (!area || area === x.province) && (!tag || x.tags.includes(tag)),
    ),
    q,
  );
  function choose(name: string) {
    sessionStorage.setItem("selectedSchool", name);
    router.push("/?select=1");
  }
  return (
    <>
      <Header directory />
      <main className="wrap content library">
        <div>
          <h1>院校库</h1>
          <p>查看院校背景、优势学科和已收录的院系推免通知。</p>
        </div>
        <div className="catalogSearch">
          <div>
            <Search />
            <input
              aria-label="搜索院校"
              placeholder="搜索校名、简称、城市或学科"
              value={q}
              maxLength={80}
              onChange={(e) => {
                write(e.target.value);
                more(24);
              }}
            />
          </div>
          <select
            aria-label="选择地区"
            value={area}
            onChange={(e) => {
              locate(e.target.value);
              more(24);
            }}
          >
            <option value="">全部地区</option>
            {Array.from(new Set(schools.map((x) => x.province))).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <select
            aria-label="院校标签"
            value={tag}
            onChange={(e) => {
              filter(e.target.value);
              more(24);
            }}
          >
            <option value="">所有院校</option>
            {["双一流", "985", "211", "C9"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <Notice msg={problem} />
        {!schools.length && !problem ? (
          <Loading />
        ) : (
          <>
            <div className="row spread">
              <span className="caption">共 {list.length} 所院校</span>
              {q.trim().length > 1 && !exact(schools, q) && (
                <button className="link" onClick={() => choose(q.trim())}>
                  使用自填院校
                  <ArrowRight />
                </button>
              )}
            </div>
            <SchoolCards schools={list.slice(0, limit)} select={show} />
            {!list.length && <p>换个关键词试试，或直接使用自己填写的学校。</p>}
            {list.length > limit && (
              <button
                className="secondary self-center"
                onClick={() => more(limit + 24)}
              >
                加载更多
                <ChevronDown />
              </button>
            )}
          </>
        )}
        {selected && (
          <Profile
            school={selected}
            sources={sources}
            close={() => show(undefined)}
            choose={(s) => choose(s.name)}
          />
        )}
      </main>
    </>
  );
}
