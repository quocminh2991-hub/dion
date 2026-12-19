import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { handle, requireRole } from "@/lib/auth";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  await requireRole("admin");
  const id = Number((await ctx.params).id);
  const rows = await q(
    `SELECT s.id, s.language, s.verdict, s.passed, s.total, s.score, s.created_at,
            u.username, u.full_name, p.title AS problem
     FROM submissions s JOIN users u ON u.id=s.user_id JOIN problems p ON p.id=s.problem_id
     WHERE s.exam_id=$1 ORDER BY s.id DESC LIMIT 300`,
    [id]
  );
  return NextResponse.json({ submissions: rows });
});
