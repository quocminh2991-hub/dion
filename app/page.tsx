"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

export default function Login() {
  const [username, setU] = useState("");
  const [password, setP] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("/api/me").then((r) => {
      if (r.user) location.href = r.user.role === "admin" ? "/admin" : "/exam";
    }).catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const u = await api("/api/auth/login", "POST", { username, password });
      location.href = u.role === "admin" ? "/admin" : "/exam";
    } catch (e: any) { setErr(e.message); setBusy(false); }
  }

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <h1>CodeExam</h1>
        <p className="mut">Đăng nhập để vào phòng thi. Tài khoản do giám thị cấp.</p>
        <label>Tên đăng nhập / Mã sinh viên</label>
        <input value={username} onChange={(e) => setU(e.target.value)} autoFocus autoComplete="username" />
        <label>Mật khẩu</label>
        <input type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete="current-password" />
        {err && <p className="err">{err}</p>}
        <p><button disabled={busy || !username || !password} style={{ width: "100%" }}>{busy ? "Đang vào..." : "Đăng nhập"}</button></p>
      </form>
    </div>
  );
}
