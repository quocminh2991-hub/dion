import { execFile } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { RUNNER_PY } from "./runner-src";

export const LANGS = {
  python: { label: "Python 3", ext: ["py"] },
  js: { label: "JavaScript (Node)", ext: ["js", "mjs"] },
  c: { label: "C (gcc)", ext: ["c"] },
  cpp: { label: "C++17 (g++)", ext: ["cpp", "cc", "cxx"] },
  java: { label: "Java (class Main)", ext: ["java"] },
} as const;
export type Lang = keyof typeof LANGS;
export const isLang = (x: any): x is Lang => typeof x === "string" && x in LANGS;

export type JudgeTest = { input: string; expected: string; is_sample: boolean };
export type TestResult = { v: string; t: number; out?: string; err?: string; note?: string };
export type JudgeResult = {
  verdict: "AC" | "WA" | "TLE" | "RE" | "CE" | "SE";
  passed: number;
  total: number;
  compile_log?: string;
  tests: TestResult[];
};

function parseRunner(stdout: string, total: number): JudgeResult {
  const i = stdout.lastIndexOf("@@RESULT@@");
  if (i < 0) throw new Error("Bộ chấm không trả kết quả: " + stdout.slice(-300));
  const r = JSON.parse(stdout.slice(i + 10).trim());
  if (!r.compile_ok) {
    return { verdict: "CE", passed: 0, total, compile_log: r.compile_log, tests: [] };
  }
  const tests: TestResult[] = r.tests;
  const passed = tests.filter((t) => t.v === "AC").length;
  const firstBad = tests.find((t) => t.v !== "AC");
  return { verdict: (firstBad ? firstBad.v : "AC") as JudgeResult["verdict"], passed, total, tests };
}

async function judgeLocal(job: any, total: number): Promise<JudgeResult> {
  // CHỈ để dev/test trên máy của bạn. KHÔNG bật trên server thật: chạy code lạ không cách ly.
  const dir = await mkdtemp(path.join(tmpdir(), "judge-"));
  try {
    await writeFile(path.join(dir, "runner.py"), RUNNER_PY);
    await writeFile(path.join(dir, "job.json"), JSON.stringify(job));
    const stdout = await new Promise<string>((res, rej) =>
      execFile("python3", [path.join(dir, "runner.py"), dir], { timeout: 150_000, maxBuffer: 20e6 }, (e, so, se) =>
        e ? rej(new Error(String(se || e.message).slice(0, 500))) : res(so)
      )
    );
    return parseRunner(stdout, total);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function judgeSandbox(job: any, total: number): Promise<JudgeResult> {
  const { Sandbox } = (await import("@vercel/sandbox")) as any;
  const snap = process.env.SANDBOX_SNAPSHOT_ID;
  const sb = await Sandbox.create({
    ...(snap ? { source: { type: "snapshot", snapshotId: snap } } : {}),
    timeout: 3 * 60 * 1000,
    persistent: false,
    networkPolicy: "deny-all", // code học viên không được ra Internet
    resources: { vcpus: 2 },
  });
  try {
    const dir = "/tmp/judge";
    await sb.runCommand("mkdir", ["-p", dir]);
    await sb.writeFiles([
      { path: `${dir}/runner.py`, content: Buffer.from(RUNNER_PY) },
      { path: `${dir}/job.json`, content: Buffer.from(JSON.stringify(job)) },
    ]);
    const r = await sb.runCommand({ cmd: "python3", args: [`${dir}/runner.py`, dir], cwd: dir });
    const so = await r.stdout();
    if (r.exitCode !== 0 && !so.includes("@@RESULT@@")) {
      throw new Error("Runner lỗi: " + (await r.stderr()).slice(-300));
    }
    return parseRunner(so, total);
  } finally {
    await sb.stop().catch(() => {});
  }
}

export async function judge(opts: {
  language: Lang;
  code: string;
  tests: JudgeTest[];
  timeLimitMs: number;
}): Promise<JudgeResult> {
  const job = {
    language: opts.language,
    code: opts.code,
    time_limit_ms: opts.timeLimitMs,
    tests: opts.tests.map((t) => ({ input: t.input, expected: t.expected, sample: t.is_sample })),
  };
  const total = opts.tests.length;
  const mode = process.env.JUDGE_MODE || (process.env.VERCEL ? "sandbox" : "local");
  if (mode === "local" && process.env.VERCEL) {
    throw new Error("JUDGE_MODE=local không được dùng trên Vercel.");
  }
  return mode === "local" ? judgeLocal(job, total) : judgeSandbox(job, total);
}
