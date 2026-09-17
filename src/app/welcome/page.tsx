import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm, SignUpForm } from "@/components/SignInForm";
import { getCurrentUser } from "@/lib/auth";
import { SITE } from "@/lib/site";
import { safeNextPath } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Sign in" };

type Props = { searchParams: Promise<{ next?: string; mode?: string }> };

export default async function WelcomePage({ searchParams }: Props) {
  const { next, mode } = await searchParams;
  const nextPath = safeNextPath(next);
  const signUpFirst = mode === "signup";

  // Already signed in — nothing to do here.
  if (await getCurrentUser()) redirect(nextPath);

  const signIn = (
    <section>
      <h2 className="text-lg font-semibold">Sign in</h2>
      <p className="mt-1 mb-4 text-sm text-muted">Welcome back.</p>
      <SignInForm next={nextPath} autoFocus={!signUpFirst} />
    </section>
  );

  const signUp = (
    <section>
      <h2 className="text-lg font-semibold">Create an account</h2>
      <p className="mt-1 mb-4 text-sm text-muted">
        Your username is yours alone — nobody else can post under it.
      </p>
      <SignUpForm next={nextPath} autoFocus={signUpFirst} />
    </section>
  );

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-bold">Sign in to {SITE.name}</h1>
      <p className="mt-2 mb-8 text-sm text-muted">
        Reading is open to everyone. An account is only for posting, voting, commenting,
        keeping a list of your players, and alerts.
      </p>

      {signUpFirst ? signUp : signIn}

      <div className="my-10 flex items-center gap-3 text-xs uppercase tracking-wide text-muted">
        <span className="h-px flex-1 bg-edge" />
        {signUpFirst ? "already have an account?" : "new here?"}
        <span className="h-px flex-1 bg-edge" />
      </div>

      {signUpFirst ? signIn : signUp}
    </main>
  );
}
