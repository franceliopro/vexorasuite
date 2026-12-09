import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const read = (name) => fs.readFileSync(new URL(`../src/app/${name}`, import.meta.url), 'utf8');
const exp = read('school-experience.tsx');
const CHROMATIC = /\b(blue|sky|cyan|teal|emerald|green|lime|yellow|amber|orange|red|rose|pink|fuchsia|purple|violet|indigo|slate|gray|zinc|stone)-\d/;

test('Fermata somente preto/branco em cards/ícones/bordas', () => {
  const start = exp.indexOf(': [\n        { id: "home", label: "Início"');
  const block = exp.slice(start, exp.indexOf('];', start));
  assert.doesNotMatch(block, /blue|orange|emerald|rose|violet|sky|red|green|pink/);
  assert.match(block, /bg-neutral-900 text-white/);
  assert.match(exp, /tone=\{academic \?/);
});

test('tokens compartilhados viram mono para music-school e seguem coloridos para school', () => {
  const ui = read('school-ui.tsx');
  assert.match(ui, /export function schoolTwFor\(segmentId\?: string\)/);
  assert.match(ui, /segmentId === "music-school" \? monoSchoolTw : schoolTw/);
  assert.match(ui, /export function segmentClassName/);
  const tokens = ui.slice(ui.indexOf('export const schoolTw = {'), ui.indexOf('} as const;'));
  const mono = tokens.replace(/\b(blue|sky|cyan|teal|emerald|green|lime|yellow|amber|orange|red|rose|pink|fuchsia|purple|violet|indigo|slate|gray|zinc|stone)-(?=\d)/g, 'neutral-');
  assert.doesNotMatch(mono, CHROMATIC);
  assert.match(tokens, /bg-blue-600/, 'Faeter mantém a paleta colorida original');
  // Classes mono geradas em runtime precisam existir literalmente para o
  // scanner do Tailwind gerar o CSS (senão botão mono fica transparente).
  assert.match(ui, /MONO_CLASS_SAFELIST/);
  for (const cls of ['bg-neutral-600', 'hover:bg-neutral-700', 'text-neutral-700', 'border-neutral-600', 'focus:border-neutral-600']) {
    assert.ok(ui.includes(cls), `safelist mono sem ${cls}`);
  }
});

test('arquivos escolares compartilhados usam tokens por segmento, sem schoolTw cru', () => {
  for (const file of [
    'school-experience.tsx',
    'school-registry-workspace.tsx',
    'school-enrollments-workspace.tsx',
    'school-home-workspace.tsx',
    'school-student-record.tsx',
  ]) {
    const source = read(file);
    assert.match(source, /schoolTwFor\(segmentId\)/, `${file} sem tokens por segmento`);
    assert.doesNotMatch(source, /\bschoolTw\./, `${file} ainda usa schoolTw colorido direto`);
    if (file !== 'school-student-record.tsx') assert.match(source, /segmentClassName\(segmentId,/, `${file} sem classe inline por segmento`);
  }
  const page = read('page.tsx');
  assert.match(page, /<SchoolRegistryWorkspace[^>]*segmentId=\{segmentProfile\?\.id/);
  assert.match(page, /<SchoolEnrollmentsWorkspace[^>]*segmentId=\{segmentProfile\?\.id/);
  assert.match(exp, /<SchoolEnrollmentsWorkspace[^>]*segmentId=\{segmentId\}/);
  assert.match(exp, /<SchoolStudentRecord segmentId=\{segmentId\}/);
  const publicForm = read('m/[token]/page.tsx');
  assert.match(publicForm, /schoolTwFor\(segmentId\)/);
  assert.doesNotMatch(publicForm, /\bschoolTw\./);
});
