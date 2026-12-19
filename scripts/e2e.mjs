// Kiểm thử end-to-end trên server đang chạy: node scripts/e2e.mjs http://localhost:3000 admin matkhau
const [base = "http://localhost:3000", au = "admin", ap = "AdminPass123"] = process.argv.slice(2);
function client() {
  let cookie = "";
  return async (path, method = "GET", body) => {
    const r = await fetch(base + path, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    return { status: r.status, json: await r.json().catch(() => ({})) };
  };
}
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const admin = client();
ok((await admin("/api/auth/login", "POST", { username: au, password: "sai" })).status === 401, "admin sai mật khẩu bị từ chối");
ok((await admin("/api/auth/login", "POST", { username: au, password: ap })).status === 200, "admin đăng nhập");

// tạo học viên
let r = await admin("/api/admin/students", "POST", { bulk: "mssv,họ tên,mật khẩu\nsv001,Nguyễn Văn A,pass1234\nsv002,Trần Thị B" });
ok(r.json.created?.length === 2 && r.json.created[1].password.length === 8, "tạo hàng loạt (dòng tiêu đề bị bỏ, mật khẩu tự sinh)");
const sv2pw = r.json.created[1].password;
r = await admin("/api/admin/students", "POST", { username: "sv001" });
ok(r.json.skipped?.[0] === "sv001", "trùng mã sinh viên bị bỏ qua");

// tạo đề
const exam = { title: "Đề test", duration_min: 30, problems: [{
  title: "A+B", statement: "In tổng", time_limit_ms: 1000, points: 100,
  tests: [
    { input: "1 2\n", expected: "3\n", is_sample: true },
    { input: "10 20\n", expected: "30\n" },
    { input: "-5 5\n", expected: "0\n" },
    { input: "7 8\n", expected: "15\n" },
  ] }] };
r = await admin("/api/admin/exams", "POST", exam);
const eid = r.json.id; ok(!!eid, "tạo đề từ JSON");

const stu = client();
ok((await stu("/api/auth/login", "POST", { username: "sv001", password: "pass1234" })).status === 200, "học viên đăng nhập");
ok((await stu("/api/admin/students")).status === 403, "học viên không vào được API admin");
r = await stu("/api/exam/current");
ok(r.json.exam === null, "chưa đẩy đề thì học viên chưa thấy đề");

r = await admin(`/api/admin/exams/${eid}/status`, "POST", { action: "push" });
ok(r.status === 200, "admin đẩy đề");
r = await stu("/api/exam/current");
const pid = r.json.exam?.problems?.[0]?.id;
ok(!!pid && r.json.exam.problems[0].tests.length === 1 && r.json.exam.problems[0].test_count === 4, "học viên thấy đề, chỉ thấy 1 test mẫu / 4 test");
ok(!JSON.stringify(r.json).includes('"30\\n"'), "test ẩn không lộ ra cho học viên");

const submit = async (language, code) => { await sleep(5200); return (await stu("/api/submit", "POST", { problem_id: pid, language, code })).json; };
const cases = {
  python_ac: ["python", "a,b=map(int,input().split())\nprint(a+b)\n", "AC", 4],
  python_wa: ["python", "a,b=map(int,input().split())\nprint(a-b)\n", "WA", 0],
  c_ac: ["c", '#include <stdio.h>\nint main(){int a,b;scanf("%d %d",&a,&b);printf("%d\\n",a+b);}', "AC", 4],
  c_ce: ["c", "int main(){ return x; }", "CE", 0],
  cpp_partial: ["cpp", '#include <iostream>\nint main(){int a,b;std::cin>>a>>b;if(a<0)std::cout<<99;else std::cout<<a+b;}', "WA", 3],
  java_ac: ["java", "import java.util.*;public class Main{public static void main(String[] x){Scanner s=new Scanner(System.in);System.out.println(s.nextInt()+s.nextInt());}}", "AC", 4],
  js_ac: ["js", "const [a,b]=require('fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(Number);console.log(a+b)", "AC", 4],
  py_tle: ["python", "while True: pass", "TLE", 0],
  py_re: ["python", "print(1/0)", "RE", 0],
};
for (const [name, [lang, code, verdict, passed]] of Object.entries(cases)) {
  const j = await submit(lang, code);
  ok(j.verdict === verdict && j.passed === passed, `${name}: ${j.verdict} ${j.passed}/${j.total} score=${j.score} ${j.error || ""}`);
}
r = await stu("/api/submit", "POST", { problem_id: pid, language: "python", code: "print(1)" });
ok(r.status === 429, "nộp liên tiếp bị giới hạn (429)");

// bảng điểm
r = await admin(`/api/admin/exams/${eid}/scoreboard`);
const row = r.json.rows.find((x) => x.username === "sv001");
ok(row?.total === 100 && row.cells[0].tries === 9, `bảng điểm: sv001 tổng ${row?.total}, ${row?.cells[0]?.tries} lượt`);
r = await admin(`/api/admin/exams/${eid}/submissions`);
ok(r.json.submissions.length === 9, "admin xem được danh sách bài nộp");
r = await admin(`/api/admin/submissions/${r.json.submissions[0].id}`);
ok(typeof r.json.submission?.code === "string", "admin xem được code");

// đặt lại mật khẩu → phiên cũ bị đá
const stu2 = client();
await stu2("/api/auth/login", "POST", { username: "sv002", password: sv2pw });
ok((await stu2("/api/me")).json.user?.username === "sv002", "sv002 đăng nhập bằng mật khẩu tự sinh");
const list = (await admin("/api/admin/students")).json.students;
await admin(`/api/admin/students/${list.find((s) => s.username === "sv002").id}`, "PATCH", {});
ok((await stu2("/api/me")).json.user === null, "đặt lại mật khẩu thì phiên cũ bị đăng xuất");

// đóng đề
await admin(`/api/admin/exams/${eid}/status`, "POST", { action: "close" });
await sleep(5200);
r = await stu("/api/submit", "POST", { problem_id: pid, language: "python", code: "print(3)" });
ok(r.status === 400, "đóng đề thì không nộp được");
console.log(fails ? `\n${fails} LỖI` : "\nTẤT CẢ ĐẠT");
process.exit(fails ? 1 : 0);
