# CodeExam – web thi và chấm bài lập trình (kiểu Codeforces thu nhỏ)

- **Admin** (bạn) tạo tài khoản học viên, soạn đề, thêm test case, bấm **Đẩy đề**.
- **Học viên** đăng nhập, đề tự hiện ra (không cần tải lại trang), làm bài ở máy mình, bấm **Browse** chọn file bài làm rồi **Nộp**.
- Hệ thống chấm tự động theo test case và hiện ngay **số test đúng / tổng số test** và điểm. Admin xem bảng điểm trực tiếp, xem code từng bài nộp, tải CSV.
- Ngôn ngữ: Python 3, JavaScript (Node), C, C++17, Java (class `Main`).

## Kiến trúc

| Phần | Công nghệ |
|---|---|
| Web + API | Next.js (App Router) chạy trên Vercel |
| CSDL | Postgres (Neon, gắn từ Vercel Marketplace) |
| Chạy code học viên | **Vercel Sandbox** (microVM cách ly, không có Internet, tự hủy sau mỗi lần chấm) |

Đăng nhập bằng cookie ký HMAC, mật khẩu băm scrypt. Test ẩn không bao giờ gửi xuống trình duyệt học viên; học viên chỉ thấy test mẫu và kết quả từng test (AC/WA/TLE/RE).

## Đưa lên Vercel (khoảng 10 phút)

1. **Đẩy mã nguồn lên GitHub**: giải nén zip, rồi
   ```bash
   git init && git add . && git commit -m "init"
   git branch -M main
   git remote add origin https://github.com/<tên-bạn>/codeexam-web.git
   git push -u origin main
   ```
2. **Vercel → Add New → Project** → chọn repo vừa đẩy → **Deploy** (lần đầu sẽ lỗi hoặc chưa chạy được vì chưa có biến môi trường, không sao).
3. **Gắn CSDL**: trong project → tab **Storage** → **Create Database** → chọn **Neon (Postgres)** → Connect to Project. Vercel tự thêm biến `DATABASE_URL`. Bảng được tạo tự động ở lần chạy đầu.
4. **Thêm biến môi trường** (Settings → Environment Variables, tick cả Production):
   - `SESSION_SECRET` = chuỗi ngẫu nhiên dài (tạo bằng `openssl rand -hex 32`)
   - `ADMIN_USERNAME` = tên admin bạn muốn, ví dụ `admin`
   - `ADMIN_PASSWORD` = mật khẩu admin (từ 10 ký tự)
5. **Tạo snapshot cho Java/C/C++** (làm một lần, trên máy bạn, cần Node 20+):
   ```bash
   npm install
   npm i -g vercel
   vercel link          # chọn đúng project vừa tạo
   vercel env pull .env.local
   npm run snapshot     # in ra SANDBOX_SNAPSHOT_ID=snap_...
   ```
   Thêm `SANDBOX_SNAPSHOT_ID` vào Environment Variables. Bỏ qua bước này vẫn chạy được, nhưng có thể chỉ chấm được Python/JS (tùy image mặc định của Sandbox có sẵn JDK/gcc hay chưa; thiếu thì học viên nhận thông báo rõ ràng).
6. **Redeploy** (Deployments → ⋯ → Redeploy). Mở địa chỉ `https://<project>.vercel.app`, đăng nhập bằng admin ở bước 4.

> Vercel Sandbox tự xác thực bằng OIDC khi chạy trên Vercel, không cần token riêng. Sandbox tính phí theo mức dùng (CPU hoạt động, bộ nhớ, số lần tạo); xem trang Pricing của Vercel Sandbox và hạn mức gói của bạn trước kỳ thi đông người.

## Quy trình một buổi thi

1. Tab **Học viên**: tạo hàng loạt (dán `mssv,họ tên[,mật khẩu]`), tải CSV tài khoản để phát. Mật khẩu chỉ hiện một lần.
2. Tab **Đề thi** → **Tạo đề trống** (hoặc dán JSON, có nút điền đề mẫu). Mỗi bài có đề, giới hạn thời gian, điểm, danh sách test case. Đánh dấu "Test mẫu" cho test mà học viên được xem; test còn lại là test ẩn. **Lưu đề**.
3. Bấm **Đẩy đề**: đề hiện cho mọi học viên đang mở trang `/exam`, đồng hồ đếm ngược từ lúc đó. **+10 phút** để gia hạn, **Đóng đề** để kết thúc.
4. Theo dõi tab **Bảng điểm** (tự cập nhật 8 giây) và **Bài nộp**; tải CSV điểm.

Điểm một bài = điểm tối đa × số test đúng / tổng số test, lấy lần nộp cao nhất. Một lần chỉ có một đề đang mở (đẩy đề mới sẽ đóng đề cũ). Học viên nộp lại được không giới hạn trong giờ, mỗi lần cách nhau ít nhất 5 giây.

So sánh output: bỏ qua khác biệt về khoảng trắng và dòng trống (so từng token), giống checker mặc định của Codeforces.

## Chạy thử trên máy (không cần Vercel, không cần database)

```bash
npm install
cp .env.example .env.local   # điền ADMIN_PASSWORD, SESSION_SECRET; thêm JUDGE_MODE=local
npm run dev                  # http://localhost:3000
```
Không có `DATABASE_URL` thì dùng Postgres nhúng (PGlite) lưu ở `.data/`. `JUDGE_MODE=local` chạy code học viên **ngay trên máy bạn, không cách ly**, nên chỉ dùng để thử với code của chính bạn. Cần có `python3` (bắt buộc), và gcc/g++/javac/node nếu muốn thử các ngôn ngữ đó.

Kiểm thử tự động: chạy server rồi `node scripts/e2e.mjs http://localhost:3000 <admin> <mật khẩu>` (tạo dữ liệu thử, nên chạy trên DB trống).

## Giới hạn cần biết

- Học viên nộp đồng thời nhiều thì mỗi bài nộp mở một sandbox riêng; hãy kiểm tra giới hạn đồng thời của gói Vercel và thử với số máy thật trước buổi chính thức.
- Chống gian lận chỉ ở mức: giới hạn tần suất nộp, ghi lại toàn bộ bài nộp. Không giám sát trình duyệt học viên (khác với bản exe trước).
- Đề bài là văn bản thuần (chưa có công thức/ảnh). Dữ liệu đề dùng test dạng stdin/stdout, không có checker tùy biến (câu trả lời có nhiều đáp án đúng sẽ chấm sai).
- Giới hạn bộ nhớ: Python/C/C++ 768 MB không gian địa chỉ, Java/Node 256 MB heap; chưa báo riêng lỗi MLE.
