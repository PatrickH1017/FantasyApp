import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmEmailForm } from "@/components/ConfirmEmailForm";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Confirm your email" };

type Props = { searchParams: Promise<{ token?: string }> };

export default async function VerifyEmailPage({ searchParams }: Props) {
  const { token } = await searchParams;
  // Clicking the link from a phone that isn't signed in is normal, so the fallback has to
  // work for both: your own profile when we know you, the sign-in page when we don't.
  const user = await getCurrentUser();
  const home = user ? `/u/${user.id}#account` : "/welcome";

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-bold">Confirm your email</h1>
      {token ? (
        <>
          <p className="mt-2 mb-6 text-sm text-muted">
            One tap and this address is confirmed on your account.
          </p>
          <ConfirmEmailForm token={token} />
        </>
      ) : (
        <p className="mt-2 text-sm text-muted">
          This page needs the link from your confirmation email. You can send yourself a new one
          from <Link href={home} className="text-accent hover:underline">your account settings</Link>.
        </p>
      )}
    </main>
  );
}
