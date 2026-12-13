export const phases = [
  "自我介绍",
  "专业基础",
  "英语抽测",
  "专业深挖",
  "研究规划",
];
export const layers = ["", "事实与贡献", "方法选型", "边界与反思"];
export type Target = {
  school: string;
  minutes?: string;
  tier?: string;
  major: string;
  kind: string;
  advisor: string;
  weakness: string;
  persona: string;
};
export type Chunk = {
  id?: string;
  source: string;
  title: string;
  content: string;
  page: number;
  risk?: boolean;
  reason?: string;
};
export type State = {
  phase: number;
  layer: number;
  role: string;
  anchor: string | null;
  bluff: number;
  honest: number;
  action: string;
};
export type Crit = {
  quality: "solid" | "vague" | "honest_limit" | "bluffing";
  critique_note: string;
  evidence_gap: string;
};
export type Turn = Pick<State, "phase" | "layer" | "role" | "anchor"> & {
  id: string;
  question: string;
  answer: string | null;
  created: number;
  critique?: Crit;
};
export type Session = {
  id: string;
  status: string;
  created: number;
  started: number;
  ended: number;
  now: number;
  target: Target;
  chunks: Chunk[];
  turns: Turn[];
  state: State;
  closing: string;
};
export type Meta = { state: State; critique: Crit };
export type Report = {
  practice_plan?: { turn_index: number; task: string; criterion: string }[];
  scores: Record<string, number>;
  material_summary?: string;
  advisor_truth_summary: string;
  turn_diagnostics: {
    turn_index: number;
    tag: string;
    topic?: string;
    assessment?: string;
    checkpoints?: string[];
    short_verdict: string;
    original_answer_excerpt: string;
    star_l_rewrite: string;
  }[];
  resume_fixes: {
    chunk_id: string;
    issue: string;
    rewrite_suggestion: string;
  }[];
};
export function error(e: unknown) {
  return e instanceof Error && !(e instanceof TypeError)
    ? e.message
    : "连接失败，请检查本机服务后重试。";
}
export function clock(n: number) {
  n = Math.max(0, Math.floor(n));
  return [Math.floor(n / 60), n % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
async function request(path: string, body?: unknown, method?: string) {
  const form = body instanceof FormData;
  const res = await fetch("/api/" + path, {
    cache: "no-store",
    method: method || (body ? "POST" : "GET"),
    headers: form || !body ? {} : { "Content-Type": "application/json" },
    body: form ? body : JSON.stringify(body),
  });
  if (!res.ok)
    throw new Error(
      (await res.json().catch(() => null))?.detail ||
        "请求未完成，请检查服务后重试。",
    );
  return res;
}
export async function api<T>(
  path: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  return (await request(path, body, method)).json();
}
export async function stream(
  body: unknown,
  onMeta: (v: Meta) => void,
  onText: (v: string) => void,
): Promise<Session> {
  let question = "";
  return readEvents<Session>("interview/turn", body, (kind, data) => {
    if (kind === "meta") onMeta(data as Meta);
    if (kind === "token") onText((question += (data as { text: string }).text));
  });
}
export type PrepProgress = {
  stage: "verify" | "reading" | "planning" | "saving";
  completed: number;
  total: number;
};
export function prepare(body: unknown, update: (p: PrepProgress) => void) {
  return readEvents<{ id: string; chunks: Chunk[] }>(
    "precheck/stream",
    body,
    (kind, data) => {
      if (kind === "progress") update(data as PrepProgress);
    },
  );
}
async function readEvents<T>(
  path: string,
  body: unknown,
  onEvent: (kind: string, data: unknown) => void,
): Promise<T> {
  const res = await request(path, body);
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done)
      throw new Error(
        path === "precheck/stream"
          ? "连接中断，材料已保留。请先到面试记录确认预审是否完成，再决定是否重试。"
          : "连接中断，回答已保留，请重试。",
      );
    buffer += value;
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop()!;
    for (const ev of events) {
      const lines = ev.split(/\r?\n/);
      const kind = lines
        .find((s) => s.startsWith("event:"))
        ?.slice(6)
        .trim();
      if (!kind) continue;
      const data = JSON.parse(
        lines
          .filter((s) => s.startsWith("data:"))
          .map((s) => s.slice(5))
          .join("\n"),
      );
      onEvent(kind, data);
      if (kind === "error") throw new Error(data.message);
      if (kind === "done") return data;
    }
  }
}
