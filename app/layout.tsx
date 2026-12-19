import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "CodeExam – Thi lập trình trực tuyến", description: "Hệ thống thi và chấm bài lập trình theo test case" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
