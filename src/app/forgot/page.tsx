import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "@/components/PasswordResetForms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-bold">Forgot your password?</h1>
      <p className="mt-2 mb-6 text-sm text-muted">
        Enter the email on your account and we&apos;ll send a link to choose a new one.
      </p>
      <ForgotPasswordForm />
      <p className="mt-8 text-sm text-muted">
        Remembered it?{" "}
        <Link href="/welcome" className="text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </main>
  );
}
