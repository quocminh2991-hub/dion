import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { handle, requireRole, HttpError } from "@/lib/auth";
import { judge, isLang } from "@/lib/judge";

export const runtime = "nodejs";
export const maxDuration = 60; // chấm tối đa 60 giây (Hobby cho phép đến 300 nếu bật Fluid Compute)

export const POST = handle(async (req: Request) => {
  const u = await requireRole("student");
  const body = await req.json().catch(() => ({}));
  const problemId = Number(body.problem_id);
  const language = body.language;
  const code = typeof body.code === "string" ? body.code : "";
  if (!isLang(language)) throw new HttpError(400, "Ngôn ngữ không hỗ trợ");
  if (!code.trim()) throw new HttpError(400, "File bài làm trống");
  if (code.length > 100_000) throw new HttpError(400, "Bài làm quá lớn (tối đa 100 KB)");

  const p = (
    await q(
      `SELECT p.id, p.exam_id, p.time_limit_ms, p.points, e.status, (e.ends_at + interval '5 seconds' > now()) AS in_time
       FROM problems p JOIN exams e ON e.id=p.exam_id WHERE p.id=$1`,
      [problemId]
    )
  )[0];
  if (!p || p.status !== "live") throw new HttpError(400, "Đề này hiện không mở");
  if (!p.in_time) throw new HttpError(400, "Đã hết giờ làm bài");

  // Chống spam: mỗi học viên 1 lần nộp / 5 giây, và không nộp khi bài trước còn đang chấm
  const recent = (
    await q(
      `SELECT 1 FROM submissions WHERE user_id=$1 AND (created_at > now() - interval '5 seconds'
         OR (verdict='PENDING' AND created_at > now() - interval '3 minutes')) LIMIT 1`,
      [u.id]
    )
  )[0];
  if (recent) throw new HttpError(429, "Đợi bài trước chấm xong (hoặc vài giây) rồi hãy nộp tiếp");

  const tests = await q(`SELECT input, expected, is_sample FROM tests WHERE problem_id=$1 ORDER BY ord, id`, [problemId]);
  if (!tests.length) throw new HttpError(400, "Bài này chưa có test case");

  const sub = (
    await q(
      `INSERT INTO submissions(user_id, exam_id, problem_id, language, code, total) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [u.id, p.exam_id, problemId, language, code, tests.length]
    )
  )[0];

  try {
    const r = await judge({ language, code, tests: tests as any, timeLimitMs: p.time_limit_ms });
    const score = r.verdict === "CE" ? 0 : Math.round((p.points * r.passed) / r.total);
    await q(`UPDATE submissions SET verdict=$1, passed=$2, score=$3, details=$4 WHERE id=$5`, [
      r.verdict,
      r.passed,
      score,
      JSON.stringify({ compile_log: r.compile_log ?? null, tests: r.tests }),
      sub.id,
    ]);
    return NextResponse.json({
      id: sub.id,
      verdict: r.verdict,
      passed: r.passed,
      total: r.total,
      score,
      max_score: p.points,
      compile_log: r.compile_log ?? null,
      tests: r.tests,
    });
  } catch (e: any) {
    console.error("judge error", e);
    await q(`UPDATE submissions SET verdict='SE', details=$1 WHERE id=$2`, [
      JSON.stringify({ error: String(e?.message ?? e).slice(0, 500) }),
      sub.id,
    ]);
    throw new HttpError(500, "Lỗi máy chấm, hãy báo giám thị: " + String(e?.message ?? e).slice(0, 200));
  }
});
