import { describe, it, expect, beforeAll } from "vitest";
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT, type JWTVerifyGetKey } from "jose";
import { accessAuthenticator, devAuthenticator } from "../../../server/auth";

const TEAM = "https://team.cloudflareaccess.com";
const AUD = "app-aud-tag";

let keys: JWTVerifyGetKey;
let privateKey: CryptoKey;
let otherPrivateKey: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey as CryptoKey;
  otherPrivateKey = (await generateKeyPair("RS256")).privateKey as CryptoKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256" };
  keys = createLocalJWKSet({ keys: [jwk] });
});

async function token(claims: Record<string, unknown> = {}, opts: { aud?: string; iss?: string; exp?: string | number; key?: CryptoKey } = {}) {
  return new SignJWT({ email: "Bob@Example.com", ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(opts.iss ?? TEAM)
    .setAudience(opts.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "1h")
    .sign(opts.key ?? privateKey);
}

const req = (headers: Record<string, string>) => ({ header: (n: string) => headers[n.toLowerCase()] }) as any;
const auth = () => accessAuthenticator({ teamDomain: TEAM, audience: AUD, keys });

describe("accessAuthenticator", () => {
  it("accepts a valid token and returns the email, lowercased", async () => {
    const r = await auth()(req({ "cf-access-jwt-assertion": await token() }));
    expect(r).toEqual({ ok: true, email: "bob@example.com" });
  });

  it("rejects a missing header", async () => {
    expect(await auth()(req({}))).toEqual({ ok: false, reason: "missing access token" });
  });

  it("rejects an expired token", async () => {
    const t = await token({}, { exp: Math.floor(Date.now() / 1000) - 60 });
    expect(await auth()(req({ "cf-access-jwt-assertion": t }))).toMatchObject({ ok: false, reason: expect.stringMatching(/JWTExpired/) });
  });

  it("rejects a token for another Access application (wrong AUD)", async () => {
    const t = await token({}, { aud: "some-other-app" });
    expect(await auth()(req({ "cf-access-jwt-assertion": t }))).toMatchObject({ ok: false, reason: expect.stringMatching(/JWTClaimValidationFailed/) });
  });

  it("rejects a token from another team (wrong issuer)", async () => {
    const t = await token({}, { iss: "https://evil.cloudflareaccess.com" });
    expect((await auth()(req({ "cf-access-jwt-assertion": t }))).ok).toBe(false);
  });

  it("rejects a token signed with a different key", async () => {
    const t = await token({}, { key: otherPrivateKey });
    expect((await auth()(req({ "cf-access-jwt-assertion": t }))).ok).toBe(false);
  });

  it("rejects garbage", async () => {
    expect((await auth()(req({ "cf-access-jwt-assertion": "not.a.jwt" }))).ok).toBe(false);
  });

  it("rejects a service token with no email", async () => {
    const t = await token({ email: undefined, common_name: "svc" });
    expect(await auth()(req({ "cf-access-jwt-assertion": t }))).toEqual({ ok: false, reason: "token has no email" });
  });
});

describe("devAuthenticator", () => {
  it("signs in as the default dev user", async () => {
    expect(await devAuthenticator("dev@local.test")(req({}))).toEqual({ ok: true, email: "dev@local.test" });
  });

  it("uses X-Dev-User when given", async () => {
    expect(await devAuthenticator("dev@local.test")(req({ "x-dev-user": " Tester@X.test " }))).toEqual({ ok: true, email: "tester@x.test" });
  });
});
