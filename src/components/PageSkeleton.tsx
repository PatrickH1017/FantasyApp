/**
 * The grey bones a page shows while its data loads. Lives in a component because the
 * `loading.tsx` files that use it are deliberately scattered rather than one at the root:
 * a root-level loading.tsx wraps *every* route in a Suspense boundary, which makes Next
 * flush a 200 shell before the page has decided anything — and a staff-only page that
 * answers `notFound()` then can't set the 404 status any more. So each public area opts in
 * to the skeleton, and the gated areas (/mods, /fantasy) leave it off and answer honestly.
 */
export function PageSkeleton() {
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
