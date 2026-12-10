# Auditoria e redesenho premium por empresa — 2026-12-09

Direção aprovada por Francélio: menos cards decorativos, hierarquia clara com
uma ação principal, prioridades reais, assistente com aprovação, janelas
previsíveis (detalhe em painel lateral, formulário curto em modal, processo
longo em página), estados loading/vazio/erro/sucesso polidos, mobile
genuíno e cada empresa com personalidade e telas conforme suas ações reais
e módulos contratados, sem vazamento entre empresas.

## Personalidade por empresa (ações reais)
- Véxora (agência): leads, atendimento, contratos, sites/Studio, tráfego.
  Azul/branco. Studio/Traffic somente agência (PLATFORM).
- Faeter: turmas/coortes, chamada coletiva, alunos/prontuário, mensalidades
  InfinitePay, cursos teológicos/EJA, documentos, professor/aluno.
  Azul/laranja/vermelho/amarelo/branco.
- Fermata: aulas individuais, presença, aulas restantes, financeiro Asaas,
  contratos. Somente preto/branco.
- Rastreabem: atendimento, financeiro Asaas, chatbot e automações de
  cobrança. Sem CRM/documentos/relatórios/catálogo/curso.
  Laranja/azul/preto/branco.

## Achados priorizados
1. Home genérica compartilhada entre agência e Rastreabem, sem gating de
   conteúdo por módulo (CTA de fila sem INBOX, receita sem FINANCE) e com
   marca "Véxora Intelligence Engine" na home do cliente.
2. Loading/vazio/erro indistinguíveis: home afirmava "Tudo atendido" e
   escolas exibiam zeros/"nenhuma turma" antes da resposta ou após erro.
3. Primárias concorrentes e cards demais nas três homes; processos longos
   da Faeter (remarketing/EJA/certificado) dentro da home.
4. Dock mobile genérico com um botão na home e fallback escolar
   (Cadastros/Financeiro) para empresa sem SCHOOL/FINANCE.
5. Paleta Faeter fora do aprovado (emerald/violet/rose/sky); propostas da
   IA aguardando aprovação invisíveis fora de Agentes de IA.
6. Janelas sem regra visível; assistente pessoal fora do padrão de diálogo.

## Fatia 1 (esta PR)
- Estados honestos na Visão geral e na home escolar: skeleton com
  aria-busy, erro com "Tentar de novo" sem renderizar vazio falso, refresh
  sem zerar dados já carregados, erro escolar com role=alert.
- Uma ação principal na home genérica; Aparência só na sidebar; CTA da
  fila só com INBOX e KPI de receita só com FINANCE; sem marca interna na
  home do cliente.
- Dock mobile genérico coerente: Início / Conversas (com inbox) / Mais.
- Indicadores Faeter nos tons aprovados (azul/laranja/vermelho/amarelo).

## Próximas fatias (ordem por impacto/risco)

Fatia 1 implementada na PR #1644 (primeira tela confiável).

Fatia 2: propostas pendentes da IA como prioridade decidível na home (só para quem decide; some sem pendência, erro com retry).

Fatia 3: processos longos da Faeter em página Operações, home Faeter com 4 indicadores, Fermata sem hero/quick actions duplicadas e paleta Faeter só azul/laranja/vermelho/amarelo.

Fatia 4: home por empresa (agência x cliente) com ações gated por módulo/rota, KPI de contatos/agentes só na agência e fim do card externo por slug.

Fatia 5: janelas previsíveis — detalhe escolar em painel lateral com foco preso/retorno, formulário curto em modal descrito, processo longo em página (Operações) e assistente pessoal como painel acessível com Escape/foco.

Fatia 6: removidos dashboard-welcome/onboarding-checklist mortos, tokens hero escolares renomeados para pageHeader compacto e testes atualizados para ausência. Fatias premium concluídas; deploy/Dokploy e smoke por empresa seguem pendentes de evidência.
