import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy } from 'wrangler';

const ROOT = fileURLToPath(new URL('..', import.meta.url).href);
const MIGRATIONS = join(ROOT, 'migrations');

/** Vraie base D1 locale, en mémoire, avec les migrations du projet. Réservé aux tests. */
export async function testDatabase(): Promise<{ db: D1Database; close: () => Promise<void> }> {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: join(ROOT, 'wrangler.jsonc'),
    persist: false,
  });
  const db = proxy.env.DB;
  for (const file of readdirSync(MIGRATIONS).sort()) {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8').replace(/^--.*$/gm, '');
    for (const statement of sql.split(';')) if (statement.trim()) await db.prepare(statement).run();
  }
  return { db, close: () => proxy.dispose() };
}
