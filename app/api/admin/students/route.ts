import { NextResponse } from "next/server";
import { q, tx } from "@/lib/db";
import { handle, requireRole, HttpError, clip } from "@/lib/auth";
import { hashPassword, genPassword } from "@/lib/password";

export const runtime = "nodejs";

export const GET = handle(async () => {
  await requireRole("admin");
  const rows = await q(`SELECT id, username, full_name, created_at FROM users WHERE role='student' ORDER BY username`);
  return NextResponse.json({ students: rows });
});

// Tạo 1 học viên: {username, full_name, password?}  hoặc hàng loạt: {bulk: "mssv,họ tên[,mật khẩu]\n..."}
export const POST = handle(async (req: Request) => {
  await requireRole("admin");
  const body = await req.json().catch(() => ({}));
  const items: { username: string; full_name: string; password: string }[] = [];
  if (typeof body.bulk === "string") {
    for (const line of body.bulk.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      const [u, n, p] = t.split(/[,;\t]/).map((s: string) => s.trim());
      if (!u || /^(mssv|username|m[aã])/i.test(u) && /t[eê]n|name|h[oọ]/i.test(n || "")) continue; // bỏ dòng tiêu đề
      items.push({ username: u.toLowerCase(), full_name: n || "", password: p || genPassword() });
    }
  } else {
    const u = clip(body.username, 64).trim().toLowerCase();
    if (!u) throw new HttpError(400, "Thiếu mã sinh viên");
    items.push({ username: u, full_name: clip(body.full_name, 120).trim(), password: clip(body.password, 100) || genPassword() });
  }
  if (!items.length) throw new HttpError(400, "Không có dòng hợp lệ");
  if (items.length > 500) throw new HttpError(400, "Tối đa 500 học viên mỗi lần");
  if (items.some((i) => !/^[a-z0-9._@-]{1,64}$/.test(i.username))) {
    throw new HttpError(400, "Mã sinh viên chỉ gồm chữ thường, số và . _ @ -");
  }
  if (items.some((i) => i.password.length < 4)) throw new HttpError(400, "Mật khẩu tối thiểu 4 ký tự");

  const hashed = await Promise.all(items.map(async (i) => ({ ...i, hash: await hashPassword(i.password) })));
  const created: typeof items = [];
  const skipped: string[] = [];
  await tx(async (t) => {
    for (const i of hashed) {
      const r = await t(
        `INSERT INTO users(username, full_name, password_hash, role) VALUES ($1,$2,$3,'student')
         ON CONFLICT (username) DO NOTHING RETURNING id`,
        [i.username, i.full_name, i.hash]
      );
      if (r.length) created.push({ username: i.username, full_name: i.full_name, password: i.password });
      else skipped.push(i.username);
    }
  });
  return NextResponse.json({ created, skipped });
});
