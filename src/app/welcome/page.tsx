import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/SignInForm";
import { getCurrentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Pick a name" };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function WelcomePage({ searchParams }: Props) {
  const { next } = await searchParams;
  const nextPath = safeNextPath(next);

  // Already signed in — nothing to do here.
  if (await getCurrentUser()) redirect(nextPath);

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-bold">Pick a name</h1>
      <p className="mt-2 mb-6 text-sm text-muted">
        That&apos;s it — no email, no password. Your name sticks to this browser for a year and
        shows next to what you post. Sign out and you&apos;ll start fresh with a new name.
      </p>
      <SignInForm next={nextPath} autoFocus />
    </main>
  );
}
