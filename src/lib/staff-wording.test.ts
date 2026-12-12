import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const BANNED = /experienced baseball staff|\bour staff\b|\bbaseball staff\b|\bstaff (can|may|reviews|approves|has)\b/i;

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "legal") continue;
      found.push(...sourceFiles(full));
      continue;
    }
    if (/\.(ts|tsx|md)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) found.push(full);
  }
  return found;
}

test("product copy does not imply an experienced baseball staff", () => {
  const root = path.join(process.cwd(), "src");
  const hits: string[] = [];
  for (const file of sourceFiles(root)) {
    const text = readFileSync(file, "utf8");
    if (BANNED.test(text)) hits.push(path.relative(root, file));
  }
  assert.deepEqual(hits, []);
});
