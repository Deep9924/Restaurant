#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const [command, target] = process.argv.slice(2);
const dataDir = process.env.TABLETAP_DATA_DIR || path.resolve("data");
const db = path.join(dataDir, "tabletap.db");
if (!target || !["backup", "restore"].includes(command)) {
  console.error("Usage: node scripts/backup-restore.mjs backup <file> | restore <file>");
  process.exit(2);
}
if (command === "backup") {
  fs.copyFileSync(db, target);
  console.log(`Backed up ${db} to ${target}`);
} else {
  if (!fs.existsSync(target)) throw new Error(`Backup not found: ${target}`);
  fs.mkdirSync(dataDir, { recursive: true });
  fs.copyFileSync(target, db);
  console.log(`Restored ${target} to ${db}`);
}
