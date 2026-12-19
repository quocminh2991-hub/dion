import { NextResponse } from "next/server";
import { q, tx } from "@/lib/db";
import { handle, requireRole, HttpError, toInt } from "@/lib/auth";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

// action: push (đẩy đề, bắt đầu tính giờ) | close (kết thúc) | draft (thu hồi về nháp) | extend (+minutes)
export const POST = handle(async (req: Request, ctx: Ctx) => {
  await requireRole("admin");
  const id = Number((await ctx.params).id);
  const body = await req.json().catch(() => ({}));
  const ex = (await q(`SELECT * FROM exams WHERE id=$1`, [id]))[0];
  if (!ex) throw new HttpError(404, "Không thấy đề");

  switch (body.action) {
    case "push": {
      const n = (await q(`SELECT count(*)::int AS n FROM tests t JOIN problems p ON p.id=t.problem_id WHERE p.exam_id=$1`, [id]))[0].n;
      if (!n) throw new HttpError(400, "Đề chưa có test case nào");
      await tx(async (t) => {
        // Chỉ một đề đang mở tại một thời điểm
        await t(`UPDATE exams SET status='closed' WHERE status='live' AND id<>$1`, [id]);
        await t(
          `UPDATE exams SET status='live', started_at=now(), ends_at=now() + make_interval(mins => duration_min) WHERE id=$1`,
          [id]
        );
      });
      break;
    }
    case "close":
      await q(`UPDATE exams SET status='closed' WHERE id=$1`, [id]);
      break;
    case "draft":
      await q(`UPDATE exams SET status='draft', started_at=NULL, ends_at=NULL WHERE id=$1`, [id]);
      break;
    case "extend": {
      if (ex.status !== "live") throw new HttpError(400, "Đề không ở trạng thái đang mở");
      const m = toInt(body.minutes, 10, 1, 240);
      await q(`UPDATE exams SET ends_at = GREATEST(ends_at, now()) + make_interval(mins => $2) WHERE id=$1`, [id, m]);
      break;
    }
    default:
      throw new HttpError(400, "action không hợp lệ");
  }
  return NextResponse.json({ ok: true });
});
