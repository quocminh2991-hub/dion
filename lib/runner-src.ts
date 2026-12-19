// Script Python chạy BÊN TRONG sandbox: biên dịch (nếu cần) rồi chạy từng test, in ra một dòng JSON.
// Dùng String.raw để giữ nguyên dấu \ trong Python.
export const RUNNER_PY = String.raw`
import json, os, sys, subprocess, time, signal, shutil

D = sys.argv[1]
job = json.load(open(os.path.join(D, "job.json"), encoding="utf-8"))
lang = job["language"]
tl = job["time_limit_ms"] / 1000.0
W = os.path.join(D, "work")
os.makedirs(W, exist_ok=True)

FILES = {"python": "main.py", "js": "main.js", "c": "main.c", "cpp": "main.cpp", "java": "Main.java"}
src = FILES[lang]
with open(os.path.join(W, src), "w", encoding="utf-8") as f:
    f.write(job["code"])

COMPILE = {
    "c": ["gcc", "-O2", "-std=c11", "-o", "main", "main.c", "-lm"],
    "cpp": ["g++", "-O2", "-std=c++17", "-o", "main", "main.cpp"],
    "java": ["javac", "-encoding", "UTF-8", "Main.java"],
}
RUN = {
    "python": ["python3", "main.py"],
    "js": ["node", "--max-old-space-size=256", "main.js"],
    "c": ["./main"],
    "cpp": ["./main"],
    "java": ["java", "-Xmx256m", "-Xss64m", "-XX:+UseSerialGC", "Main"],
}

def out(obj):
    sys.stdout.write("\n@@RESULT@@" + json.dumps(obj) + "\n")
    sys.stdout.flush()

def need(tool):
    return shutil.which(tool) is not None

result = {"compile_ok": True, "compile_log": "", "tests": []}

if lang in COMPILE:
    tool = COMPILE[lang][0]
    if not need(tool):
        result["compile_ok"] = False
        result["compile_log"] = "Máy chấm chưa cài " + tool + ". Hãy tạo snapshot có JDK/gcc (xem README)."
        out(result); sys.exit(0)
    try:
        p = subprocess.run(COMPILE[lang], cwd=W, capture_output=True, timeout=60)
        if p.returncode != 0:
            result["compile_ok"] = False
            result["compile_log"] = (p.stderr + p.stdout).decode("utf-8", "replace")[:3000]
            out(result); sys.exit(0)
    except subprocess.TimeoutExpired:
        result["compile_ok"] = False
        result["compile_log"] = "Biên dịch quá thời gian (60s)."
        out(result); sys.exit(0)
else:
    tool = RUN[lang][0]
    if not need(tool):
        result["compile_ok"] = False
        result["compile_log"] = "Máy chấm chưa cài " + tool + "."
        out(result); sys.exit(0)

def limits():
    import resource
    os.setsid()
    resource.setrlimit(resource.RLIMIT_FSIZE, (16 * 1024 * 1024, 16 * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    if lang in ("c", "cpp", "python"):
        resource.setrlimit(resource.RLIMIT_AS, (768 * 1024 * 1024, 768 * 1024 * 1024))

grace = 1.0 if lang == "java" else 0.0
budget_end = time.time() + 50
for i, t in enumerate(job["tests"]):
    if time.time() > budget_end:
        result["tests"].append({"v": "TLE", "t": 0, "note": "Hết ngân sách thời gian chấm"})
        continue
    inp = os.path.join(W, "in.txt")
    outp = os.path.join(W, "out.txt")
    errp = os.path.join(W, "err.txt")
    with open(inp, "w", encoding="utf-8", newline="") as f:
        f.write(t["input"])
    v, el = "AC", 0
    t0 = time.time()
    with open(inp, "rb") as fi, open(outp, "wb") as fo, open(errp, "wb") as fe:
        p = subprocess.Popen(RUN[lang], cwd=W, stdin=fi, stdout=fo, stderr=fe, preexec_fn=limits)
        try:
            p.wait(timeout=tl + grace)
            el = int((time.time() - t0) * 1000)
            if p.returncode != 0:
                v = "RE"
        except subprocess.TimeoutExpired:
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except Exception:
                p.kill()
            p.wait()
            el = int((time.time() - t0) * 1000)
            v = "TLE"
    got = open(outp, "rb").read(2_000_000).decode("utf-8", "replace")
    err = open(errp, "rb").read(2000).decode("utf-8", "replace")
    if v == "AC" and got.split() != t["expected"].split():
        v = "WA"
    r = {"v": v, "t": el}
    if t.get("sample"):
        r["out"] = got[:500]
        r["err"] = err[:500]
    elif v == "RE":
        r["err"] = err[:200]
    result["tests"].append(r)

out(result)
`;
