// Runs component tests from a temporary plugin root so host packages resolve outside it.
import { spawn } from "node:child_process";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const stage = await mkdtemp(join(tmpdir(), "question-notifications-page-"));

try {
  await cp(ROOT, stage, {
    recursive: true,
    filter: (path) =>
      !/^(node_modules|\.git|tests)(\/|$)/.test(path.slice(ROOT.length)),
  });
  await symlink(join(ROOT, "node_modules"), join(stage, "node_modules"), "dir");
  const code = await new Promise<number>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        "--disable-warning=ExperimentalWarning",
        "--import",
        "./test/os-user.ts",
        "--import",
        "@earendil-works/pi-roam/v1/testing/register",
        "--test",
        "--test-timeout=120000",
        "--test-force-exit",
        "test/*.test.tsx",
      ],
      { cwd: stage, env: process.env, stdio: "inherit" },
    );
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (signal !== null) {
        reject(new Error(`Component tests ended on ${signal}`));
      } else {
        resolve(code ?? 1);
      }
    });
  });
  if (code !== 0) {
    process.exitCode = code;
  }
} finally {
  await rm(stage, { recursive: true, force: true });
}
