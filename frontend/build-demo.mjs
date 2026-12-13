import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, copyFileSync } from "node:fs";
const local =
  process.platform === "win32"
    ? "../.venv/Scripts/python.exe"
    : "../.venv/bin/python";
const result = spawnSync(
  existsSync(local) ? local : "python",
  ["../backend/demo_fixture.py"],
  { stdio: "inherit", env: { ...process.env, PYTHONUTF8: "1" } },
);
if (result.status !== 0)
  throw new Error(
    "Demo flow failed. Check backend/demo_fixture.py before publishing.",
  );
mkdirSync("preview/public/badges", { recursive: true });
for (const name of [
  "examiner.webp",
  "host.webp",
  "lakeside.svg",
  "campus.webp",
  "recorder.js",
  "badges/fdu.webp",
]) {
  copyFileSync("public/" + name, "preview/public/" + name);
}
