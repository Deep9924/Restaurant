import { getDb, ensureSeeded } from "../lib/db/client";
getDb();
await ensureSeeded();
console.log("seeded");
