import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { handle, setSessionCookie, HttpError, clip } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";

export const runtime = "nodejs";

// Giới hạn đoán mật khẩu (theo tên đăng nhập, trong bộ nhớ từng instance — đủ để làm chậm tấn công vét cạn)
const fails = new Map<string, { n: number; until: number }>();

export const POST = handle(async (req: Request) => {
  const body = await req.json().catch(() => ({}));
  const username = clip(body.username, 64).trim().toLowerCase();
  const password = clip(body.password, 200);
  if (!username || !password) throw new HttpError(400, "Nhập tên đăng nhập và mật khẩu");

  const f = fails.get(username);
  if (f && f.until > Date.now()) throw new HttpError(429, "Sai quá nhiều lần, thử lại sau ít phút");

  const u = (await q(`SELECT id, username, full_name, role, ver, password_hash FROM users WHERE username=$1`, [username]))[0];
  const ok = u ? await verifyPassword(password, u.password_hash) : false;
  if (!u || !ok) {
    const n = (f?.n ?? 0) + 1;
    fails.set(username, { n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 });
    throw new HttpError(401, "Sai tên đăng nhập hoặc mật khẩu");
  }
  fails.delete(username);
  const res = NextResponse.json({ id: u.id, username: u.username, full_name: u.full_name, role: u.role });
  setSessionCookie(res, u.id, u.ver);
  return res;
});
