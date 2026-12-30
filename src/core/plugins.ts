// Plugin loader. Every file src/plugins/**/<name>.plugin.ts is discovered automatically:
//
//   export const order = 50;                       // optional, lower installs first (default 100)
//   export default async function install(game: Game) { ... }
//
// One broken plugin never stops the game: failures are logged and recorded in game.pluginStatus.
// URL switches for testing: ?only=a,b loads just those plugins, ?skip=a,b leaves some out.
import type { Game } from './game';

interface PluginModule {
  default?: (game: Game) => void | Promise<void>;
  order?: number;
}

const modules = import.meta.glob<PluginModule>('../plugins/**/*.plugin.ts');
/** how long an install() that waits for a later model may keep the boot waiting */
const WAIT_GRACE_MS = 300;

interface Wanted {
  path: string;
  name: string;
  /** the module, or why it could not be loaded */
  mod: Promise<PluginModule | Error>;
}
let wanted: Wanted[] | null = null;

function begin(): Wanted[] {
  if (wanted) return wanted;
  const url = new URLSearchParams(location.search);
  const only = url.get('only')?.split(',').filter(Boolean) ?? null;
  const skip = new Set(url.get('skip')?.split(',').filter(Boolean) ?? []);
  wanted = Object.keys(modules)
    .map((path) => ({ path, name: path.split('/').pop()!.replace('.plugin.ts', '') }))
    .filter((p) => (only ? only.includes(p.name) : !skip.has(p.name)))
    .map((p) => ({ ...p, mod: modules[p.path]().catch((err: unknown) => (err instanceof Error ? err : new Error(String(err)))) }));
  return wanted;
}

/** Start downloading the plugins' code. The boot calls this in its first moment, long before it installs them. */
export function preloadPlugins(): void {
  begin();
}

export async function loadPlugins(game: Game, onProgress?: (done: number, total: number, name: string) => void): Promise<void> {
  const loaded = await Promise.all(
    begin().map(async (p) => {
      const mod = await p.mod;
      if (mod instanceof Error) {
        console.error(`[plugin] ${p.name} failed to load`, mod);
        game.pluginStatus[p.name] = 'load: ' + String(mod);
        return null;
      }
      return { path: p.path, name: p.name, mod };
    }),
  );
  const list = loaded
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .sort((a, b) => (a.mod.order ?? 100) - (b.mod.order ?? 100) || a.name.localeCompare(b.name));
  let done = 0;
  for (const p of list) {
    onProgress?.(done, list.length, p.name);
    const install = p.mod.default;
    if (typeof install !== 'function') {
      console.error(`[plugin] ${p.name} has no default export`);
      game.pluginStatus[p.name] = 'install: no default export';
      done++;
      continue;
    }
    // Far landmark models only arrive once the game runs. A plugin that awaits such a model inside its
    // install() would hold up the boot for ever, so after a short grace it is left to finish by itself
    // (status 'waiting' until then). Plugins should not rely on this: see "Models arrive while the game
    // runs" in docs/ENGINE.md.
    let askedAt = -1;
    let finished = false;
    game.heroes.onWait = () => (askedAt = performance.now());
    const run = (async () => install(game))().then(
      () => {
        finished = true;
        game.pluginStatus[p.name] = 'ok';
      },
      (err) => {
        finished = true;
        console.error(`[plugin] ${p.name} failed to install`, err);
        game.pluginStatus[p.name] = 'install: ' + String(err);
      },
    );
    while (!finished) {
      await Promise.race([run, new Promise<void>((r) => setTimeout(r, 40))]);
      if (!finished && askedAt >= 0 && performance.now() - askedAt > WAIT_GRACE_MS) {
        console.warn(`[plugin] ${p.name} waits for a model that loads later; the game starts without it`);
        game.pluginStatus[p.name] = 'waiting';
        break;
      }
    }
    done++;
  }
  game.heroes.onWait = null;
  onProgress?.(done, list.length, '');
}
