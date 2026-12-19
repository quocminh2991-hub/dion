import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { q } from "./db";

const COOKIE = "sid";
const TTL_MS = 12 * 3600 * 1000;

export class HttpError extends Error {
  constructor(public status: number, msg: string) {
    super(msg);
  }
}

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    throw new Error("Chưa đặt SESSION_SECRET (>=16 ký tự).");
  }
  return "dev-only-secret-change-me-please";
}

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
const mac = (data: string) => crypto.createHmac("sha256", secret()).update(data).digest("base64url");

export function makeToken(uid: number, ver: number): string {
  const body = b64(JSON.stringify({ uid, ver, exp: Date.now() + TTL_MS }));
  return `${body}.${mac(body)}`;
}

function readToken(tok: string | undefined): { uid: number; ver: number } | null {
  if (!tok) return null;
  const [body, sig] = tok.split(".");
  if (!body || !sig) return null;
  const want = mac(body);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    if (typeof p.exp !== "number" || p.exp < Date.now()) return null;
    return { uid: p.uid, ver: p.ver };
  } catch {
    return null;
  }
}

export type SessionUser = { id: number; username: string; full_name: string; role: "admin" | "student" };

export async function getSession(): Promise<SessionUser | null> {
  const t = readToken((await cookies()).get(COOKIE)?.value);
  if (!t) return null;
  const r = (await q(`SELECT id, username, full_name, role, ver FROM users WHERE id=$1`, [t.uid]))[0];
  if (!r || r.ver !== t.ver) return null;
  return { id: r.id, username: r.username, full_name: r.full_name, role: r.role };
}

export async function requireRole(role: "admin" | "student"): Promise<SessionUser> {
  const u = await getSession();
  if (!u) throw new HttpError(401, "Chưa đăng nhập");
  if (u.role !== role) throw new HttpError(403, "Không đủ quyền");
  return u;
}

export function setSessionCookie(res: NextResponse, uid: number, ver: number) {
  res.cookies.set(COOKIE, makeToken(uid, ver), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TTL_MS / 1000,
  });
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
}

// Bọc handler: bắt HttpError và lỗi bất ngờ, trả JSON {error}
export function handle<A extends any[]>(fn: (...a: A) => Promise<Response>) {
  return async (...a: A): Promise<Response> => {
    try {
      return await fn(...a);
    } catch (e: any) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      console.error(e);
      return NextResponse.json({ error: e?.message ?? "Lỗi máy chủ" }, { status: 500 });
    }
  };
}

export const clip = (s: unknown, n: number) => String(s ?? "").slice(0, n);
export const toInt = (v: unknown, d: number, min = 0, max = 1e9) => {
  const x = Math.floor(Number(v));
  return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : d;
};
