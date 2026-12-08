# Escopo operacional aprovado — Véxora

## Decisão de 2026-12-08 — Véxora inspirada no GoHighLevel, sem pontas soltas

As demandas mais recentes vencem divergências anteriores deste documento, sem perder o que já foi concluído (limpeza de Payload/Directus/Tauri/sites do núcleo, assinatura própria de contratos, fatia acadêmica da Faeter, financeiro por empresa). A Véxora não copia o GoHighLevel inteiro: extrai o que faz a operação funcionar ponta a ponta — captar → responder → qualificar → agendar → lembrar → follow-up → contratar/pagar → atender → medir.

Peças distintas, sem virar uma tela de IA confusa: **Pergunte a IA** (copiloto interno do usuário), **Agentes de IA/chatbot** (conversam com leads/clientes, qualificam e agendam), **AI Studio** (cria páginas, formulários e experiências de captação/agendamento) e **Assistente pessoal + copilot de conversa** preservados. O modelo Muse entra só como provedor opcional via Meta Model API, ao lado de OpenRouter, OpenAI, Gemini e Claude, com chave configurada e seleção explícita; o agente pessoal do proprietário não é embutido no produto. A camada de ações/API pronta para conector/MCP é o caminho para um agente externo autorizado agir com escopos, aprovação de ações críticas e auditoria — sem prometer catálogo oficial antes de existir caminho confirmado.

Modelo único: empresa com perfil e módulos contratados; pessoa/lead único por telefone, e-mail e IDs de canal, com origem/UTM/campanha/consentimento, responsável, etapa e próxima ação; conversa, oportunidade/caso, agendamento, tarefa, lembrete, automação, agente, contrato/pagamento e linha do tempo única ligados ao mesmo registro. Nenhum botão termina em beco: toda ação relevante atualiza o objeto, registra na linha do tempo, define a próxima ação ou encerra explicitamente o fluxo. Menus por perfil contratado: Rastreabem, Fermata, Faeter e Véxora agência não veem a mesma coisa; módulo não contratado some do menu e é negado na rota; empresa legada sem entitlements materializados não é travada antes de materializar seus módulos reais.

Removido nesta decisão: Widgets decorativos (relógio/clima/calendário) e artefatos acessórios confirmados. Agenda só para reunião de lead, atendimento de cliente ou compromisso da equipe, com responsável e vínculo real; Tarefas só como ação executável com responsável, prazo e conclusão; Lembretes só ligados a agendamento, tarefa, cobrança, contrato ou compromisso real. Automações começam por receitas prontas e configuráveis, não por builder genérico. Preservados: Zernio oficial, financeiro por empresa (Asaas, InfinitePay no modelo de link mensal gerado pela Véxora, Stripe oculto), SearXNG até teste real de resultados, e nenhum dado/tabela de produção é apagado sem fatia própria.

Ordem de implantação: Fatia 0 fundação sem pontas soltas (tabela única de rotas/menus/permissões/perfis, remoção de Widgets/artefatos, dedupe e linha do tempo do lead); Fatia 1 captação e atendimento; Fatia 2 agenda, tarefas, lembretes e follow-up; Fatia 3 chatbot e agentes de IA; Fatia 4 Pergunte a IA; Fatia 5 AI Studio de captação; Fatia 6 camada Muse/conector; Fatia 7 agência, campanhas e tráfego.

## Decisão de 2026-12-07 — perfis reais e remoção do desnecessário

A Véxora passa a operar com núcleo comum pequeno e perfil por empresa. Cada cliente vê somente o que contratou; módulo fora do perfil não aparece no menu e é bloqueado por permissão/entitlement. Referência de produto: um GoHighLevel mais simplificado e amigável, sem inventar janelas, campos ou funções.

Contextos reais: Rastreabem (atendimento, chatbot, multiatendentes e financeiro Asaas; CRM não é foco), Fermata (escola presencial: cobrança automática, financeiro completo, presença de aluno/professor, saldo de aulas, contratos e alunos por curso), Faeter (faculdade teológica/EJA: InfinitePay/assinaturas, ficha completa com presença/faltas/matérias e reposição, desistência/inadimplência, aulas do YouTube com login do aluno, prova com nota em tempo real e PDF via WhatsApp, PDF padronizado de aprovação EJA) e Véxora agência/matriz (sites, social media, tráfego, hospedagem Cloudflare, gestão de redes/contas de anúncios/Google, processos e atendimento próprios).

Remover: Payload/Directus como CMS paralelo, Tauri/desktop, verticais e segmentos sem cliente real, automação social completa antes de processo aprovado e sites de clientes dentro do núcleo do SaaS. Os sites `rastreabem`, `morbeckxcarvalhinho` e `altoaraguaiaimoveis`, além do `_template`, vivem no repositório privado `vexora-sites`; o site institucional de teste foi removido.

Subfatias Payload e Directus (2026-12-07): cliente, app `infra/payload`, workflows, script de migração e o cliente Directus saem do núcleo. O processo de submissões/formulário do Alto Araguaia ainda não foi implantado direito e será revisto depois; sem destino configurado, API e Worker falham explicitamente em vez de fingir registro. Nenhum dado ou tabela de produção é apagado nesta etapa: `SiteHubSubmissionDecision` e o campo legado `directusId` permanecem para uma fatia posterior de migração de banco.
O Zernio, usado hoje nas integrações oficiais, não faz parte desta fatia e seu caminho oficial fica preservado sem alteração.

Assinatura de contratos (2026-12-07): Documenso sai do fluxo novo e entra a assinatura própria da Véxora — canvas posicionando contratante e contratado, nome cursivo ou desenho com dedo/caneta, token por signatário, PDF final com hash e trilha de auditoria. Assinatura eletrônica simples, sem ICP-Brasil. Envelope antigo continua legível pelo webhook legado; stack Documenso, se existir em produção, só para exportação/desligamento após confirmar que não há envelope ativo.


Manter com escopo estreito: Stripe para futuros clientes em moeda estrangeira; OpenRouter, ChatGPT/OpenAI, Gemini, Claude/Anthropic e Muse via Meta Model API como provedor opcional explícito (nunca padrão caro silencioso). Ollama/llama.cpp e pesquisa externa paga (Brave/Tavily) foram removidos em 07/12/2026 sem evidência de funcionamento em produção; a busca interna SearXNG permanece pendente de prova de resultados em produção; telefonia apenas como ligação perdida/fora do horário gerando conversa no WhatsApp atendida por IA ou aguardando atendente conforme a regra da empresa, com SMS/RCS avaliados por provedor oficial. Automação social e gestão de tráfego Google/Meta/TikTok são ferramentas internas da agência, com dashboards compartilháveis e leads tratados na Véxora, não módulos expostos a todo cliente.

Esta decisão prevalece sobre trechos anteriores deste documento que reabram escopo contrário.

O proprietário aprovou enxugar código, banco e serviços para concluir a plataforma de atendimento.

Manter: WhatsApp e chat no site; atendimento com bot/IA e transferência humana; empresas/equipes/permissões; CRM/pipelines; tarefas; agenda; Asaas/cobrança; relatórios operacionais; Marketing com marca, referências, rascunhos, revisão manual, planejamento editorial e download.

Retirar: telefonia, SMS, disparos sem segmentação, anúncios pagos, WordPress, vídeo automático e publicação social automática/recorrente. Não retomar expansões verticais, troca de motores, integrações adicionais ou BI livre antes do aceite do núcleo.

**Atualização de 2026-11-23:** a restrição a expansões verticais era válida para o aceite do núcleo naquele momento. Os sistemas verticais — Escola de Música, Escola com provas/notas, Estética e Delivery — passaram a fazer parte do roadmap em `docs/plano-transicao-presenca-criativos.md` §13. Eles reaproveitam o núcleo e **não** retomam telefonia, SMS, anúncios, WordPress, vídeo automático nem publicação social automática.

**Reabertura de 26/11/2026:** o proprietário autorizou retomar telefonia/SMS e chamadas ao vivo com IA em fatias reversíveis e isoladas do núcleo. A primeira fatia entrega somente contrato e infraestrutura: webhook assinado por tenant, consentimento default-deny, idempotência, auditoria e Postgres separado em `apps/telephony` e `infra/telephony`. O contrato aceita `call.started`, `call.answered`, `call.missed`, `call.ended`, `call.failed`, `recording.ready` e `transcript.ready`, com `reason` opcional. O modo padrão é `TELEPHONY_MODE=simulation`; nenhuma chamada, mensagem, WhatsApp, SMS ou IA é executada pelo endpoint nesta fatia. Discagem, gravação, transcrição, IA em chamadas e SMS continuam dependendo de PR próprio/consentimento/APIs oficiais. Existe caminho de código idempotente para follow-up de `call.missed` por WhatsApp (desligado por padrão), mas execução real depende de deploy/configuração do telephony + API principal e evento do provedor/PABX - sem evidência de envio em produção, nunca scraping. Anúncios pagos, WordPress, vídeo automático e publicação social automática/recorrente continuam fora de escopo.

**Escopo de provedores de mensageria (27/11/2026):** as opções consideradas para SMS são Twilio, Zenvia, Infobip, Vonage e Sinch, com SMSGate self-hosted apenas como adaptador experimental/piloto. A escolha é por empresa e não herda credenciais da Véxora nem de outra empresa. RCS entra somente via provedor oficial/RBM; a Twilio documenta suporte no Brasil com remetente aprovado e fallback SMS. Nenhum provedor é considerado conectado, mensagem enviada ou entrega confirmada sem evidência da API e do webhook assinado.

## Ampliação aprovada de atendimento e CRM

O WhatsApp oficial via Zernio usa a caixa de entrada existente. Templates aprovados e campanhas segmentadas por WhatsApp e e-mail entram no escopo, junto com acompanhamento comercial por eventos do CRM. Usar permissões por empresa, registrar o consentimento por canal, respeitar descadastros e manter histórico por destinatário. Vincular respostas e resultados ao CRM quando houver evidência para a atribuição. A habilitação em uma empresa depende da configuração do canal e da validação do piloto. A limpeza histórica abaixo descreve a aposentadoria do fluxo anterior.

## Limpeza autorizada
Excluídos arquivos de campanhas/e-mail, gateways, renderização de vídeo, filas de Marketing e publicação automática, juntamente com dependências exclusivas e tabelas aposentadas. Histórico de criações/pesquisas de Marketing e mídias geradas são removidos na atualização. Marcas, referências, contatos, conversas, pagamentos e permissões permanecem.

A migração é transacional. Uma limpeza única da pasta privada remove apenas arquivos com os padrões de nomes usados pelos geradores antigos; não segue links simbólicos nem toca em arquivos de origem. Não apaga arquivos no Google Drive nem cancela publicações já aceitas por provedores externos.

Speaches (voz local) fica em perfil opcional local-ai, PgAdmin em maintenance, e FFmpeg sai da imagem da API. Isso não comprova que containers antigos já foram desligados: conferir a implantação e medir o consumo.

## Agenda no atendimento
Janela para consultar compromissos e agendar com o cliente atual, seguida de confirmação revisada na conversa. Não usar ausência de eventos em uma agenda como disponibilidade universal de toda a empresa.

## Chat no site
Mantido explicitamente no núcleo. A árvore de código consultada não comprovou um widget público completo. Exigir teste visitante → mensagem persistida → resposta → transferência humana antes de marcar como entregue.

## GOWS
Só testar isoladamente depois da estabilização, com outro número e sem alterar a sessão de produção. Medir recursos, reconexão, mídia e duplicações antes de decidir.

## Faeter — mensalidade InfinitePay e espécie (2026-12-07)

Decisão do Francélio: a Véxora é o motor de assinatura da Faeter. A API da
InfinitePay não expõe a recorrência do painel (Planos e Recorrências), então
cada competência é um link avulso do Checkout Integrado gerado pela Véxora,
enviado pelo WhatsApp e conciliado por webhook confirmado em
`/payment_check`. Não há débito automático: o aluno paga o link mensal ou em
espécie. "Recebi em espécie" confirma valor e data, marca a cobrança como
paga para atraso, lembretes e relatórios, registra quem marcou e pode ser
estornado com auditoria. Link pago depois da baixa em espécie vira
duplicidade auditável, sem sobrescrever a baixa. Depende em produção de:
empresa com provedor contratado InfinitePay, InfiniteTag/API Key configuradas
na integração, matrícula ativa com mensalidade e próximo vencimento,
telefone do aluno/responsável, sessão WhatsApp conectada e agendador ativo.
