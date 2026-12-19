import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { handle, requireRole, HttpError } from "@/lib/auth";
import { loadExam, saveExamContent } from "@/lib/exams";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  await requireRole("admin");
  const ex = await loadExam(Number((await ctx.params).id), { hidden: true });
  if (!ex) throw new HttpError(404, "Không thấy đề");
  return NextResponse.json({ exam: ex });
});

export const PUT = handle(async (req: Request, ctx: Ctx) => {
  await requireRole("admin");
  const id = Number((await ctx.params).id);
  if (!(await q(`SELECT 1 FROM exams WHERE id=$1`, [id])).length) throw new HttpError(404, "Không thấy đề");
  await saveExamContent(id, await req.json());
  return NextResponse.json({ ok: true });
});

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  await requireRole("admin");
  await q(`DELETE FROM exams WHERE id=$1`, [Number((await ctx.params).id)]);
  return NextResponse.json({ ok: true });
});
