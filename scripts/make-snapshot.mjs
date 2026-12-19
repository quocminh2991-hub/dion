// Chạy MỘT LẦN: tạo snapshot Vercel Sandbox có sẵn JDK + gcc/g++ để chấm Java/C/C++.
// Cách dùng:  npm i -g vercel && vercel link && vercel env pull .env.local && npm run snapshot
// (cần Node 20+; script tự đọc .env.local để lấy token OIDC)
import { readFileSync, existsSync } from "node:fs";
if (existsSync(".env.local")) {
  for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
}
const { Sandbox } = await import("@vercel/sandbox");

const sandbox = await Sandbox.create({ timeout: 15 * 60 * 1000 });
const sh = async (script) => {
  const r = await sandbox.runCommand({ cmd: "bash", args: ["-lc", script], sudo: true });
  console.log(await r.stdout(), await r.stderr());
  return r.exitCode;
};
const has = await sh("command -v javac && command -v g++ && command -v gcc && command -v python3 && command -v node && echo HAVE_ALL");
if (has !== 0) {
  console.log("Cài JDK và gcc/g++ ...");
  const code = await sh(
    "(command -v apt-get >/dev/null && apt-get update -y && DEBIAN_FRONTEND=noninteractive apt-get install -y default-jdk-headless build-essential python3) " +
      "|| dnf install -y java-21-amazon-corretto-devel gcc gcc-c++ python3"
  );
  if (code !== 0) throw new Error("Cài JDK/gcc thất bại, xem log phía trên");
}
await sh("javac -version; g++ --version | head -1; gcc --version | head -1; python3 --version; node --version");
const snap = await sandbox.snapshot({ expiration: 0 }); // 0 = không hết hạn
console.log("\nSANDBOX_SNAPSHOT_ID=" + snap.snapshotId);
console.log("→ Thêm biến này vào Vercel: Project → Settings → Environment Variables, rồi Redeploy.");
