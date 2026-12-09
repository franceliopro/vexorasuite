import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const appDir = new URL("../src/app/", import.meta.url);

test("interface usa Lucide, sem emoji como ícone (picker e brand preservados)", () => {
  const emoji = /[\u{1F300}-\u{1FAFF}]/u;
  const offenders = [];
  for (const name of fs.readdirSync(appDir)) {
    if (!name.endsWith(".tsx") || name === "emoji-catalog.ts") continue;
    const src = fs.readFileSync(path.join(appDir.pathname, name), "utf8");
    if (emoji.test(src)) offenders.push(name);
  }
  assert.deepEqual(offenders, []);
});
