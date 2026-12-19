import crypto from "node:crypto";

export async function hashPassword(pw: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await new Promise<Buffer>((res, rej) =>
    crypto.scrypt(pw, salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k)))
  );
  return `s1$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [tag, saltHex, hashHex] = stored.split("$");
  if (tag !== "s1" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const got = await new Promise<Buffer>((res, rej) =>
    crypto.scrypt(pw, Buffer.from(saltHex, "hex"), expected.length, { N: 16384, r: 8, p: 1 }, (e, k) =>
      e ? rej(e) : res(k)
    )
  );
  return got.length === expected.length && crypto.timingSafeEqual(got, expected);
}

export function genPassword(n = 8): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(n);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}
