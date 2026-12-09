import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const identity = readFileSync(new URL("../src/lib/profile-identity.ts", import.meta.url), "utf8");

test("cada empresa tem identidade própria", () => {
  for (const token of ["#123B7A", "#E86A17", "flame-book", "music", "radar", "agency", "vehicle-tracking", "music-school"]) {
    assert.ok(identity.includes(token), token);
  }
});

test("paletas oficiais sem âmbar e estilo global", async () => {
  const { profileIdentity } = await import("../src/lib/profile-identity.ts").catch(() => ({}));
  const source = readFileSync(new URL("../src/lib/profile-identity.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /orange|#7A2E4D|#0F766E|#4F46E5/i);
  assert.match(source, /#111827/);
  assert.match(source, /#2563EB/);
  assert.match(source, /#EA580C/);
});
