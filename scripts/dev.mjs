// Bağımlılıksız geliştirme sunucusu.
//
//   npm run dev     TypeScript'i izleme kipinde derler (src/ → site/js/) ve site/ klasörünü sunar
//   npm run serve   yalnızca sunar (derlenmiş dosyalar hazırsa)
//
// Adres: http://localhost:5173  (PORT ortam değişkeniyle değiştirilebilir)
// Sunucu tüm ağ arayüzlerini dinler; aynı ağdaki telefondan açılacak adres de konsola yazılır.

import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { extname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SITE_DIR = join(ROOT, "site");
const PORT = Number(process.env.PORT) || 5173;
const WATCH = !process.argv.includes("--no-watch");

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

if (WATCH) startTypeScriptWatcher();

createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { allow: "GET, HEAD" }).end();
    return;
  }
  const file = await resolveFile(request.url ?? "/");
  if (!file) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("bulunamadı");
    return;
  }
  response.writeHead(200, {
    "content-type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream",
    "cache-control": "no-store",
  });
  if (request.method === "HEAD") response.end();
  else createReadStream(file).pipe(response);
}).listen(PORT, () => {
  console.log(`\n  ekşi universe → http://localhost:${PORT}`);
  for (const { address, name } of lanAddresses()) {
    console.log(`  aynı ağdaki telefondan → http://${address}:${PORT}  (${name})`);
  }
  console.log("");
});

/** Wi-Fi/Ethernet IPv4 adresleri; WSL, Hyper-V, sanal makine ve VPN bağdaştırıcıları hariç. */
function lanAddresses() {
  const virtual =
    /vEthernet|WSL|Hyper-V|VirtualBox|VMware|Docker|Loopback|Bluetooth|Tailscale|ZeroTier|VPN|^utun|^docker|^br-|^veth/i;
  return Object.entries(networkInterfaces()).flatMap(([name, entries = []]) =>
    virtual.test(name)
      ? []
      : entries
          .filter(
            (entry) => entry.family === "IPv4" && !entry.internal && !entry.address.startsWith("169.254."),
          )
          .map((entry) => ({ address: entry.address, name })),
  );
}

/** İstek yolunu site/ içindeki bir dosyaya çevirir; site/ dışına çıkan ya da olmayan yollar için null. */
async function resolveFile(url) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url, "http://localhost").pathname);
  } catch {
    return null; // bozuk yüzde kodlaması
  }
  const candidate = resolve(SITE_DIR, `.${pathname}`);
  const fromSite = relative(SITE_DIR, candidate);
  if (fromSite.startsWith("..") || isAbsolute(fromSite)) return null; // site/ dışına çıkıyor
  try {
    const info = await stat(candidate);
    return info.isDirectory() ? resolveIndex(candidate) : candidate;
  } catch {
    return null;
  }
}

function resolveIndex(directory) {
  const index = join(directory, "index.html");
  return existsSync(index) ? index : null;
}

/** Projedeki TypeScript derleyicisini (yoksa npx ile) izleme kipinde başlatır. */
function startTypeScriptWatcher() {
  const localTsc = join(ROOT, "node_modules", "typescript", "bin", "tsc");
  const args = ["-p", ROOT, "--watch", "--preserveWatchOutput"];
  const child = existsSync(localTsc)
    ? spawn(process.execPath, [localTsc, ...args], { stdio: "inherit" })
    : spawn("npx", ["tsc", ...args], { stdio: "inherit", shell: process.platform === "win32" });
  const stop = () => child.kill();
  process.on("exit", stop);
  process.on("SIGINT", () => process.exit(0));
  process.on("SIGTERM", () => process.exit(0));
}
