import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { handle, requireRole, HttpError } from "@/lib/auth";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  await requireRole("admin");
  const r = (await q(`SELECT id, language, code, verdict, passed, total, score, details, created_at FROM submissions WHERE id=$1`, [
    Number((await ctx.params).id),
  ]))[0];
  if (!r) throw new HttpError(404, "Không thấy bài nộp");
  return NextResponse.json({ submission: r });
});
