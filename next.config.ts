import os from "os";
import type { NextConfig } from "next";

function getLocalDevOrigins(): string[] {
  const origins = new Set<string>([
    "localhost",
    "*.localhost",
    "127.0.0.1",
    "0.0.0.0",
    "*.local",
    "*.lan",
    "192.168.*.*",
    "10.*.*.*",
    "100.*.*.*",
  ]);

  // RFC 1918 172.16.0.0/12
  for (let secondOctet = 16; secondOctet <= 31; secondOctet += 1) {
    origins.add(`172.${secondOctet}.*.*`);
  }

  try {
    const interfaces = os.networkInterfaces();
    for (const entries of Object.values(interfaces)) {
      if (!entries) continue;
      for (const entry of entries) {
        if (entry.family === "IPv4" && entry.address) {
          origins.add(entry.address);
        }
      }
    }
  } catch {
    // Ignore interface discovery errors in restricted environments
  }

  if (process.env.APP_URL) {
    try {
      origins.add(new URL(process.env.APP_URL).hostname);
    } catch {
      // Ignore invalid APP_URL
    }
  }

  if (process.env.ALLOWED_DEV_ORIGINS) {
    for (const raw of process.env.ALLOWED_DEV_ORIGINS.split(",")) {
      const trimmed = raw.trim();
      if (trimmed) origins.add(trimmed);
    }
  }

  return Array.from(origins);
}

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: getLocalDevOrigins(),
};

export default nextConfig;
// Force restart to load new environment variables and dependencies
