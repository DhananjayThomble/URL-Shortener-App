"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthShell, SessionCheck } from "@/components/auth/auth-shell";
import { GoogleButton, hasGoogleAuth } from "@/components/auth/google-button";
import { TwoFactorStep } from "@/components/auth/two-factor-step";
import { Button, Field, Input } from "@/components/ui";
import { plural } from "@/lib/plural";
import { useRedirectIfSignedIn, useRegister } from "@/lib/api/hooks";
import { signedInTarget, withNext } from "@/lib/safe-next";

/* Length limits mirror RegisterInput in @snapurl/contract and are also set as
   `maxLength` on the inputs below (#792): without them a 90-character name
   passed this form and came back as a raw server validation message. */
const NAME_MAX = 80;
const PASSWORD_MAX = 200;

const Schema = z.object({
  name: z
    .string()
    .min(2, "What should we call you?")
    .max(NAME_MAX, `Name must be ${plural(NAME_MAX, "character")} or fewer`),
  email: z.string().min(1, "Enter your email address").email("That doesn't look like an email address"),
  // Must match RegisterInput in @snapurl/contract. When this said 8, an
  // 8-character password passed client validation and then failed with a 400
  // from the API — the user saw a server error for something the form had
  // already told them was fine.
  password: z
    .string()
    .min(12, "Use at least 12 characters — length beats complexity")
    .max(PASSWORD_MAX, `Password must be ${plural(PASSWORD_MAX, "character")} or fewer`),
});
type Values = z.infer<typeof Schema>;

// useSearchParams (for ?next=, #668) needs a Suspense boundary during static
// prerender, same as reset-password/page.tsx.
export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterForm />
    </Suspense>
  );
}

function RegisterForm() {
  const router = useRouter();
  // e.g. back to the /invite link that sent a new user here (#668).
  const nextParam = useSearchParams().get("next");
  const signup = useRegister();
  const { register, handleSubmit, formState } = useForm<Values>({ resolver: zodResolver(Schema) });
  // #777 — already signed in? Verify the session and move on to `next`.
  const { checking } = useRedirectIfSignedIn(nextParam);
  // A returning 2FA user can press "Sign up with Google": show the code step.
  const [challengeToken, setChallengeToken] = useState<string | null>(null);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await signup.mutateAsync(values);
      router.push(signedInTarget(nextParam));
    } catch {
      /* surfaced from signup.error */
    }
  });

  if (checking) {
    return (
      <AuthShell title="Start free" sub="Checking your session…">
        <SessionCheck />
      </AuthShell>
    );
  }

  if (challengeToken) {
    return (
      <TwoFactorStep
        challengeToken={challengeToken}
        next={signedInTarget(nextParam)}
        onBack={() => setChallengeToken(null)}
      />
    );
  }

  return (
    <AuthShell title="Start free" sub="Start on the shared SnapURL domain. No card required.">
      {hasGoogleAuth ? (
        <>
          <GoogleButton text="signup_with" next={nextParam} onChallenge={setChallengeToken} />
          <div className="flex items-center gap-3 my-4">
            <span className="h-px flex-1 bg-line" />
            <span className="text-[11.5px] text-ink-3">or</span>
            <span className="h-px flex-1 bg-line" />
          </div>
        </>
      ) : null}
      {/* noValidate: the zod resolver is the one validator. Without it the
          browser's native bubble pre-empts the inline message for type="email"
          (#794), so a form showed two styles at once. */}
      <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-3.5">
        <Field label="Name" error={formState.errors.name?.message}>
          <Input {...register("name")} autoComplete="name" placeholder="Priya Raman" maxLength={NAME_MAX} />
        </Field>
        <Field label="Email" error={formState.errors.email?.message}>
          <Input {...register("email")} type="email" autoComplete="email" placeholder="you@company.com" />
        </Field>
        <Field label="Password" help="At least 12 characters." error={formState.errors.password?.message}>
          <Input {...register("password")} type="password" autoComplete="new-password" placeholder="••••••••" maxLength={PASSWORD_MAX} />
        </Field>
        {signup.isError ? <p className="text-[12.5px] text-bad m-0">{(signup.error as Error).message}</p> : null}
        <Button type="submit" variant="primary" size="lg" className="justify-center" disabled={signup.isPending}>
          {signup.isPending ? "Creating your workspace…" : "Create account"}
        </Button>
        {/* Wording is deliberately neutral — no consent checkbox and no "I agree"
            until the maintainer decides how consent should work (#794). */}
        <p className="text-[11.5px] text-ink-3 text-center m-0 leading-[1.6]">
          Your account is covered by the{" "}
          <Link href="/terms" className="text-accent font-semibold">
            Terms of Service
          </Link>{" "}
          and the{" "}
          <Link href="/privacy" className="text-accent font-semibold">
            Privacy Policy
          </Link>
          .
        </p>
        <p className="text-[12.5px] text-ink-3 text-center m-0">
          Already have an account?{" "}
          <Link href={withNext("/login", nextParam)} className="text-accent font-semibold">
            Sign in
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
