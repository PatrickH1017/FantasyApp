import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-2xl font-bold">Not found</h1>
      <p className="mt-2 text-sm text-muted">
        That page doesn&apos;t exist — the player may not be tracked, or the thread was removed.
      </p>
      <Link href="/" className="mt-6 inline-block text-sm font-medium text-accent hover:underline">
        ← Back to all players
      </Link>
    </main>
  );
}
