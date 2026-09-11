// Prisma CLI config (migrate / generate / studio). The runtime client does NOT read this —
// it connects through the driver adapter in src/lib/prisma.ts.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Migrations need a direct (non-pooled) connection. Locally DATABASE_URL is usually
    // already direct; on Supabase/Vercel set DIRECT_URL to the session-mode/direct URL and
    // keep DATABASE_URL pointed at the transaction pooler for the app.
    url: process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"],
  },
});
