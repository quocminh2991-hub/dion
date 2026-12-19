import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { handle, requireRole } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Lịch sử nộp của chính học viên trong đề đang mở
export const GET = handle(async () => {
  const u = await requireRole("student");
  const rows = await q(
    `SELECT s.id, s.problem_id, s.language, s.verdict, s.passed, s.total, s.score, s.created_at,
            s.details->>'compile_log' AS compile_log, s.details->'tests' AS tests
     FROM submissions s JOIN exams e ON e.id=s.exam_id
     WHERE s.user_id=$1 AND e.status='live' ORDER BY s.id DESC LIMIT 100`,
    [u.id]
  );
  return NextResponse.json({ submissions: rows });
});
