import { q, tx } from "./db";
import { clip, toInt, HttpError } from "./auth";

export async function loadExam(id: number, opts: { hidden: boolean }) {
  const ex = (await q(`SELECT * FROM exams WHERE id=$1`, [id]))[0];
  if (!ex) return null;
  const problems = await q(`SELECT * FROM problems WHERE exam_id=$1 ORDER BY ord, id`, [id]);
  const tests = problems.length
    ? await q(`SELECT * FROM tests WHERE problem_id = ANY($1::int[]) ORDER BY ord, id`, [problems.map((p) => p.id)])
    : [];
  return {
    ...ex,
    problems: problems.map((p) => {
      const all = tests.filter((t) => t.problem_id === p.id);
      return {
        id: p.id,
        title: p.title,
        statement: p.statement,
        time_limit_ms: p.time_limit_ms,
        points: p.points,
        test_count: all.length,
        // Học viên chỉ thấy test mẫu; admin thấy tất cả
        tests: (opts.hidden ? all : all.filter((t) => t.is_sample)).map((t) => ({
          input: t.input,
          expected: t.expected,
          is_sample: t.is_sample,
        })),
      };
    }),
  };
}

export type ExamInput = {
  title?: string;
  duration_min?: number;
  problems?: {
    id?: number;
    title?: string;
    statement?: string;
    time_limit_ms?: number;
    points?: number;
    tests?: { input?: string; expected?: string; is_sample?: boolean }[];
  }[];
};

// Ghi đè toàn bộ nội dung đề (đề bài + test). Bài có id cũ thì giữ nguyên (giữ lịch sử nộp), bài bị bỏ thì xóa.
export async function saveExamContent(examId: number, body: ExamInput) {
  const problems = Array.isArray(body.problems) ? body.problems : [];
  if (problems.length > 30) throw new HttpError(400, "Tối đa 30 bài mỗi đề");
  await tx(async (t) => {
    await t(`UPDATE exams SET title=$1, duration_min=$2 WHERE id=$3`, [
      clip(body.title, 200).trim() || "Đề thi",
      toInt(body.duration_min, 90, 1, 600),
      examId,
    ]);
    const existing = (await t(`SELECT id FROM problems WHERE exam_id=$1`, [examId])).map((r) => r.id as number);
    const keep: number[] = [];
    let ord = 0;
    for (const p of problems) {
      const vals = [
        ord++,
        clip(p.title, 200).trim() || "Bài " + ord,
        clip(p.statement, 20000),
        toInt(p.time_limit_ms, 2000, 100, 10000),
        toInt(p.points, 100, 0, 10000),
      ];
      let pid: number;
      if (p.id && existing.includes(p.id)) {
        pid = p.id;
        await t(`UPDATE problems SET ord=$1, title=$2, statement=$3, time_limit_ms=$4, points=$5 WHERE id=$6`, [...vals, pid]);
      } else {
        pid = (
          await t(
            `INSERT INTO problems(ord,title,statement,time_limit_ms,points,exam_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
            [...vals, examId]
          )
        )[0].id;
      }
      keep.push(pid);
      await t(`DELETE FROM tests WHERE problem_id=$1`, [pid]);
      const tests = Array.isArray(p.tests) ? p.tests.slice(0, 200) : [];
      let to = 0;
      for (const x of tests) {
        await t(`INSERT INTO tests(problem_id, ord, input, expected, is_sample) VALUES ($1,$2,$3,$4,$5)`, [
          pid,
          to++,
          clip(x.input, 200000),
          clip(x.expected, 200000),
          !!x.is_sample,
        ]);
      }
    }
    for (const id of existing) if (!keep.includes(id)) await t(`DELETE FROM problems WHERE id=$1`, [id]);
  });
}
