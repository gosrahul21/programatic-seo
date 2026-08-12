import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.join(__dirname, 'db.json');

export interface DbSchema {
  users: Array<{ username: string; passwordHash: string }>;
  competitors: Array<{ id: string; domain: string; addedAt: string }>;
  knownUrls: Record<string, string[]>; // domain -> url[]
  settings: {
    cronExpression: string; // e.g. "0 0 * * *" for daily
  };
}

const DEFAULT_DB: DbSchema = {
  users: [
    { username: 'admin', passwordHash: 'password123' } // VERY mock
  ],
  competitors: [],
  knownUrls: {},
  settings: {
    cronExpression: '0 0 * * *' // daily at midnight by default
  }
};

export async function readDb(): Promise<DbSchema> {
  try {
    const data = await fs.readFile(DB_PATH, 'utf-8');
    return JSON.parse(data) as DbSchema;
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      await writeDb(DEFAULT_DB);
      return DEFAULT_DB;
    }
    throw error;
  }
}

export async function writeDb(data: DbSchema): Promise<void> {
  await fs.writeFile(DB_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

export async function getCompetitors() {
  const db = await readDb();
  return db.competitors;
}

export async function addCompetitor(domain: string) {
  const db = await readDb();
  if (db.competitors.find(c => c.domain === domain)) {
    return false; // Already exists
  }
  db.competitors.push({
    id: `comp_${Date.now()}`,
    domain,
    addedAt: new Date().toISOString()
  });
  if (!db.knownUrls[domain]) {
    db.knownUrls[domain] = [];
  }
  await writeDb(db);
  return true;
}

export async function getKnownUrls(domain: string): Promise<string[]> {
  const db = await readDb();
  return db.knownUrls[domain] || [];
}

export async function updateKnownUrls(domain: string, urls: string[]) {
  const db = await readDb();
  db.knownUrls[domain] = Array.from(new Set([...(db.knownUrls[domain] || []), ...urls]));
  await writeDb(db);
}

export async function getSettings() {
  const db = await readDb();
  return db.settings;
}

export async function updateSettings(settingsUpdate: Partial<DbSchema['settings']>) {
  const db = await readDb();
  db.settings = { ...db.settings, ...settingsUpdate };
  await writeDb(db);
}
