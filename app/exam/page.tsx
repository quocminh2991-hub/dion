"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, mmss } from "@/lib/client";

const EXT: Record<string, string> = { py: "python", js: "js", mjs: "js", c: "c", cpp: "cpp", cc: "cpp", cxx: "cpp", java: "java" };
const LABEL: Record<string, string> = { python: "Python 3", js: "JavaScript (Node)", c: "C", cpp: "C++17", java: "Java (class Main)" };
const VERDICT: Record<string, string> = { AC: "Đúng hết", WA: "Sai đáp án", TLE: "Quá thời gian", RE: "Lỗi khi chạy", CE: "Lỗi biên dịch", SE: "Lỗi máy chấm", PENDING: "Đang chấm" };

export default function Student() {
  const [me, setMe] = useState<any>(null);
  const [exam, setExam] = useState<any>(null);
  const [loaded, setLoaded] = useState(false);
  const [offset, setOffset] = useState(0); // lệch giữa đồng hồ server và máy học viên
  const [now, setNow] = useState(Date.now());
  const [subs, setSubs] = useState<any[]>([]);
  const [pi, setPi] = useState(0);
  const [file, setFile] = useState<{ name: string; code: string; lang: string } | null>(null);
  const [lang, setLang] = useState("python");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const loadExam = useCallback(async () => {
    try {
      const r = await api("/api/exam/current");
      setExam(r.exam); setOffset(new Date(r.now).getTime() - Date.now()); setLoaded(true);
    } catch {}
  }, []);
  const loadSubs = useCallback(() => api("/api/submissions").then((r) => setSubs(r.submissions)).catch(() => {}), []);

  useEffect(() => {
    api("/api/me").then((r) => { if (!r.user || r.user.role !== "student") location.href = "/"; else setMe(r.user); });
  }, []);
  useEffect(() => {
    if (!me) return;
    loadExam(); loadSubs();
    const t = setInterval(loadExam, 5000); // chờ giám thị đẩy đề
    return () => clearInterval(t);
  }, [me, loadExam, loadSubs]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  useEffect(() => { setRes(null); setErr(""); setFile(null); if (fileRef.current) fileRef.current.value = ""; }, [pi, exam?.id]);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setErr(""); setRes(null);
    if (!f) return setFile(null);
    if (f.size > 100_000) { setErr("File quá lớn (tối đa 100 KB)"); return setFile(null); }
    const ext = f.name.split(".").pop()?.toLowerCase() || "";
    const r = new FileReader();
    r.onload = () => {
      const l = EXT[ext];
      setFile({ name: f.name, code: String(r.result), lang: l || lang });
      if (l) setLang(l);
    };
    r.readAsText(f);
  }

  async function submit() {
    if (!file) return;
    setBusy(true); setErr(""); setRes(null);
    try {
      const r = await api("/api/submit", "POST", { problem_id: exam.problems[pi].id, language: lang, code: file.code });
      setRes(r); loadSubs();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }

  if (!me) return null;
  const header = (
    <div className="top">
      <span className="brand">CodeExam</span>
      <span className="mut">{me.full_name || me.username} ({me.username})</span>
      <span className="sp" />
      {exam && <Timer end={new Date(exam.ends_at).getTime()} now={now + offset} />}
      <button className="sec" onClick={async () => { await api("/api/auth/logout", "POST"); location.href = "/"; }}>Đăng xuất</button>
    </div>
  );

  if (!loaded || !exam)
    return (
      <>
        {header}
        <div className="wrap"><div className="card" style={{ textAlign: "center", padding: 48 }}>
          <h2>{loaded ? "Chưa có đề thi" : "Đang tải..."}</h2>
          <p className="mut">Khi giám thị đẩy đề, đề sẽ tự hiện ở đây — không cần tải lại trang.</p>
        </div></div>
      </>
    );

  const left = new Date(exam.ends_at).getTime() - (now + offset);
  const over = left <= 0;
  const p = exam.problems[pi];
  const best = (pid: number) => subs.filter((s) => s.problem_id === pid && s.verdict !== "PENDING").reduce((m, s) => Math.max(m, s.score), -1);
  const mine = subs.filter((s) => s.problem_id === p.id);
  const total = exam.problems.reduce((a: number, q: any) => a + Math.max(0, best(q.id)), 0);
  const maxTotal = exam.problems.reduce((a: number, q: any) => a + q.points, 0);

  return (
    <>
      {header}
      <div className="wrap">
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{exam.title}</h2><span style={{ flex: 1 }} />
          <span>Điểm hiện tại: <b className="okc">{total}</b> / {maxTotal}</span>
        </div>
        <div className="tabs">
          {exam.problems.map((q: any, i: number) => {
            const b = best(q.id);
            return <div key={q.id} className={"tab " + (pi === i ? "on" : "")} onClick={() => setPi(i)}>{q.title}{b >= 0 && <span style={{ marginLeft: 8 }} className={b === q.points ? "okc" : ""}>{b}/{q.points}</span>}</div>;
          })}
        </div>

        <div className="grid2" style={{ alignItems: "start" }}>
          <div className="card">
            <h2>{p.title}</h2>
            <p className="mut">Giới hạn {p.time_limit_ms} ms / test · {p.points} điểm · {p.test_count} test case</p>
            <div className="stmt">{p.statement}</div>
            {p.tests.map((t: any, i: number) => (
              <div key={i}>
                <h3 style={{ marginTop: 14 }}>Ví dụ {i + 1}</h3>
                <div className="grid2"><div><div className="mut">Input</div><pre>{t.input}</pre></div><div><div className="mut">Output</div><pre>{t.expected}</pre></div></div>
              </div>
            ))}
          </div>

          <div>
            <div className="card">
              <h2>Nộp bài</h2>
              <label>Bấm Browse để chọn file bài làm (.py .js .c .cpp .java)</label>
              <input ref={fileRef} type="file" accept=".py,.js,.mjs,.c,.cpp,.cc,.cxx,.java,.txt" onChange={onFile} />
              <label>Ngôn ngữ</label>
              <select value={lang} onChange={(e) => setLang(e.target.value)}>
                {Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              {lang === "java" && <p className="mut">Java: class public phải tên <code>Main</code>.</p>}
              {file && <><label>Xem trước: {file.name}</label><pre>{file.code}</pre></>}
              {err && <p className="err">{err}</p>}
              <p><button disabled={!file || busy || over} onClick={submit}>{busy ? "Đang chấm..." : over ? "Hết giờ" : "Nộp bài và chấm"}</button></p>
              {busy && <p className="mut">Đang chấm trên máy chủ, thường 3–15 giây. Đừng đóng trang.</p>}
            </div>

            {res && <Result r={res} />}

            <div className="card">
              <h2>Lịch sử nộp bài này</h2>
              <table>
                <thead><tr><th>#</th><th>Kết quả</th><th>Test đúng</th><th>Điểm</th></tr></thead>
                <tbody>
                  {mine.map((s) => (
                    <tr key={s.id}><td>{s.id}</td><td><span className={"badge " + s.verdict}>{s.verdict}</span></td><td>{s.passed}/{s.total}</td><td>{s.score}</td></tr>
                  ))}
                  {!mine.length && <tr><td colSpan={4} className="mut">Chưa nộp lần nào.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function Timer({ end, now }: { end: number; now: number }) {
  const left = end - now;
  return <span className={"timer " + (left < 300000 ? "low" : "")}>{left > 0 ? mmss(left) : "HẾT GIỜ"}</span>;
}

function Result({ r }: { r: any }) {
  return (
    <div className="card">
      <div className="row">
        <span className={"badge " + r.verdict} style={{ fontSize: 14 }}>{r.verdict} · {VERDICT[r.verdict]}</span>
        <span style={{ flex: 1 }} />
        <span className="big">{r.passed}/{r.total}</span><span className="mut">test đúng</span>
      </div>
      <p>Điểm bài này: <b>{r.score}</b> / {r.max_score}</p>
      {r.compile_log && <><div className="mut">Thông báo của trình biên dịch:</div><pre>{r.compile_log}</pre></>}
      {r.tests?.length > 0 && (
        <div className="chips">
          {r.tests.map((t: any, i: number) => (
            <span key={i} className={"chip " + t.v} title={`Test ${i + 1}: ${t.v} · ${t.t} ms`}>{i + 1}: {t.v}</span>
          ))}
        </div>
      )}
      {r.tests?.filter((t: any) => t.err).slice(0, 1).map((t: any, i: number) => <pre key={i}>{t.err}</pre>)}
    </div>
  );
}
