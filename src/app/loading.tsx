export default function Loading() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-6" aria-busy="true" aria-live="polite">
      <div className="mb-8 flex gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 w-44 animate-pulse rounded-xl bg-hover" />
        ))}
      </div>
      <div className="space-y-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-12 animate-pulse rounded-lg bg-hover" />
        ))}
      </div>
    </main>
  );
}
