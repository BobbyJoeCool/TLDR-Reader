/**
 * auth.ts
 *
 * Works out who a request is from.
 *
 * Access mode (production): Cloudflare Access puts a signed JWT on every
 * request it lets through, in the `Cf-Access-Jwt-Assertion` header. The
 * server checks the signature against the team's public keys, that the token
 * hasn't expired, that it was issued by Bob's team domain, and that its
 * audience is this app's AUD tag (so a token for another Access app on the
 * same team can't be replayed here). Then it reads the email claim.
 *
 * Checking the token matters even behind the tunnel: other containers on the
 * server's shared `web` Docker network can reach the app directly, without
 * going through Access.
 *
 * Dev mode (local only; config.ts refuses it in production): every request is
 * the dev user, or the email in an `X-Dev-User` header (used by E2E tests to
 * give each test its own user).
 */

import type { Request, Response, NextFunction } from "express";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export type AuthResult = { ok: true; email: string } | { ok: false; reason: string };
export type Authenticator = (req: Request) => Promise<AuthResult>;

export const ACCESS_HEADER = "cf-access-jwt-assertion";

/**
 * @param keys - Key source; defaults to the team's published keys at
 *   `<teamDomain>/cdn-cgi/access/certs` (fetched and cached by jose). Tests
 *   pass a local key set.
 */
export function accessAuthenticator(opts: { teamDomain: string; audience: string; keys?: JWTVerifyGetKey }): Authenticator {
  const keys = opts.keys ?? createRemoteJWKSet(new URL(`${opts.teamDomain}/cdn-cgi/access/certs`));
  return async (req) => {
    const token = req.header(ACCESS_HEADER);
    if (!token) return { ok: false, reason: "missing access token" };
    try {
      const { payload } = await jwtVerify(token, keys, {
        issuer: opts.teamDomain,
        audience: opts.audience,
        algorithms: ["RS256"],
        clockTolerance: 5,
      });
      const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
      // Service tokens have no email; they aren't users of this app.
      if (!email) return { ok: false, reason: "token has no email" };
      return { ok: true, email };
    } catch (e) {
      return { ok: false, reason: `invalid access token (${(e as Error).name})` };
    }
  };
}

export function devAuthenticator(defaultEmail: string): Authenticator {
  return async (req) => {
    const override = req.header("x-dev-user")?.trim().toLowerCase();
    return { ok: true, email: override || defaultEmail };
  };
}

/**
 * Rejects unauthenticated requests with 401 and puts the email on
 * `res.locals.email` for everything after it.
 */
export function requireAuth(authenticate: Authenticator, log: (msg: string) => void = () => {}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const result = await authenticate(req);
    if (!result.ok) {
      log(`401 ${req.method} ${req.path}: ${result.reason}`);
      res.status(401).json({ error: "unauthenticated", message: "Sign in through Cloudflare Access to use TLDR Reader." });
      return;
    }
    res.locals.email = result.email;
    next();
  };
}
