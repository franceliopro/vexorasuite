/** Fixed provider origins: credentials and prompts never follow caller-supplied endpoints. */
export const llmProviders = ['openrouter','openai','gemini','anthropic','muse'] as const;
/** Providers removed 2026-12-07: saved selections fall back explicitly (see economical-providers). */
export const removedLlmProviders = ['ollama','llama-cpp','deepseek','qwen','groq','vercel-gateway','nvidia'] as const;
export type LlmProvider = typeof llmProviders[number];

export const remoteProviders = {
 openrouter:{base:'https://openrouter.ai/api/v1',models:'https://openrouter.ai/api/v1/models?sort=pricing-low-to-high'},
 openai:{base:'https://api.openai.com/v1',models:'https://api.openai.com/v1/models'},
 gemini:{base:'https://generativelanguage.googleapis.com/v1beta/openai',models:'https://generativelanguage.googleapis.com/v1beta/openai/models'},
 anthropic:{base:'https://api.anthropic.com/v1',models:'https://api.anthropic.com/v1/models?limit=100'},
 // Muse via Meta Model API (dev.meta.ai): OpenAI-compatible Chat Completions, Bearer MODEL_API_KEY.
 muse:{base:'https://api.meta.ai/v1',models:'https://api.meta.ai/v1/models'}
} as const;
export function providerHeaders(provider:string,key:string):Record<string,string>{
 return provider==='anthropic'?{'x-api-key':key,'anthropic-version':'2023-06-01'}:{authorization:'Bearer '+key};
}
