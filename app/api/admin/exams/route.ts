import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { handle, requireRole, clip, toInt } from "@/lib/auth";
import { saveExamContent } from "@/lib/exams";

export const runtime = "nodejs";

export const GET = handle(async () => {
  await requireRole("admin");
  const rows = await q(
    `SELECT e.id, e.title, e.duration_min, e.status, e.started_at, e.ends_at,
            (SELECT count(*)::int FROM problems p WHERE p.exam_id=e.id) AS problems
     FROM exams e ORDER BY e.id DESC`
  );
  return NextResponse.json({ exams: rows });
});

// Tạo đề mới; có thể kèm problems (nhập JSON) theo cùng định dạng với PUT
export const POST = handle(async (req: Request) => {
  await requireRole("admin");
  const body = await req.json().catch(() => ({}));
  const r = await q(`INSERT INTO exams(title, duration_min) VALUES ($1,$2) RETURNING id`, [
    clip(body.title, 200).trim() || "Đề thi mới",
    toInt(body.duration_min, 90, 1, 600),
  ]);
  const id = r[0].id as number;
  if (Array.isArray(body.problems)) await saveExamContent(id, body);
  return NextResponse.json({ id });
});
