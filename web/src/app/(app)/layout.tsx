"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Sidebar, Topbar } from "@/components/app-shell";
import { CreateLinkDrawer } from "@/components/links/create-link-drawer";
import { PlatformBanner } from "@/components/platform-banner";
import { Button } from "@/components/ui";
import { ToastProvider } from "@/components/ui/toast";
import { NEW_LINK_QUERY_PARAM } from "@/lib/hero-shorten";
import {
  useBioPages,
  useDomains,
  useEmailVerificationSync,
  useLinks,
  useMe,
  useMembers,
  useResendEmailVerification,
  useWorkspaceChangeGuard,
} from "@/lib/api/hooks";
import { countedDomains, memberCounts } from "@/lib/plural";
import { loginRedirectFor } from "@/lib/safe-next";

/**
 * The gate for every authenticated route.
 *
 * Without this, an unauthenticated visit to /links mounted the whole shell and
 * fired five parallel requests that all 401'd, leaving the visitor looking at a
 * half-rendered dashboard full of errors instead of a sign-in page.
 *
 * The workspace queries live in AuthedShell rather than here on purpose: hooks
 * cannot be called conditionally, so the only way to stop them firing before we
 * know who the visitor is, is to not mount the component that owns them.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data: me, isPending, isError } = useMe();
  useEmailVerificationSync();
  // #699 — another tab (or a refresh fallback) moved the token to a different
  // workspace: drop everything cached for the old one.
  useWorkspaceChangeGuard();

  useEffect(() => {
    // `replace`, not `push` — a signed-out visitor should not be able to press
    // Back into a dashboard that cannot load.
    // #775 — carry the page they asked for as `?next=` so signing in (and the
    // 2FA step) lands back on it rather than on /links. loginRedirectFor runs
    // it through safeNext, so a crafted location cannot become an open redirect.
    if (isError) router.replace(loginRedirectFor(window.location));
  }, [isError, router]);

  if (isPending) return <Booting />;
  if (isError || !me) return null; // redirecting

  return (
    <ToastProvider>
      <AuthedShell verificationEmail={me.role === "owner" && me.emailVerified === false ? me.email : undefined}>
        {children}
      </AuthedShell>
    </ToastProvider>
  );
}

/** Shown only while the session check is in flight, so it should not flash. */
function Booting() {
  return (
    <div className="min-h-screen grid place-items-center" role="status" aria-live="polite">
      <span className="font-mono text-[12px] text-ink-3">Checking your session…</span>
    </div>
  );
}

function AuthedShell({ children, verificationEmail }: { children: React.ReactNode; verificationEmail?: string }) {
  const [creating, setCreating] = useState(false);
  // #660 — the destination to seed the create drawer with when it is opened
  // from the marketing hero's `/links?new=<url>` deep link. Cleared whenever
  // the drawer closes so a later manual "New link" opens blank.
  const [createDestination, setCreateDestination] = useState<string | undefined>(undefined);
  const { data: links } = useLinks();
  const { data: bio } = useBioPages();
  const { data: domains } = useDomains();
  const { data: members } = useMembers();

  const openCreate = useCallback(() => {
    setCreateDestination(undefined);
    setCreating(true);
  }, []);

  const openCreateWith = useCallback((destination: string) => {
    setCreateDestination(destination);
    setCreating(true);
  }, []);

  const counts = {
    links: links?.total,
    bio: bio?.length,
    // Sidebar badges count what the pages headline: usable domains, and people
    // who are members (a pending invite is not one) — see lib/plural.ts (#793).
    domains: domains ? countedDomains(domains).length : undefined,
    members: members ? memberCounts(members).active : undefined,
  };

  return (
    <div className="flex min-h-screen">
      <Suspense fallback={null}>
        <NewLinkDeepLink onOpen={openCreateWith} />
      </Suspense>
      <Sidebar onCreate={openCreate} counts={counts} />
      <div className="flex-1 min-w-0 flex flex-col">
        <Topbar counts={counts} onCreate={openCreate} />
        {/* #972 — the operator's site-wide banner, shown to every signed-in
            user above the page content. Renders nothing when none is set. */}
        <PlatformBanner />
        {/* --toast-inset is the height of whatever toasts are showing (components/ui/toast.tsx), so the
            bottom of the page can always be scrolled clear of them. */}
        <main className="flex-1 px-[14px] sm:px-[22px] pt-[26px] pb-[calc(60px+var(--toast-inset,0px))]">
          {verificationEmail && <EmailVerificationNotice email={verificationEmail} />}
          {children}
        </main>
      </div>
      <CreateLinkDrawer
        open={creating}
        initialDestination={createDestination}
        onClose={() => {
          setCreating(false);
          setCreateDestination(undefined);
        }}
      />
    </div>
  );
}

function EmailVerificationNotice({ email }: { email: string }) {
  const resend = useResendEmailVerification();
  return (
    <section aria-label="Email verification" className="mb-4 rounded-lg border border-line bg-wash-warn p-4">
      <h2 className="text-sm font-semibold text-ink">Verify your email to activate your links</h2>
      <p className="mt-1 text-sm text-ink-2">
        You can create links now. Visitors can follow them once you verify your email.
      </p>
      {resend.isSuccess ? (
        <p className="mt-3 text-sm text-ink-2" role="status">Check your inbox for a new verification link.</p>
      ) : (
        <Button
          className="mt-3"
          size="sm"
          disabled={resend.isPending}
          onClick={() => resend.mutate({ email })}
        >
          {resend.isPending ? "Sending…" : "Resend verification email"}
        </Button>
      )}
      {resend.isError && (
        <p className="mt-2 text-sm text-bad" role="alert">{resend.error.message}</p>
      )}
    </section>
  );
}

/**
 * Opens the create-link drawer prefilled with `?new=<url>` when a visitor
 * arrives from the marketing hero's Shorten box (#660), then drops the param
 * with router.replace so a refresh does not reopen the drawer. Only fires on
 * /links — the param is meaningless elsewhere, and the drawer is a /links
 * surface. Renders nothing; isolated so useSearchParams gets its own Suspense
 * boundary (mirrors ImportDeepLink on the links page).
 */
function NewLinkDeepLink({ onOpen }: { onOpen: (destination: string) => void }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const requested = params.get(NEW_LINK_QUERY_PARAM);
  useEffect(() => {
    if (requested === null || pathname !== "/links") return;
    onOpen(requested);
    router.replace("/links");
  }, [requested, pathname, onOpen, router]);
  return null;
}
