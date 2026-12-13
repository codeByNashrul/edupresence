import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

import FakultatifClient from "./fakultatif-client";

export const dynamic = "force-dynamic";

export default async function FakultatifPage() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login");
  }

  const actor = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      aktif: true,
      role: true,
    },
  });

  if (!actor?.aktif || actor.role !== "ADMIN") {
    redirect("/dashboard");
  }

  return (
    <FakultatifClient
      publicationEnabled={
        process.env.FAKULTATIF_PUBLISH_ENABLED === "true"
      }
    />
  );
}
