import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROUTE_ACCESS, canOpenRoute, canSeeRoute } from '../src/lib/navigation-access.ts';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const templates = read('../../api/src/operations/business-templates.ts');
const experience = read('../src/app/school-experience.tsx');
const page = read('../src/app/page.tsx');

// Módulos contratados da escola acadêmica (Faeter), como materializados pela API.
const faeter = {
  allowedModules: ['SCHOOL', 'INBOX', 'CALENDAR', 'FINANCE', 'AUTOMATION', 'CHANNELS', 'SETTINGS'],
  tenantKind: 'COMPANY',
  paymentProvider: 'INFINITEPAY',
};

test('Faeter vê a escola acadêmica e o InfinitePay contratado, sem Asaas forçado', () => {
  for (const label of ['Visão geral', 'Cadastros', 'Alunos', 'Cursos', 'Matrículas', 'Calendários', 'Atendimento', 'Chatbots', 'Workflows', 'Conexões', 'InfinitePay', 'Configurações']) {
    assert.equal(canOpenRoute(label, faeter), true, label);
  }
  assert.equal(canOpenRoute('Documentos', faeter), true);
  assert.equal(canOpenRoute('Asaas', faeter), false);
  assert.equal(canOpenRoute('Stripe', faeter), false);
});

test('módulos não contratados ficam ocultos e bloqueados para a Faeter', () => {
  for (const label of ['CRM', 'Tarefas', 'Planos e preços']) {
    assert.equal(canSeeRoute(label, faeter), false, label);
    assert.equal(canOpenRoute(label, faeter), false, label);
  }
});

test('Fermata (Asaas) e legado sem entitlements não são travados', () => {
  const fermata = { ...faeter, paymentProvider: 'ASAAS' };
  assert.equal(canOpenRoute('Asaas', fermata), true);
  assert.equal(canOpenRoute('InfinitePay', fermata), false);
  assert.equal(canOpenRoute('Cadastros', fermata), true);
  const legado = { allowedModules: [], tenantKind: 'COMPANY' };
  assert.equal(canOpenRoute('Atendimento', legado), true);
  assert.equal(canOpenRoute('Configurações', legado), true);
  assert.equal(canSeeRoute('Cadastros', legado), false);
});

test('perfil acadêmico da API tem navegação própria e alvos válidos', () => {
  assert.match(templates, /ACADEMIC_SCHOOL_PROFILE_OVERRIDES/);
  assert.match(templates, /section: 'ACADÊMICO'/);
  assert.match(templates, /label: 'Secretaria', target: 'Atendimento'/);
  assert.match(templates, /label: 'InfinitePay', target: 'InfinitePay'/);
  assert.match(templates, /if \(id === 'school'\) return \{.*ACADEMIC_SCHOOL_PROFILE_OVERRIDES/);
  for (const target of ['Cadastros', 'Alunos', 'Cursos', 'Matrículas', 'Calendários', 'Atendimento', 'Chatbots', 'Workflows', 'Conexões', 'Financeiro', 'InfinitePay', 'Asaas', 'Atendentes', 'Configurações']) {
    assert.ok(ROUTE_ACCESS[target], `alvo sem rota: ${target}`);
  }
});

test('home escolar distingue Faeter de Fermata sem semear música', () => {
  assert.match(page, /segmentId=\{segmentProfile\?\.id \|\| ""\}/);
  assert.match(experience, /const academic = segmentId === "school";/);
  assert.match(experience, /Secretaria acadêmica · cursos, matrículas, agenda e mensalidades/);
  assert.match(experience, /academic \? "Ex\.: Introdução ao tema da aula" : "Ex\.: Ritmo e afinação/);
});
