import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { UserMenu } from "@/components/UserMenu";

export async function SiteHeader() {
  const user = await getCurrentUser();

  return (
    <header className="sticky top-0 z-10 border-b border-edge bg-card/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-3xl items-center gap-4 px-4">
        <Link href="/" className="text-lg font-bold tracking-tight">
          What<span className="text-accent">Now</span>
        </Link>
        <span className="hidden text-xs text-muted sm:inline">
          player-by-player fantasy buzz
        </span>
        <div className="ml-auto">
          <UserMenu user={user} />
        </div>
      </div>
    </header>
  );
}
