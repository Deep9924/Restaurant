import { getDb, ensureSeeded } from "../lib/db";
getDb();
await ensureSeeded();
console.log("seeded");
