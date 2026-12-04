import "server-only";

import { redirect } from "next/navigation";
import { ensureUserGameAccount } from "@bk-games/db";

import { getRequestSession } from "@/lib/auth";

export async function getAuthenticatedGameEntry() {
  const session = await getRequestSession();

  if (!session) {
    redirect("/auth");
  }

  const gameAccount = await ensureUserGameAccount({
    userId: session.user.id,
    displayName: session.user.name,
  });

  return {
    initialWalletBalance: gameAccount.wallet.balance.toString(),
    userEmail: session.user.email,
    userName: session.user.name,
  };
}
