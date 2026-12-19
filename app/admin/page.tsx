"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, download, fmtTime } from "@/lib/client";

const SAMPLE = JSON.stringify(
  {
    title: "Đề mẫu: Nhập môn lập trình",
    duration_min: 60,
    problems: [
      {
        title: "A. Tổng hai số",
        statement: "Nhập hai số nguyên a và b trên cùng một dòng. In ra a + b.",
        time_limit_ms: 2000,
        points: 100,
        tests: [
          { input: "1 2\n", expected: "3\n", is_sample: true },
          { input: "-5 5\n", expected: "0\n", is_sample: true },
          { input: "1000000000 1000000000\n", expected: "2000000000\n" },
          { input: "-7 -8\n", expected: "-15\n" },
        ],
      },
    ],
  },
  null,
  2
);

export default function Admin() {
  const [me, setMe] = useState<any>(null);
  const [tab, setTab] = useState<"exams" | "students">("exams");

  useEffect(() => {
    api("/api/me").then((r) => {
      if (!r.user || r.user.role !== "admin") location.href = "/";
      else setMe(r.user);
    });
  }, []);
  if (!me) return null;

  return (
    <>
      <div className="top">
        <span className="brand">CodeExam · Quản trị</span>
        <span className="sp" />
        <span className="mut">{me.username}</span>
        <button className="sec" onClick={async () => { await api("/api/auth/logout", "POST"); location.href = "/"; }}>Đăng xuất</button>
      </div>
      <div className="wrap">
        <div className="tabs">
          <div className={"tab " + (tab === "exams" ? "on" : "")} onClick={() => setTab("exams")}>Đề thi</div>
          <div className={"tab " + (tab === "students" ? "on" : "")} onClick={() => setTab("students")}>Học viên</div>
        </div>
        {tab === "exams" ? <Exams /> : <Students />}
      </div>
    </>
  );
}

function Exams() {
  const [exams, setExams] = useState<any[]>([]);
  const [json, setJson] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(() => api("/api/admin/exams").then((r) => setExams(r.exams)), []);
  useEffect(() => { load(); }, [load]);

  async function act(id: number, action: string) {
    try { await api(`/api/admin/exams/${id}/status`, "POST", { action }); load(); } catch (e: any) { alert(e.message); }
  }
  async function create(withJson: boolean) {
    try {
      const body = withJson ? JSON.parse(json) : { title: "Đề thi mới" };
      const r = await api("/api/admin/exams", "POST", body);
      location.href = "/admin/exams/" + r.id;
    } catch (e: any) { setMsg("Lỗi: " + e.message); }
  }

  return (
    <>
      <div className="card">
        <div className="row"><h2 style={{ margin: 0 }}>Danh sách đề</h2><span className="sp" style={{ flex: 1 }} /><button onClick={() => create(false)}>+ Tạo đề trống</button></div>
        <table>
          <thead><tr><th>Đề</th><th>Bài</th><th>Thời gian</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>
            {exams.map((e) => (
              <tr key={e.id}>
                <td><Link href={`/admin/exams/${e.id}`}>{e.title}</Link></td>
                <td>{e.problems}</td>
                <td>{e.duration_min} phút{e.ends_at && e.status === "live" ? <div className="mut">đến {fmtTime(e.ends_at)}</div> : null}</td>
                <td><span className={"badge " + e.status}>{e.status === "live" ? "ĐANG MỞ" : e.status === "draft" ? "NHÁP" : "ĐÃ ĐÓNG"}</span></td>
                <td className="row">
                  {e.status !== "live" && <button className="ok" onClick={() => confirm("Đẩy đề này cho học viên và bắt đầu tính giờ?") && act(e.id, "push")}>Đẩy đề</button>}
                  {e.status === "live" && <button className="warn" onClick={() => confirm("Kết thúc kỳ thi? Học viên không nộp được nữa.") && act(e.id, "close")}>Đóng đề</button>}
                  <Link href={`/admin/exams/${e.id}`}><button className="sec">Mở</button></Link>
                </td>
              </tr>
            ))}
            {!exams.length && <tr><td colSpan={5} className="mut">Chưa có đề nào.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>Nhập đề bằng JSON</h2>
        <p className="mut">Dán cả đề (bài + test case) một lần. Bài tập dùng trường <code>is_sample: true</code> cho test mẫu mà học viên được xem; các test còn lại là test ẩn.</p>
        <textarea rows={10} value={json} onChange={(e) => setJson(e.target.value)} placeholder="Dán JSON vào đây" />
        <div className="row" style={{ marginTop: 8 }}>
          <button className="sec" onClick={() => setJson(SAMPLE)}>Điền đề mẫu</button>
          <button disabled={!json.trim()} onClick={() => create(true)}>Tạo đề từ JSON</button>
          <span className="err">{msg}</span>
        </div>
      </div>
    </>
  );
}

function Students() {
  const [list, setList] = useState<any[]>([]);
  const [bulk, setBulk] = useState("");
  const [created, setCreated] = useState<any[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [one, setOne] = useState({ username: "", full_name: "", password: "" });
  const load = useCallback(() => api("/api/admin/students").then((r) => setList(r.students)), []);
  useEffect(() => { load(); }, [load]);

  async function add(body: any) {
    try {
      const r = await api("/api/admin/students", "POST", body);
      setCreated(r.created); setSkipped(r.skipped); setBulk(""); setOne({ username: "", full_name: "", password: "" }); load();
    } catch (e: any) { alert(e.message); }
  }
  const csv = (rows: any[]) => "mssv,ho_ten,mat_khau\n" + rows.map((r) => [r.username, r.full_name, r.password].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\n");

  return (
    <>
      <div className="grid2">
        <div className="card">
          <h2>Thêm một học viên</h2>
          <label>Mã sinh viên (tên đăng nhập)</label><input value={one.username} onChange={(e) => setOne({ ...one, username: e.target.value })} />
          <label>Họ tên</label><input value={one.full_name} onChange={(e) => setOne({ ...one, full_name: e.target.value })} />
          <label>Mật khẩu (để trống: tự sinh)</label><input value={one.password} onChange={(e) => setOne({ ...one, password: e.target.value })} />
          <p><button disabled={!one.username} onClick={() => add(one)}>Tạo tài khoản</button></p>
        </div>
        <div className="card">
          <h2>Thêm hàng loạt</h2>
          <p className="mut">Mỗi dòng: <code>mssv,họ tên,mật khẩu</code> (mật khẩu bỏ trống thì tự sinh). Dán từ Excel cũng được.</p>
          <textarea rows={6} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={"sv001,Nguyễn Văn A\nsv002,Trần Thị B,matkhau123"} />
          <p><button disabled={!bulk.trim()} onClick={() => add({ bulk })}>Tạo hàng loạt</button></p>
        </div>
      </div>

      {created && (
        <div className="card">
          <h2>Tài khoản vừa tạo ({created.length})</h2>
          <p className="mut">Mật khẩu chỉ hiện lúc này. Hãy tải file về để phát cho học viên.</p>
          {skipped.length > 0 && <p className="err">Bỏ qua vì đã tồn tại: {skipped.join(", ")}</p>}
          {created.length > 0 && <button onClick={() => download("tai-khoan-hoc-vien.csv", csv(created))}>Tải CSV tài khoản</button>}
          <table><thead><tr><th>MSSV</th><th>Họ tên</th><th>Mật khẩu</th></tr></thead>
            <tbody>{created.map((c) => <tr key={c.username}><td>{c.username}</td><td>{c.full_name}</td><td><code>{c.password}</code></td></tr>)}</tbody></table>
        </div>
      )}

      <div className="card">
        <h2>Học viên ({list.length})</h2>
        <table>
          <thead><tr><th>MSSV</th><th>Họ tên</th><th></th></tr></thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id}>
                <td>{s.username}</td><td>{s.full_name}</td>
                <td className="row">
                  <button className="sec" onClick={async () => {
                    if (!confirm(`Đặt lại mật khẩu cho ${s.username}? Học viên sẽ bị đăng xuất.`)) return;
                    const r = await api(`/api/admin/students/${s.id}`, "PATCH", {});
                    setCreated([{ username: r.username, full_name: s.full_name, password: r.password }]); setSkipped([]);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}>Đặt lại mật khẩu</button>
                  <button className="bad" onClick={async () => { if (confirm(`Xóa ${s.username} và toàn bộ bài nộp?`)) { await api(`/api/admin/students/${s.id}`, "DELETE"); load(); } }}>Xóa</button>
                </td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={3} className="mut">Chưa có học viên.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
