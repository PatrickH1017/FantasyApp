import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/PasswordResetForms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Reset password" };

type Props = { searchParams: Promise<{ token?: string }> };

export default async function ResetPasswordPage({ searchParams }: Props) {
  const { token } = await searchParams;

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-bold">Choose a new password</h1>
      {token ? (
        <>
          <p className="mt-2 mb-6 text-sm text-muted">
            This signs you out everywhere else, then signs you in here.
          </p>
          <ResetPasswordForm token={token} />
        </>
      ) : (
        <p className="mt-2 text-sm text-muted">
          This page needs the link from your reset email.{" "}
          <Link href="/forgot" className="text-accent hover:underline">
            Request one
          </Link>
          .
        </p>
      )}
    </main>
  );
}
