import { Suspense } from "react";
import { redirect } from "next/navigation";

import { AuthForm } from "./auth-form";
import { AuthSessionFallback } from "./auth-session-fallback";
import { AuthShell } from "./auth-shell";
import { getRequestSession } from "@/lib/auth";

export default function AuthPage() {
  return (
    <AuthShell>
      <Suspense fallback={<AuthSessionFallback />}>
        <AuthSessionGate />
      </Suspense>
    </AuthShell>
  );
}

async function AuthSessionGate() {
  const session = await getRequestSession();

  if (session) {
    redirect("/");
  }

  return <AuthForm />;
}
