// Lớp CSDL: Postgres (Neon/Vercel Postgres) khi có DATABASE_URL,
// còn không thì dùng PGlite (Postgres chạy trong tiến trình, lưu ở ./.data) để dev/test không cần cài gì.
export type Row = Record<string, any>;
type Q = (sql: string, params?: any[]) => Promise<Row[]>;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','student')),
  ver INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS exams (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  duration_min INT NOT NULL DEFAULT 90,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','closed')),
  started_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS problems (
  id SERIAL PRIMARY KEY,
  exam_id INT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  ord INT NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  statement TEXT NOT NULL DEFAULT '',
  time_limit_ms INT NOT NULL DEFAULT 2000,
  points INT NOT NULL DEFAULT 100
);
CREATE TABLE IF NOT EXISTS tests (
  id SERIAL PRIMARY KEY,
  problem_id INT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  ord INT NOT NULL DEFAULT 0,
  input TEXT NOT NULL DEFAULT '',
  expected TEXT NOT NULL DEFAULT '',
  is_sample BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS submissions (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exam_id INT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  problem_id INT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  language TEXT NOT NULL,
  code TEXT NOT NULL,
  verdict TEXT NOT NULL DEFAULT 'PENDING',
  passed INT NOT NULL DEFAULT 0,
  total INT NOT NULL DEFAULT 0,
  score INT NOT NULL DEFAULT 0,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS submissions_user_idx ON submissions(user_id, exam_id, problem_id);
CREATE INDEX IF NOT EXISTS submissions_exam_idx ON submissions(exam_id, created_at DESC);
`;

interface Backend {
  q: Q;
  exec: (sql: string) => Promise<void>;
  tx: <T>(fn: (q: Q) => Promise<T>) => Promise<T>;
}

const g = globalThis as any;

async function makeBackend(): Promise<Backend> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({
      connectionString: url,
      max: 5,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false },
    });
    return {
      q: async (sql, params) => (await pool.query(sql, params)).rows,
      exec: async (sql) => {
        await pool.query(sql);
      },
      tx: async (fn) => {
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const r = await fn(async (sql, params) => (await c.query(sql, params)).rows);
          await c.query("COMMIT");
          return r;
        } catch (e) {
          await c.query("ROLLBACK").catch(() => {});
          throw e;
        } finally {
          c.release();
        }
      },
    };
  }
  if (process.env.VERCEL) {
    throw new Error("Chưa cấu hình DATABASE_URL. Hãy thêm Neon Postgres trong Vercel Marketplace (xem README).");
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? "./.data/pglite";
  if (dir !== "memory") (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir === "memory" ? undefined : dir);
  await db.waitReady;
  return {
    q: async (sql, params) => (await db.query(sql, params)).rows as Row[],
    exec: async (sql) => {
      await db.exec(sql);
    },
    tx: async (fn) =>
      db.transaction(async (t) => fn(async (sql, params) => (await t.query(sql, params)).rows as Row[])),
  };
}

async function init(): Promise<Backend> {
  const b = await makeBackend();
  await b.exec(SCHEMA);
  // Tạo tài khoản admin lần đầu từ biến môi trường
  const has = await b.q(`SELECT 1 FROM users WHERE role='admin' LIMIT 1`);
  if (!has.length) {
    const u = process.env.ADMIN_USERNAME || "admin";
    const p = process.env.ADMIN_PASSWORD;
    if (u && p) {
      const { hashPassword } = await import("./password");
      await b.q(`INSERT INTO users(username, full_name, password_hash, role) VALUES ($1,$2,$3,'admin')`, [
        u.trim().toLowerCase(),
        "Quản trị viên",
        await hashPassword(p),
      ]);
    }
  }
  return b;
}

export function db(): Promise<Backend> {
  if (!g.__codeexam_db) {
    g.__codeexam_db = init().catch((e) => {
      g.__codeexam_db = null;
      throw e;
    });
  }
  return g.__codeexam_db;
}

export async function q(sql: string, params?: any[]): Promise<Row[]> {
  return (await db()).q(sql, params);
}

export async function tx<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  return (await db()).tx(fn);
}
