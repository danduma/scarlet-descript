import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

export interface ScarletDesktopSession {
  port: number;
  url: string;
  token: string;
  dataDir: string;
}

export function resolveScarletDataDir(): string {
  if (process.env.SCARLET_DATA?.trim()) {
    return resolve(process.env.SCARLET_DATA.trim());
  }
  const home = homedir();
  const appSupport =
    process.env.SCARLET_APP_SUPPORT?.trim() ||
    (process.platform === "darwin"
      ? join(home, "Library", "Application Support", "com.forwardfuture.scarlet")
      : process.platform === "win32"
        ? join(process.env.APPDATA?.trim() || join(home, "AppData", "Roaming"), "com.forwardfuture.scarlet")
        : join(process.env.XDG_DATA_HOME?.trim() || join(home, ".local", "share"), "com.forwardfuture.scarlet"));

  try {
    const desktopJsonPath = join(appSupport, "desktop.json");
    if (existsSync(desktopJsonPath)) {
      const parsed = JSON.parse(readFileSync(desktopJsonPath, "utf8").replace(/^\uFEFF/, "")) as {
        dataDir?: unknown;
      };
      if (typeof parsed.dataDir === "string" && parsed.dataDir.trim() && isAbsolute(parsed.dataDir.trim())) {
        return parsed.dataDir.trim();
      }
    }
  } catch {
    // Fall back to default data directory
  }

  return join(appSupport, "data");
}

export function readScarletSession(): ScarletDesktopSession {
  const dataDir = resolveScarletDataDir();
  const sessionPath = join(dataDir, "desktop-session.json");
  if (!existsSync(sessionPath)) {
    throw new Error(
      `Scarlet desktop is not running (no session file at ${sessionPath}). Open Scarlet.app first.`
    );
  }
  const raw = JSON.parse(readFileSync(sessionPath, "utf8")) as { port?: unknown; token?: unknown };
  if (typeof raw.port !== "number" || typeof raw.token !== "string" || !raw.token) {
    throw new Error(`Invalid Scarlet desktop session at ${sessionPath}`);
  }
  return {
    port: raw.port,
    url: `http://127.0.0.1:${raw.port}`,
    token: raw.token,
    dataDir,
  };
}

export function resolveScarletEngineBinary(): string {
  if (process.env.SCARLET_ENGINE_BIN?.trim()) {
    return process.env.SCARLET_ENGINE_BIN.trim();
  }
  const candidates = [
    "/Applications/Scarlet.app/Contents/MacOS/scarlet-engine",
    "/Applications/Scarlet Early Access.app/Contents/MacOS/scarlet-engine",
  ];
  for (const bin of candidates) {
    if (existsSync(bin)) return bin;
  }
  throw new Error(
    "Could not find scarlet-engine binary. Install Scarlet.app or set SCARLET_ENGINE_BIN."
  );
}

export async function scarletFetch(
  path: string,
  init: RequestInit = {}
): Promise<{ res: Response; session: ScarletDesktopSession }> {
  const session = readScarletSession();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${session.token}`);
  const res = await fetch(`${session.url}${path}`, {
    ...init,
    headers,
  });
  return { res, session };
}

export async function scarletJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { res } = await scarletFetch(path, init);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Scarlet API ${path} failed (${res.status}): ${body.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}
