import path from "node:path";

export interface AppConfig {
  dataDir: string;
  webDir: string | null;
  version: string;
  host: string;
  port: number;
}

export function loadConfig(): AppConfig {
  const root = process.cwd();
  return {
    dataDir: path.resolve(process.env.DATA_DIR ?? path.join(root, "data")),
    webDir: process.env.WEB_DIR === "" ? null : path.resolve(process.env.WEB_DIR ?? path.join(root, "web", "dist")),
    version: process.env.APP_VERSION ?? "dev",
    host: process.env.HOST ?? "127.0.0.1",
    port: Number(process.env.PORT ?? 3000),
  };
}
