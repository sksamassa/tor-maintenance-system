import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,

  // Keep native and database packages out of the server bundle.
  //
  // @node-rs/argon2 ships a prebuilt .node binding, and pg/kysely must resolve as
  // ordinary node_modules packages. When Next bundles them, the binding can fail to
  // load at runtime — and because Auth.js turns any thrown error inside authorize()
  // into "invalid credentials", the symptom is a misleading login failure.
  serverExternalPackages: ["@node-rs/argon2", "pg", "kysely", "node-pg-migrate"],
};

export default nextConfig;
