import "./globals.css";
import "./site.css";
import "./panel.css";
import "./studio.css";
export const metadata = {
  title: "研面 AI · 保研模拟面试",
  description: "从材料预审到逐题复盘的保研复试练习工作台",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
