import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const exp = fs.readFileSync(new URL('../src/app/school-experience.tsx', import.meta.url), 'utf8');
test('Fermata somente preto/branco em cards/ícones/bordas', () => {
  const start = exp.indexOf(': [\n        { id: "home", label: "Início"');
  const block = exp.slice(start, exp.indexOf('];', start));
  assert.doesNotMatch(block, /blue|orange|emerald|rose|violet|sky|red|green|pink/);
  assert.match(block, /bg-neutral-900 text-white/);
  assert.match(exp, /tone=\{academic \?/);
});
