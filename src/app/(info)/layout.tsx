// Shared prose styling for the static info pages (About, Contact, Privacy, Terms).
// Pages return plain <h1>/<h2>/<p>/<ul> and this layout styles them, so adding a new
// page is just a new folder with content — no classes to remember.
export default function InfoLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <article className="[&_h1]:text-2xl [&_h1]:font-bold [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_p]:mt-3 [&_p]:leading-relaxed [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_a]:text-accent [&_a]:underline-offset-2 hover:[&_a]:underline">
        {children}
      </article>
    </main>
  );
}
