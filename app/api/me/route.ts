import { NextResponse } from "next/server";
import { getSession, handle } from "@/lib/auth";

export const GET = handle(async () => {
  const u = await getSession();
  return NextResponse.json({ user: u });
});
