import js from "@eslint/js";
import tseslint from "typescript-eslint";

/**
 * Flat ESLint configuration.
 *
 * Enforces the constitution's quantitative rules:
 *  - Principle II:  files <= 300 lines, functions <= 50 lines, complexity <= 10
 *  - Principle II:  domain contexts are imported only through their public index.ts
 *  - Principle III: `any` is forbidden
 */
export default tseslint.config(
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "coverage/**",
      "dist/**",
      "playwright-report/**",
      "test-results/**",
      ".pnpm-store/**",
      ".pnpm-cache/**",
      "docs/diagrams/**",
      "next-env.d.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      complexity: ["error", 10],
      "max-lines-per-function": [
        "error",
        { max: 50, skipBlankLines: true, skipComments: true },
      ],
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/domain/*/internal/*", "../*/internal/*"],
              message:
                "Import a domain context through its public index.ts surface, not its internals (constitution, Principle II).",
            },
          ],
        },
      ],
    },
  },
  {
    // Hard file-length ceiling for bounded contexts.
    files: ["src/domain/**/*.{ts,tsx}"],
    rules: {
      "max-lines": [
        "error",
        { max: 300, skipBlankLines: true, skipComments: true },
      ],
    },
  },
  {
    files: ["**/*.test.ts", "tests/**/*.ts", "scripts/**/*.{ts,mjs}", "db/**/*.ts"],
    rules: {
      "max-lines-per-function": "off",
      "no-console": "off",
    },
  },
  {
    // Node scripts are plain ESM without TypeScript's ambient globals.
    files: ["scripts/**/*.{mjs,cjs}", "db/scripts/**/*.{mjs,cjs}", "db/seeds/**/*.{mjs,cjs}", "*.config.mjs"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
        Buffer: "readonly",
        __dirname: "readonly",
        __filename: "readonly",
      },
    },
  },
);
