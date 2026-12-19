import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { handle, requireRole } from "@/lib/auth";
import { loadExam } from "@/lib/exams";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Học viên hỏi định kỳ: có đề nào đang được đẩy không?
export const GET = handle(async () => {
  await requireRole("student");
  const live = (await q(`SELECT id FROM exams WHERE status='live' ORDER BY started_at DESC LIMIT 1`))[0];
  const now = (await q(`SELECT now() AS now`))[0].now;
  if (!live) return NextResponse.json({ exam: null, now });
  const exam = await loadExam(live.id, { hidden: false });
  return NextResponse.json({ exam, now });
});
