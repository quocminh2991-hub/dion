"use client";
import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, download, fmtTime, mmss } from "@/lib/client";

type Test = { input: string; expected: string; is_sample: boolean };
type Problem = { id?: number; title: string; statement: string; time_limit_ms: number; points: number; tests: Test[] };

export default function ExamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [exam, setExam] = useState<any>(null);
  const [tab, setTab] = useState<"edit" | "board" | "subs">("edit");
  const [now, setNow] = useState(Date.now());

  const load = useCallback(() => api(`/api/admin/exams/${id}`).then((r) => setExam(r.exam)), [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  async function act(action: string, extra: any = {}) {
    try { await api(`/api/admin/exams/${id}/status`, "POST", { action, ...extra }); load(); } catch (e: any) { alert(e.message); }
  }
  if (!exam) return null;
  const left = exam.ends_at ? new Date(exam.ends_at).getTime() - now : 0;

  return (
    <>
      <div className="top">
        <Link href="/admin">← Quản trị</Link>
        <span className="brand">{exam.title}</span>
        <span className={"badge " + exam.status}>{exam.status === "live" ? "ĐANG MỞ" : exam.status === "draft" ? "NHÁP" : "ĐÃ ĐÓNG"}</span>
        {exam.status === "live" && <span className={"timer " + (left < 300000 ? "low" : "")}>{mmss(left)}</span>}
        <span className="sp" />
        {exam.status !== "live" && <button className="ok" onClick={() => confirm("Đẩy đề cho học viên và bắt đầu tính giờ?") && act("push")}>Đẩy đề</button>}
        {exam.status === "live" && <>
          <button className="sec" onClick={() => act("extend", { minutes: 10 })}>+10 phút</button>
          <button className="warn" onClick={() => confirm("Đóng đề, học viên không nộp được nữa?") && act("close")}>Đóng đề</button>
        </>}
        {exam.status !== "draft" && <button className="sec" onClick={() => confirm("Thu hồi về nháp?") && act("draft")}>Về nháp</button>}
      </div>
      <div className="wrap">
        <div className="tabs">
          {([["edit", "Nội dung đề"], ["board", "Bảng điểm"], ["subs", "Bài nộp"]] as const).map(([k, l]) => (
            <div key={k} className={"tab " + (tab === k ? "on" : "")} onClick={() => setTab(k)}>{l}</div>
          ))}
        </div>
        {tab === "edit" && <Editor exam={exam} reload={load} />}
        {tab === "board" && <Board id={id} />}
        {tab === "subs" && <Subs id={id} />}
      </div>
    </>
  );
}

function Editor({ exam, reload }: { exam: any; reload: () => void }) {
  const [title, setTitle] = useState(exam.title);
  const [dur, setDur] = useState(exam.duration_min);
  const [ps, setPs] = useState<Problem[]>(exam.problems);
  const [msg, setMsg] = useState("");
  const upd = (i: number, patch: Partial<Problem>) => setPs(ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const updT = (i: number, k: number, patch: Partial<Test>) =>
    upd(i, { tests: ps[i].tests.map((t, j) => (j === k ? { ...t, ...patch } : t)) });

  async function save() {
    try {
      await api(`/api/admin/exams/${exam.id}`, "PUT", { title, duration_min: dur, problems: ps });
      setMsg("Đã lưu lúc " + new Date().toLocaleTimeString("vi-VN"));
      reload();
    } catch (e: any) { setMsg("Lỗi: " + e.message); }
  }

  return (
    <>
      <div className="card">
        <div className="grid2">
          <div><label>Tên đề</label><input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div><label>Thời gian làm bài (phút, tính từ lúc đẩy đề)</label><input type="number" value={dur} onChange={(e) => setDur(Number(e.target.value))} /></div>
        </div>
      </div>

      {ps.map((p, i) => (
        <div className="card" key={i}>
          <div className="row">
            <h2 style={{ margin: 0 }}>Bài {i + 1}</h2><span style={{ flex: 1 }} />
            <button className="sec" disabled={i === 0} onClick={() => { const a = [...ps]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setPs(a); }}>↑</button>
            <button className="sec" disabled={i === ps.length - 1} onClick={() => { const a = [...ps]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setPs(a); }}>↓</button>
            <button className="bad" onClick={() => confirm("Xóa bài này (kèm bài nộp)?") && setPs(ps.filter((_, j) => j !== i))}>Xóa bài</button>
          </div>
          <label>Tiêu đề</label><input value={p.title} onChange={(e) => upd(i, { title: e.target.value })} />
          <label>Đề bài (văn bản thuần, giữ xuống dòng)</label>
          <textarea rows={7} value={p.statement} onChange={(e) => upd(i, { statement: e.target.value })} style={{ fontFamily: "inherit", fontSize: 14 }} />
          <div className="grid2">
            <div><label>Giới hạn thời gian mỗi test (ms)</label><input type="number" value={p.time_limit_ms} onChange={(e) => upd(i, { time_limit_ms: Number(e.target.value) })} /></div>
            <div><label>Điểm tối đa của bài</label><input type="number" value={p.points} onChange={(e) => upd(i, { points: Number(e.target.value) })} /></div>
          </div>
          <h3 style={{ marginTop: 14 }}>Test case ({p.tests.length}) — điểm = điểm tối đa × số test đúng / tổng số test</h3>
          {p.tests.map((t, k) => (
            <div className="test" key={k}>
              <div className="grid2">
                <div><label>Input</label><textarea rows={3} value={t.input} onChange={(e) => updT(i, k, { input: e.target.value })} /></div>
                <div><label>Output mong đợi</label><textarea rows={3} value={t.expected} onChange={(e) => updT(i, k, { expected: e.target.value })} /></div>
              </div>
              <div className="row" style={{ marginTop: 6 }}>
                <label style={{ margin: 0 }}><input type="checkbox" checked={t.is_sample} onChange={(e) => updT(i, k, { is_sample: e.target.checked })} /> Test mẫu (học viên được xem input/output)</label>
                <span style={{ flex: 1 }} />
                <button className="sec" onClick={() => upd(i, { tests: p.tests.filter((_, j) => j !== k) })}>Xóa test</button>
              </div>
            </div>
          ))}
          <button className="sec" onClick={() => upd(i, { tests: [...p.tests, { input: "", expected: "", is_sample: false }] })}>+ Thêm test</button>
        </div>
      ))}
      <div className="row" style={{ position: "sticky", bottom: 0, background: "var(--bg)", padding: "10px 0" }}>
        <button className="sec" onClick={() => setPs([...ps, { title: "Bài mới", statement: "", time_limit_ms: 2000, points: 100, tests: [{ input: "", expected: "", is_sample: true }] }])}>+ Thêm bài</button>
        <button onClick={save}>Lưu đề</button>
        <span className={msg.startsWith("Lỗi") ? "err" : "okc"}>{msg}</span>
      </div>
    </>
  );
}

function Board({ id }: { id: string }) {
  const [d, setD] = useState<any>(null);
  useEffect(() => {
    const f = () => api(`/api/admin/exams/${id}/scoreboard`).then(setD).catch(() => {});
    f(); const t = setInterval(f, 8000); return () => clearInterval(t);
  }, [id]);
  if (!d) return null;
  const csv = () =>
    ["mssv,ho_ten," + d.problems.map((p: any) => `"${p.title.replace(/"/g, '""')}"`).join(",") + ",tong_diem"]
      .concat(d.rows.map((r: any) => [r.username, `"${r.full_name}"`, ...r.cells.map((c: any) => (c ? `${c.score} (${c.passed}/${c.total})` : "")), r.total].join(",")))
      .join("\n");
  return (
    <div className="card">
      <div className="row"><h2 style={{ margin: 0 }}>Bảng điểm (tự cập nhật 8 giây)</h2><span style={{ flex: 1 }} /><button className="sec" onClick={() => download("bang-diem.csv", csv())}>Tải CSV</button></div>
      <div style={{ overflowX: "auto" }}>
        <table>
          <thead><tr><th>#</th><th>MSSV</th><th>Họ tên</th>{d.problems.map((p: any) => <th key={p.id}>{p.title}<div className="mut">/{p.points}</div></th>)}<th>Tổng</th><th>Lượt nộp</th></tr></thead>
          <tbody>
            {d.rows.map((r: any, i: number) => (
              <tr key={r.id}>
                <td>{i + 1}</td><td>{r.username}</td><td>{r.full_name}</td>
                {r.cells.map((c: any, k: number) => (
                  <td key={k}>{c ? <><b className={c.passed === c.total ? "okc" : ""}>{c.score}</b><div className="mut">{c.passed}/{c.total} test</div></> : <span className="mut">–</span>}</td>
                ))}
                <td><b>{r.total}</b></td><td>{r.tries}</td>
              </tr>
            ))}
            {!d.rows.length && <tr><td colSpan={9} className="mut">Chưa có học viên.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Subs({ id }: { id: string }) {
  const [list, setList] = useState<any[]>([]);
  const [view, setView] = useState<any>(null);
  useEffect(() => {
    const f = () => api(`/api/admin/exams/${id}/submissions`).then((r) => setList(r.submissions)).catch(() => {});
    f(); const t = setInterval(f, 8000); return () => clearInterval(t);
  }, [id]);
  return (
    <>
      <div className="card">
        <h2>Bài nộp gần nhất (300)</h2>
        <table>
          <thead><tr><th>Giờ</th><th>MSSV</th><th>Bài</th><th>Ngôn ngữ</th><th>Kết quả</th><th>Test đúng</th><th>Điểm</th><th></th></tr></thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id}>
                <td>{fmtTime(s.created_at)}</td><td>{s.username}<div className="mut">{s.full_name}</div></td><td>{s.problem}</td><td>{s.language}</td>
                <td><span className={"badge " + s.verdict}>{s.verdict}</span></td><td>{s.passed}/{s.total}</td><td>{s.score}</td>
                <td><button className="sec" onClick={async () => setView((await api(`/api/admin/submissions/${s.id}`)).submission)}>Xem code</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {view && (
        <div className="card">
          <div className="row"><h2 style={{ margin: 0 }}>Bài nộp #{view.id} ({view.language})</h2><span style={{ flex: 1 }} /><button className="sec" onClick={() => setView(null)}>Đóng</button></div>
          <pre style={{ maxHeight: 420 }}>{view.code}</pre>
          {view.details?.compile_log && <pre>{view.details.compile_log}</pre>}
        </div>
      )}
    </>
  );
}
