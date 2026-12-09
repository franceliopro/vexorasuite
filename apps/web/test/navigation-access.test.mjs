import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  NAVIGATION_GROUPS,
  ROUTE_ACCESS,
  canOpenRoute,
  canSeeRoute,
  knownRouteTargets,
  providerVisible,
} from '../src/lib/navigation-access.ts';

const contracted = (modules, extra = {}) => ({ allowedModules: modules, tenantKind: 'COMPANY', ...extra });

test('todo alvo do menu existe na tabela única de rotas', () => {
  for (const group of NAVIGATION_GROUPS) {
    for (const item of group.items) {
      const target = item.target || item.label;
      assert.ok(ROUTE_ACCESS[target], `menu sem rota: ${target}`);
      for (const child of item.children || []) {
        const childTarget = child.target || child.label;
        assert.ok(ROUTE_ACCESS[childTarget], `submenu sem rota: ${childTarget}`);
      }
    }
  }
});

test('rota desconhecida e grupo sem tela são negados', () => {
  const ctx = contracted(['INBOX', 'CRM', 'AUTOMATION', 'SETTINGS']);
  assert.equal(canSeeRoute('Rota inventada', ctx), false);
  assert.equal(canOpenRoute('Rota inventada', ctx), false);
  assert.equal(canSeeRoute('Automação', ctx), true);
  assert.equal(canOpenRoute('Automação', ctx), false);
  assert.ok(!knownRouteTargets().includes('Automação'));
});

test('módulo não contratado some do menu e não abre', () => {
  const rastreabem = contracted(['INBOX', 'AUTOMATION', 'CHANNELS', 'FINANCE', 'SETTINGS']);
  assert.equal(canSeeRoute('Atendimento', rastreabem), true);
  assert.equal(canSeeRoute('CRM', rastreabem), false);
  assert.equal(canOpenRoute('CRM', rastreabem), false);
  assert.equal(canSeeRoute('Cadastros', rastreabem), false);
  assert.equal(canSeeRoute('Matrículas', rastreabem), false);
});

test('legado sem entitlements não trava, mas SCHOOL/PLANS continuam explícitos', () => {
  for (const ctx of [contracted([]), contracted(undefined), contracted(null)]) {
    assert.equal(canOpenRoute('Atendimento', ctx), true);
    assert.equal(canOpenRoute('CRM', ctx), true);
    assert.equal(canOpenRoute('Configurações', ctx), true);
    assert.equal(canSeeRoute('Cadastros', ctx), false);
    assert.equal(canSeeRoute('Planos e preços', ctx), false);
  }
});

test('escola contratada vê escola; plataforma não herda SCHOOL/PLANS', () => {
  const escola = contracted(['SCHOOL', 'FINANCE', 'SETTINGS'], { paymentProvider: 'INFINITEPAY' });
  assert.equal(canOpenRoute('Cadastros', escola), true);
  assert.equal(canOpenRoute('Matrículas', escola), true);
  assert.equal(canOpenRoute('InfinitePay', escola), true);
  assert.equal(canOpenRoute('Asaas', escola), false);
  const plataforma = contracted(['SCHOOL', 'PLANS', 'SETTINGS'], { tenantKind: 'PLATFORM', isPlatformAdmin: true });
  assert.equal(canSeeRoute('Cadastros', plataforma), false);
  assert.equal(canSeeRoute('Planos e preços', plataforma), false);
  assert.equal(canSeeRoute('CRM', plataforma), true);
});

test('só o provedor financeiro contratado aparece', () => {
  assert.equal(providerVisible('Asaas', 'ASAAS'), true);
  assert.equal(providerVisible('Stripe', 'ASAAS'), false);
  assert.equal(providerVisible('InfinitePay', 'INFINITEPAY'), true);
  assert.equal(providerVisible('Financeiro', 'INFINITEPAY'), true);
  assert.equal(providerVisible('Asaas', undefined), false);
});

test('widgets decorativos e artefatos acessórios foram removidos', () => {
  const root = new URL('../', import.meta.url);
  for (const file of ['src/app/dashboard-widgets.tsx', 'testout.txt', 'testout2.txt']) {
    assert.equal(fs.existsSync(new URL(file, root)), false, `${file} deveria ter sido removido`);
  }
  assert.equal(fs.existsSync(new URL('../studio/sbuild2.txt', root)), false, 'sbuild2.txt deveria ter sido removido');
  const page = fs.readFileSync(new URL('src/app/page.tsx', root), 'utf8');
  assert.doesNotMatch(page, /DashboardWidgets|dashboard-widgets/);
  assert.match(page, /navigation-access/);
});

test('matriz por empresa: Rastreabem enxuta, escolas sem CRM, Studio só Véxora', () => {
  const rastreabem = contracted(['INBOX','FINANCE','AUTOMATION','CHANNELS','SETTINGS'], { paymentProvider: 'ASAAS' });
  for (const ok of ['Atendimento','Financeiro','Asaas','Chatbots','Conexões']) assert.equal(canOpenRoute(ok, rastreabem), true, ok);
  for (const no of ['CRM','Documentos','Relatórios','Catálogo','Curso','InfinitePay','Stripe','Véxora Studio','Cadastros']) assert.equal(canSeeRoute(no, rastreabem), false, no);
  const faeter = contracted(['SCHOOL','INBOX','CALENDAR','FINANCE','AUTOMATION','CHANNELS','SETTINGS'], { paymentProvider: 'INFINITEPAY' });
  assert.equal(canOpenRoute('Documentos', faeter), true);
  assert.equal(canSeeRoute('Asaas', faeter), false);
  assert.equal(canSeeRoute('CRM', faeter), false);
  assert.equal(canSeeRoute('Véxora Studio', faeter), false);
  const fermata = contracted(['SCHOOL','CALENDAR','FINANCE','AUTOMATION','SETTINGS'], { paymentProvider: 'ASAAS' });
  assert.equal(canOpenRoute('Asaas', fermata), true);
  assert.equal(canSeeRoute('InfinitePay', fermata), false);
  const vexora = { allowedModules: ['INBOX','CRM','AUTOMATION','CHANNELS','CALENDAR','TASKS','FINANCE','MARKETING','SITES','EMAIL','REPORTS','CATALOG','PLANS','SETTINGS'], tenantKind: 'PLATFORM', paymentProvider: 'ASAAS' };
  assert.equal(canSeeRoute('Véxora Studio', vexora), true);
  assert.equal(canSeeRoute('Cadastros', vexora), false);
});
