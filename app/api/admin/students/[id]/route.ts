import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { handle, requireRole, HttpError, clip } from "@/lib/auth";
import { hashPassword, genPassword } from "@/lib/password";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

// Đặt lại mật khẩu (tự sinh nếu không gửi) và đăng xuất mọi phiên của học viên
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  await requireRole("admin");
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const pw = clip(body.password, 100) || genPassword();
  if (pw.length < 4) throw new HttpError(400, "Mật khẩu tối thiểu 4 ký tự");
  const r = await q(
    `UPDATE users SET password_hash=$1, ver=ver+1 WHERE id=$2 AND role='student' RETURNING username`,
    [await hashPassword(pw), Number(id)]
  );
  if (!r.length) throw new HttpError(404, "Không thấy học viên");
  return NextResponse.json({ username: r[0].username, password: pw });
});

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  await requireRole("admin");
  const { id } = await ctx.params;
  await q(`DELETE FROM users WHERE id=$1 AND role='student'`, [Number(id)]);
  return NextResponse.json({ ok: true });
});
