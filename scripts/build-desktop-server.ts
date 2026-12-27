import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { $ } from "bun";

const root = path.resolve(import.meta.dir, "..");
const tauriDir = path.join(root, "src-tauri");
const serverDir = path.join(tauriDir, "server");
const binariesDir = path.join(tauriDir, "binaries");

rmSync(serverDir, { recursive: true, force: true });
mkdirSync(serverDir, { recursive: true });
mkdirSync(binariesDir, { recursive: true });

await $`bun build src/desktop/server-entry.ts --target=bun --external sharp --outfile=${path.join(serverDir, "server.js")}`.cwd(
  root,
);
cpSync(path.join(root, "drizzle"), path.join(serverDir, "drizzle"), { recursive: true });

const webDist = path.join(root, "dist", "web");
if (existsSync(webDist)) {
  cpSync(webDist, path.join(serverDir, "dist", "web"), { recursive: true });
}

const sharp = await Bun.file(path.join(root, "node_modules", "sharp", "package.json")).json();
writeFileSync(
  path.join(serverDir, "package.json"),
  JSON.stringify({ private: true, dependencies: { sharp: sharp.version } }, null, 2),
);
await $`bun install --production`.cwd(serverDir);

const triple = (await $`rustc -vV`.text()).match(/host: (\S+)/)?.[1];
if (!triple) throw new Error("rustc did not report a host triple");
const extension = process.platform === "win32" ? ".exe" : "";
copyFileSync(process.execPath, path.join(binariesDir, `agatha-bun-${triple}${extension}`));
