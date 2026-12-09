# Política de custo e modelos gratuitos

O módulo Agentes de IA oferece uma política por empresa: priorizar modelos gratuitos e permitir ou bloquear contingência paga. Quando a prioridade está ativa, a ordem é modelos OpenRouter gratuitos e Gemini → modelos pagos explicitamente configurados, somente se autorizados. O preset gratuito visível é `openrouter/free`. Pedidos gratuitos incluem limite de preço zero para entrada/saída, recusam provedores que coletam dados e desativam o plugin pago de busca. Não há compra de créditos nem troca automática para um modelo pago quando a contingência está bloqueada.

Em 07/12/2026 foram removidos os provedores locais de texto (Ollama/llama.cpp) e a pesquisa externa paga (Brave/Tavily), sem evidência de funcionamento em produção. Seleção salva nesses provedores é descartada com fallback explícito para o OpenRouter Free quando há chave configurada. A busca interna SearXNG permanece: a imagem é pinada por tag datada + digest no docker-compose.yml e a CI roda infra/searxng/smoke.py (POST igual ao da API): results não-vazio aprova; zero resultados só com engines externas indisponíveis vira warning + artefato searxng-smoke.json (status degraded, não prova busca útil); qualquer outra falha quebra a CI. Funcionamento em produção/Dokploy continua pendente de prova. Claude (Anthropic) e Muse (Meta Model API) são provedores pagos opcionais: só executam quando selecionados explicitamente, nunca como padrão silencioso.

A configuração anterior de outras empresas permanece preservada. A política também bloqueia voz OpenAI quando a contingência paga não está autorizada. Os limites diários, permissões e Skills continuam ativos.

Voz local usa Speaches em `LOCAL_VOICE_URL`, com as rotas compatíveis de transcrição e síntese. A voz portuguesa padrão é `pf_dora`, alterável por `LOCAL_TTS_VOICE`.

Regressões cobrem ordem de modelos, exclusão dos pagos, preço zero no OpenRouter, fallback de seleção removida, autorização da política e voz local.
