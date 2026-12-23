/**
 * End-to-end coverage for the credential sign-up and sign-in that a
 * self-hosted install depends on, driven through the real Better Auth mount
 * against the real Drizzle schema and a migrated Postgres.
 *
 * The Drizzle adapter checks the configured model against the actual table.
 * Missing fields or required columns left unwritten can block all sign-ins.
 * Exercise the migrated schema and the issuer namespaces on existing accounts.
 */

import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authAccounts, authUsers, authVerifications, createDb } from "@paperclipai/db";
import {
  getEmbeddedPostgresTestSupport,
  startEmbeddedPostgresTestDatabase,
} from "./helpers/embedded-postgres.js";
import { createBetterAuthHandler, createBetterAuthInstance } from "../auth/better-auth.js";
import type { Config } from "../config.js";

const ORIGIN = "http://127.0.0.1:41999";
const EMAIL = "founder@example.com";
const PASSWORD = "correct-horse-battery-staple";

// Migration 0230 assigned this namespace to existing password accounts.
const CREDENTIAL_ISSUER = "local:credential";

const embeddedPostgresSupport = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = embeddedPostgresSupport.supported ? describe : describe.skip;

function testConfig(): Config {
  // Only the auth-relevant fields are read by `createBetterAuthInstance`; the
  // rest of `Config` describes storage, backups, and scheduling that the Better
  // Auth instance never looks at.
  return {
    deploymentMode: "authenticated",
    deploymentExposure: "private",
    authBaseUrlMode: "explicit",
    authPublicBaseUrl: ORIGIN,
    authDisableSignUp: false,
    allowedHostnames: ["127.0.0.1"],
    port: 41999,
  } as unknown as Config;
}

function sessionCookies(response: request.Response): string[] {
  const raw = response.headers["set-cookie"];
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return cookies.filter((cookie) => cookie.includes("session_token"));
}

describeEmbeddedPostgres("Better Auth credential sign-up against the real schema", () => {
  let database: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;
  let db!: ReturnType<typeof createDb>;
  let app!: express.Express;
  const originalEnv = {
    secret: process.env.BETTER_AUTH_SECRET,
    rateLimit: process.env.PAPERCLIP_AUTH_RATE_LIMIT_ENABLED,
  };

  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET = "better-auth-secret-for-credential-signup-tests";
    // The rate limiter is on by default in `authenticated` mode and would score
    // the sign-up and sign-in this suite issues back to back.
    process.env.PAPERCLIP_AUTH_RATE_LIMIT_ENABLED = "false";

    database = await startEmbeddedPostgresTestDatabase("paperclip-better-auth-signup-");
    db = createDb(database.connectionString);

    const auth = createBetterAuthInstance(db, testConfig(), [ORIGIN]);
    app = express();
    // Mounted exactly as `createApp` mounts it, and with no body parser in
    // front of it: Better Auth reads the raw request body itself.
    app.all("/api/auth/{*authPath}", createBetterAuthHandler(auth));
  }, 30_000);

  afterAll(async () => {
    await database?.cleanup();
    if (originalEnv.secret === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = originalEnv.secret;
    if (originalEnv.rateLimit === undefined) delete process.env.PAPERCLIP_AUTH_RATE_LIMIT_ENABLED;
    else process.env.PAPERCLIP_AUTH_RATE_LIMIT_ENABLED = originalEnv.rateLimit;
  });

  it("creates the user and its credential account, then signs that user in", async () => {
    const signUp = await request(app)
      .post("/api/auth/sign-up/email")
      .set("origin", ORIGIN)
      .send({ email: EMAIL, password: PASSWORD, name: "Founder", issuer: "https://untrusted.example.invalid" });

    // A missing `account` column fails here with a 500 and an empty body.
    expect(signUp.status).toBe(200);
    expect(signUp.body?.user?.email).toBe(EMAIL);

    // Sign-up has to leave a usable account row behind. A half-created user —
    // a `user` row with no `account` — cannot sign in, cannot sign up again,
    // and cannot reset its password.
    const accounts = await db.select().from(authAccounts);
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({
      providerId: "credential",
      issuer: CREDENTIAL_ISSUER,
    });
    expect(accounts[0]?.password).toBeTruthy();

    const signIn = await request(app)
      .post("/api/auth/sign-in/email")
      .set("origin", ORIGIN)
      .send({ email: EMAIL, password: PASSWORD });

    expect(signIn.status).toBe(200);
    expect(signIn.body?.user?.email).toBe(EMAIL);
    expect(sessionCookies(signIn).length).toBeGreaterThan(0);
  });

  it("isolates existing credentials by issuer during sign-in, password change and reset", async () => {
    const userId = "existing-user";
    const email = "existing@example.invalid";
    const now = new Date();
    const foreignPassword = await hashPassword(PASSWORD);
    const localPassword = PASSWORD + "-local";
    const signIn = (password: string) => request(app)
      .post("/api/auth/sign-in/email")
      .set("origin", ORIGIN)
      .send({ email, password });

    await db.insert(authUsers).values({
      id: userId, name: "Existing", email, createdAt: now, updatedAt: now,
    });
    try {
      const key = { userId, accountId: userId, providerId: "credential", createdAt: now, updatedAt: now };
      // More than Better Auth's default 100-row join limit, before the local row.
      const foreign = Array.from({ length: 101 }, (_, index) => ({
        ...key, id: `foreign-${index}`, issuer: `https://other-${index}.example.invalid`, password: foreignPassword,
      }));
      await db.insert(authAccounts).values(foreign);
      const rejected = await signIn(PASSWORD);
      expect(rejected.status).toBe(401);
      expect(sessionCookies(rejected)).toHaveLength(0);

      await db.insert(authAccounts).values([
        { ...key, id: "local-account", issuer: CREDENTIAL_ISSUER, password: await hashPassword(localPassword) },
        { ...key, id: "social-account", providerId: "github", issuer: "local:oauth:github" },
      ]);
      const accepted = await signIn(localPassword);
      expect(accepted.status).toBe(200);
      expect(accepted.body.user.id).toBe(userId);
      const cookies = sessionCookies(accepted).map((cookie) => cookie.split(";")[0]);
      const linked = await request(app)
        .get("/api/auth/list-accounts")
        .set("origin", ORIGIN)
        .set("Cookie", cookies)
        .expect(200);
      expect(linked.body.map((account: { id: string }) => account.id).sort()).toEqual(["local-account", "social-account"]);
      for (const account of linked.body) expect(account).not.toHaveProperty("issuer");

      const newPassword = PASSWORD + "-changed";
      await request(app)
        .post("/api/auth/change-password")
        .set("origin", ORIGIN)
        .set("Cookie", cookies)
        .send({ currentPassword: PASSWORD, newPassword })
        .expect(400);
      await request(app)
        .post("/api/auth/change-password")
        .set("origin", ORIGIN)
        .set("Cookie", cookies)
        .send({ currentPassword: localPassword, newPassword })
        .expect(200);
      expect((await signIn(newPassword)).status).toBe(200);
      expect((await signIn(PASSWORD)).status).toBe(401);

      // Seed a one-time verification directly. The self-hosted auth config has no email sender.
      const token = "existing-user-reset";
      const reset = (password: string) => request(app)
        .post("/api/auth/reset-password")
        .set("origin", ORIGIN)
        .send({ token, newPassword: password });
      await db.insert(authVerifications).values({
        id: "test-reset", identifier: `reset-password:${token}`, value: userId, expiresAt: new Date(Date.now() + 60_000),
      });
      const resetPassword = PASSWORD + "-reset";
      expect((await reset(resetPassword)).status).toBe(200);
      expect((await reset(PASSWORD)).status).toBe(400);
      expect((await signIn(resetPassword)).status).toBe(200);
      expect((await signIn(newPassword)).status).toBe(401);
      const rows = await db.select().from(authAccounts).where(eq(authAccounts.userId, userId));
      const unchanged = rows.filter((account) => account.id.startsWith("foreign-"));
      expect(unchanged).toHaveLength(foreign.length);
      expect(unchanged.every((account) => account.password === foreignPassword)).toBe(true);
      expect(rows.find((account) => account.id === "social-account")?.password).toBeNull();
    } finally {
      await db.delete(authUsers).where(eq(authUsers.id, userId));
    }
  });
});
