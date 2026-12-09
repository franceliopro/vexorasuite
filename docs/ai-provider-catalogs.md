# Catálogos de IA

A interface oferece seletores por provedor e entrada manual de ID: OpenRouter, OpenAI, Google Gemini, Claude (Anthropic) e Muse (Meta Model API, opcional). Provedores fora dessa lista foram removidos em 07/12/2026, incluindo os locais Ollama/llama.cpp e a pesquisa externa paga (Brave/Tavily). A busca interna SearXNG permanece, pendente de prova de resultados em produção; uma seleção salva apontando para um provedor removido é descartada e, se não restar seleção válida, o atendimento cai explicitamente para o OpenRouter Free quando há chave OpenRouter configurada — nunca para um modelo pago presumido e nunca para o Muse como padrão silencioso.

As chaves são criptografadas com vínculo à empresa e ao provedor. Chave cadastrada não confirma validade ou saldo. Catálogos autenticados usam a chave da empresa atual, sem cache compartilhado. Serviços sem chave mostram indisponibilidade, sem inventar modelos ou preços. Preços desconhecidos não são exibidos como gratuitos. A política de prioridade gratuita continua bloqueando provedores pagos sem contingência autorizada; Claude e Muse são pagos e só executam quando selecionados explicitamente.

O seletor usa os catálogos oficiais, com paginação limitada para Claude. O catálogo OpenAI omite IDs conhecidos de áudio/imagem/realtime e outros endpoints; um ID listado não garante acesso ou compatibilidade com Chat Completions. O teste privado confirma a execução.

Muse entra via Meta Model API (`https://api.meta.ai/v1`, Chat Completions compatível com OpenAI, Bearer `MODEL_API_KEY`, modelo `muse-wonder-1.0` em preview). A política geográfica oficial da Meta não lista o Brasil entre os territórios restritos e restringe o Muse Wonder apenas na Coreia do Sul, mas a disponibilidade geral é controlada pela Meta por jurisdição: criar a chave em dev.meta.ai é a confirmação prática de acesso. Sem chave da empresa ou do servidor, o provedor aparece indisponível.

Validação automatizada: protocolos de geração e consumo, catálogos por empresa, falhas isoladas, ausência de dados secretos no retorno e política de custo. A implantação e o teste real devem ser confirmados separadamente.

Referências oficiais consultadas:
- https://developers.openai.com/api/reference/resources/models/methods/list
- https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create
- https://ai.google.dev/gemini-api/docs/openai
- https://platform.claude.com/docs/en/api/messages/create
- https://platform.claude.com/docs/en/api/models/list
- https://dev.meta.ai/docs/muse-wonder
- https://dev.meta.ai/docs/protocols/chat-completions
- https://dev.meta.ai/legal/geographic-use-policy
