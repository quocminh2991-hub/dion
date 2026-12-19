import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { handle, requireRole, HttpError } from "@/lib/auth";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  await requireRole("admin");
  const id = Number((await ctx.params).id);
  const ex = (await q(`SELECT id, title, status, ends_at FROM exams WHERE id=$1`, [id]))[0];
  if (!ex) throw new HttpError(404, "Không thấy đề");
  const problems = await q(`SELECT id, title, points FROM problems WHERE exam_id=$1 ORDER BY ord, id`, [id]);
  const students = await q(`SELECT id, username, full_name FROM users WHERE role='student' ORDER BY username`);
  const best = await q(
    `SELECT user_id, problem_id, max(score)::int AS score, max(passed)::int AS passed, max(total)::int AS total, count(*)::int AS tries
     FROM submissions WHERE exam_id=$1 AND verdict <> 'PENDING' GROUP BY user_id, problem_id`,
    [id]
  );
  const rows: any[] = students.map((s) => {
    const cells = problems.map((p) => {
      const b = best.find((x) => x.user_id === s.id && x.problem_id === p.id);
      return b ? { score: b.score, passed: b.passed, total: b.total, tries: b.tries } : null;
    });
    return { ...s, cells, total: cells.reduce((a, c) => a + (c?.score ?? 0), 0), tries: cells.reduce((a, c) => a + (c?.tries ?? 0), 0) };
  });
  rows.sort((a, b) => b.total - a.total || a.username.localeCompare(b.username));
  return NextResponse.json({ exam: ex, problems, rows });
});
