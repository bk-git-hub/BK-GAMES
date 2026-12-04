import "server-only";

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { account, db, session, user, verification } from "@bk-games/db";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";

const authBaseUrl =
  process.env.BETTER_AUTH_URL ??
  process.env.NEXT_PUBLIC_APP_URL ??
  "http://localhost:3000";

const devTrustedOrigins =
  process.env.NODE_ENV === "production"
    ? []
    : [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://100.107.189.17:3000",
      ];

const trustedOrigins = Array.from(
  new Set(
    [
      authBaseUrl,
      process.env.NEXT_PUBLIC_APP_URL,
      ...devTrustedOrigins,
    ].filter((origin): origin is string => Boolean(origin)),
  ),
);

function createAuth() {
  const authSecret = process.env.BETTER_AUTH_SECRET;

  if (!authSecret) {
    throw new Error("BETTER_AUTH_SECRET is required.");
  }

  return betterAuth({
    appName: "BK Games",
    baseURL: authBaseUrl,
    basePath: "/api/auth",
    secret: authSecret,
    trustedOrigins,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user,
        session,
        account,
        verification,
      },
    }),
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
    },
    plugins: [nextCookies()],
  });
}

type Auth = ReturnType<typeof createAuth>;

let authInstance: Auth | undefined;

function getAuth() {
  authInstance ??= createAuth();

  return authInstance;
}

// Created on first use, so a build that only collects route modules runs
// without BETTER_AUTH_SECRET; any request that needs auth still requires it.
export const auth: Auth = new Proxy({} as Auth, {
  get(_target, property) {
    const instance = getAuth();
    const value: unknown = Reflect.get(instance, property, instance);

    return typeof value === "function" ? value.bind(instance) : value;
  },
  has(_target, property) {
    return Reflect.has(getAuth(), property);
  },
});

export type AuthSession = Auth["$Infer"]["Session"];

// The signed-in session for this request, or null. The request headers are
// read before auth is touched, so a build prerendering a caller defers it as
// dynamic rather than creating auth.
export async function getRequestSession() {
  const requestHeaders = await headers();

  return auth.api.getSession({ headers: requestHeaders });
}
