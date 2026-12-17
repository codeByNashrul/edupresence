import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { reportAccessStatus } from "@/lib/report-access";

export default async function ReportLayout({ children }: { children: ReactNode }) {
  const access = await reportAccessStatus(await auth());
  if (access === 401) redirect("/login");
  if (access !== 200) redirect("/dashboard");
  return children;
}
