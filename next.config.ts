import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

const PLACEHOLDER_ENV_VALUES = new Set([
  "your-supabase-project-url",
  "your-supabase-anon-key",
  "your_supabase_url",
  "your_supabase_anon_key",
]);

function readEnvLocalOverrides(): Record<string, string> {
  try {
    const envLocalPath = path.join(process.cwd(), ".env.local");
    if (!fs.existsSync(envLocalPath)) return {};
    const content = fs.readFileSync(envLocalPath, "utf8");
    const parsed: Record<string, string> = {};
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIndex = line.indexOf("=");
      if (eqIndex <= 0) continue;
      const key = line.slice(0, eqIndex).trim();
      let value = line.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key) parsed[key] = value;
    }
    return parsed;
  } catch {
    return {};
  }
}

const envLocal = readEnvLocalOverrides();
const resolvedPublicEnv: Record<string, string> = {};
for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) {
  const current = process.env[key]?.trim();
  const isCurrentPlaceholder =
    !current || PLACEHOLDER_ENV_VALUES.has(current.toLowerCase());
  const localVal = envLocal[key]?.trim();
  if (
    isCurrentPlaceholder &&
    localVal &&
    !PLACEHOLDER_ENV_VALUES.has(localVal.toLowerCase())
  ) {
    process.env[key] = localVal;
    resolvedPublicEnv[key] = localVal;
  }
}

const isWindowsLocal = process.platform === "win32" && !process.env.VERCEL;

const nextConfig: NextConfig = {
  /* config options here */
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  allowedDevOrigins: ["**.run.app", "127.0.0.1", "localhost"],
  ...(Object.keys(resolvedPublicEnv).length > 0 ? { env: resolvedPublicEnv } : {}),
  ...(isWindowsLocal
    ? {
        experimental: {
          turbopackPluginRuntimeStrategy: "forceWorkerThreads",
        },
      }
    : {}),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
