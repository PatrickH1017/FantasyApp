import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // Raw SQL only through Prisma's tagged-template form, which parameterizes everything.
  // The *Unsafe variants take a string and are the one place injection could come back
  // (DESIGN_NOTES §12). The generated client is ignored above; this covers our code.
  {
    files: ["src/**/*.{ts,tsx}", "scripts/**/*.ts"],
    ignores: ["src/generated/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[property.name=/Raw(Unsafe)$/]",
          message: "Use prisma.$queryRaw`…` / $executeRaw`…` (parameterized), never the Unsafe variants — see DESIGN_NOTES §12.",
        },
      ],
    },
  },
]);

export default eslintConfig;
