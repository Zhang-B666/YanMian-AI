export function examiner(_role?: string) {
  return { name: "陈教授", field: "AI 模拟考官" };
}
export function Portrait(_props: { role: string }) {
  return <span className="profFace" aria-hidden="true" />;
}
