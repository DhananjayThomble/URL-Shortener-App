import { z } from "zod";
import { MemberRole } from "./workspace.js";

export const AuthUser = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  emailVerified: z.boolean().optional(),
  initials: z.string(),
  role: MemberRole,
  /** The plan of the workspace this session is in (#966). The web gates
   *  paid-plan features — the Domains page's add form — on it via
   *  @snapurl/contract's `entitlementsFor`. A string because an operator sets
   *  plan names by hand and #970 will make the set editable. */
  plan: z.string(),
});
export type AuthUser = z.infer<typeof AuthUser>;

export const AuthSession = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  user: AuthUser,
});
export type AuthSession = z.infer<typeof AuthSession>;

export const LoginInput = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const RegisterInput = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().email(),
  password: z
    .string()
    .min(12, "Use at least 12 characters — length beats complexity")
    .max(200, "That's longer than we can hash"),
  /* #993 — the bot-protection challenge token the browser widget produces
     (Turnstile/hCaptcha). Optional in the contract because it is only required
     when the operator has turned a provider on (BOT_PROTECTION_PROVIDER != none,
     set from the admin panel): a self-hoster with protection off must still be
     able to register with no token. Bounded so an oversized blob cannot be used
     to push work onto the siteverify call. The server decides whether a missing
     or bad token is a refusal — the contract only carries it. */
  challengeToken: z.string().max(4096).optional(),
});
export type RegisterInput = z.infer<typeof RegisterInput>;

/* `workspaceId` (#668) is the workspace the caller is currently in. Access
   tokens are bound to one workspace (the `wid` claim), and once a user belongs
   to more than one, refresh has to know which to keep — otherwise every refresh
   would snap the session back to the default workspace. It is a HINT: the API
   honours it only if the user still has an active membership there, and falls
   back to the default otherwise (so a removed member is moved out on the next
   refresh). Optional so older clients keep working unchanged. */
export const RefreshInput = z.object({
  refreshToken: z.string().min(1),
  workspaceId: z.string().uuid().optional(),
});
export type RefreshInput = z.infer<typeof RefreshInput>;

/* ── Team invitations + workspace switching (#668) ─────────────────────────

   POST /auth/invite/accept consumes the token from the invitation email and
   answers with the joined workspace — deliberately NOT a token.

   Entering a workspace (after accepting, or from the switcher) is
   POST /auth/refresh with RefreshInput.workspaceId. #699: an earlier
   POST /auth/workspace minted a fresh access token from an access token
   alone, which let a session that had been signed out everywhere (or outlived
   a password reset) renew itself forever. Only the refresh path checks the
   refresh-token family for revocation, so it is the only way in. */
export const AcceptInviteInput = z.object({
  // 32 random bytes, base64url = 43 chars. The upper bound only stops an
  // oversized body from being hashed; it is not a format check.
  token: z.string().min(1).max(200),
});
export type AcceptInviteInput = z.infer<typeof AcceptInviteInput>;

export const AcceptedInvite = z.object({
  workspaceId: z.string(),
  /** The caller as they are in the joined workspace (role = the invited role). */
  user: AuthUser,
});
export type AcceptedInvite = z.infer<typeof AcceptedInvite>;

/** One row of the workspace switcher: a workspace the caller is an active member of. */
export const UserWorkspace = z.object({
  id: z.string(),
  name: z.string(),
  initials: z.string(),
  role: MemberRole,
  current: z.boolean(),
});
export type UserWorkspace = z.infer<typeof UserWorkspace>;

/** Machine-readable reasons POST /auth/invite/accept can refuse. Each is a
 *  distinct HTTP status + `code` so the /invite page can say exactly what to
 *  do. None of them reveal anything about an email address: the endpoint is
 *  keyed on the secret token, never on an email. */
export const InviteErrorCode = z.enum([
  "invite_invalid", // 404 — no such token (or the invitation was revoked)
  "invite_expired", // 410 — older than 7 days
  "invite_used", // 409 — already accepted
  "already_member", // 409 — the user is already active in that workspace
  "invite_email_mismatch", // 403 — signed in as a different email than invited
  "email_unverified", // 403 — the account's email is not verified yet
]);
export type InviteErrorCode = z.infer<typeof InviteErrorCode>;

export const TokenPair = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
});
export type TokenPair = z.infer<typeof TokenPair>;

/* G6 — Member.twoFactor was rendered by the team page with no flow behind it.

   Login now has two possible shapes. Without 2FA it returns a session, exactly
   as before, so the existing frontend keeps working. With 2FA it returns a
   challenge instead, and the client posts the code to /auth/2fa/verify. */
export const TotpChallenge = z.object({
  challenge: z.literal("totp"),
  challengeToken: z.string(),
});
export type TotpChallenge = z.infer<typeof TotpChallenge>;

export const LoginResult = z.union([AuthSession, TotpChallenge]);
export type LoginResult = z.infer<typeof LoginResult>;

export const TotpSetup = z.object({
  /** Feed this to a QR renderer. The frontend already ships `qrcode`. */
  otpauthUri: z.string(),
  secret: z.string(),
});
export type TotpSetup = z.infer<typeof TotpSetup>;

export const TotpEnableInput = z.object({ code: z.string().regex(/^\d{6}$/, "Six digits") });
export type TotpEnableInput = z.infer<typeof TotpEnableInput>;

/** Ten single-use codes, shown once. Without these a lost phone is a lost account. */
export const TotpRecoveryCodes = z.object({ recoveryCodes: z.array(z.string()) });
export type TotpRecoveryCodes = z.infer<typeof TotpRecoveryCodes>;

export const TotpVerifyInput = z.object({
  challengeToken: z.string(),
  /** A six-digit TOTP code, or one of the recovery codes. */
  code: z.string().min(6).max(40),
});
export type TotpVerifyInput = z.infer<typeof TotpVerifyInput>;

export const TotpDisableInput = z.object({ password: z.string().min(1) });
export type TotpDisableInput = z.infer<typeof TotpDisableInput>;

/* The two 401 messages POST /auth/2fa/disable sends when it rejects the CREDENTIAL
   (AuthService.disableTotp). The route is authenticated, so any other 401 on it —
   the guard's expired-token or missing-header text — is a session problem and
   should be refreshed and retried. The client matches these POSITIVELY: if a new
   credential message is added to disableTotp, add it here and to the list below
   (#646). */
export const TOTP_DISABLE_WRONG_PASSWORD_MESSAGE = "That password isn't right.";
export const TOTP_DISABLE_NO_PASSWORD_MESSAGE =
  "This account signs in with a provider and has no password, so two-factor authentication can't be turned off this way.";

const TOTP_DISABLE_CREDENTIAL_MESSAGES: ReadonlySet<string> = new Set([
  TOTP_DISABLE_WRONG_PASSWORD_MESSAGE,
  TOTP_DISABLE_NO_PASSWORD_MESSAGE,
]);

/** True when a 401 message from POST /auth/2fa/disable is the server rejecting the
 *  password (or the account having none), rather than an expired/missing session. */
export function isTotpDisableCredentialRejection(message: string): boolean {
  return TOTP_DISABLE_CREDENTIAL_MESSAGES.has(message.trim());
}

/**
 * Sign in with an ID token obtained from Google or Apple in the browser.
 *
 * The token, not an authorization code: the browser SDKs already return a
 * signed ID token, and taking it directly avoids needing a client *secret*
 * server-side — which Apple only issues as a JWT you must sign yourself and
 * rotate twice a year.
 *
 * The response is the same shape as password login, including the TOTP
 * challenge: a second factor the user turned on is not skipped because the
 * first factor came from somewhere else.
 */
/* #263 — the ID token alone is a bearer credential for as long as it is
   valid (about an hour for Google), so anyone who obtains one — a compromised
   client, a logged URL, a leaky proxy — can replay it here and get a session.
   `nonce` is generated fresh per sign-in attempt and embedded in the
   provider's authorize request; OAuthService requires the returned token's
   `nonce` claim to match it, which a replayed token minted for a different
   attempt cannot. Required, not optional: there is no released version of
   this endpoint that ever accepted an unbound token from a real caller. */
export const OAuthSignInInput = z.object({
  provider: z.enum(["google", "apple"]),
  idToken: z.string().min(1),
  nonce: z.string().min(16).max(256),
  /* #993 — same bot-protection challenge token as RegisterInput. Carried on
     every OAuth sign-in but only consulted on the NEW-ACCOUNT branch (a
     first-time Google/Apple user), because that is the sign-up path the gate
     protects; an existing user signing in is never challenged. Optional for the
     same reason: no token is needed when the provider switch is off. */
  challengeToken: z.string().max(4096).optional(),
});
export type OAuthSignInInput = z.infer<typeof OAuthSignInInput>;

/* G2 — logout was client-side only, so the refresh token stayed valid for its
   full 30-day life after the user signed out. This revokes the whole family. */
export const LogoutInput = z.object({
  refreshToken: z.string().min(1),
  /** Revoke every session for this user, not just this device. */
  allDevices: z.boolean().default(false),
});
export type LogoutInput = z.infer<typeof LogoutInput>;

/* P0 — account recovery. A user who forgets their password had no way back in:
   there was no reset flow at all. Two endpoints. The REQUEST step must return
   the SAME response whether or not the email has an account — otherwise it
   becomes an account-enumeration oracle, the same reason login uses a dummy
   hash. The CONFIRM step consumes a single-use, hashed, time-limited token and
   revokes every existing session for the user (a reset is also a "sign out
   everywhere"). */
export const PasswordResetRequestInput = z.object({
  email: z.string().email(),
});
export type PasswordResetRequestInput = z.infer<typeof PasswordResetRequestInput>;

export const PasswordResetConfirmInput = z.object({
  token: z.string().min(1),
  password: z
    .string()
    .min(12, "Use at least 12 characters — length beats complexity")
    .max(200, "That's longer than we can hash"),
});
export type PasswordResetConfirmInput = z.infer<typeof PasswordResetConfirmInput>;

/* P0 — email verification. A password-registered user starts unverified
   (users.email_verified_at is null); an OAuth user is already verified by the
   provider. `verify` consumes a single-use hashed token; `resend` re-issues
   one and, like password-reset request, returns the same response regardless
   of whether the address exists or is already verified — no enumeration. */
export const EmailVerifyInput = z.object({
  token: z.string().min(1),
});
export type EmailVerifyInput = z.infer<typeof EmailVerifyInput>;

export const EmailVerifyResendInput = z.object({
  email: z.string().email(),
});
export type EmailVerifyResendInput = z.infer<typeof EmailVerifyResendInput>;
