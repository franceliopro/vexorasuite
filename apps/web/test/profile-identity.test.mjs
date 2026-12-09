import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const identity = readFileSync(new URL("../src/lib/profile-identity.ts", import.meta.url), "utf8");
const hero = readFileSync(new URL("../src/app/faeter-hero.tsx", import.meta.url), "utf8");

test("cada empresa tem identidade própria", () => {
  for (const token of ["#123B7A", "#E86A17", "flame-book", "music", "radar", "agency", "vehicle-tracking", "music-school"]) {
    assert.ok(identity.includes(token), token);
  }
  assert.doesNotMatch(hero, /FaeterGlyph|logoDataUrl/);
  assert.match(hero, /Faculdade · EJA · Cursos teológicos/);
});
