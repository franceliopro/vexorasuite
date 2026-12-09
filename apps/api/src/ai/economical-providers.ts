import { removedLlmProviders } from './llm-providers';
import { modelPrice } from "./model-prices";
import { AiProvider } from './ai.service';
import { providerApiKey } from './provider-credentials';
/** Only explicitly configured models; no unbounded escalation or guessed model IDs. */
export function economicalProviders(assistant: any, override?: any, integrations?: unknown, tenantId?: string, options: { explicitOnly?: boolean } = {}): AiProvider[] {
 const configured = [override?.model ? override : assistant.llm, ...(Array.isArray(assistant.fallbackModels) ? assistant.fallbackModels : [])].filter(Boolean);
 // Saved selections on removed providers never reach a removed endpoint: they are
 // dropped, and if nothing valid remains the tenant falls back to OpenRouter Free
 // (only when an OpenRouter key is actually configured; never a guessed paid model).
 const hadRemoved = configured.some(s => (removedLlmProviders as readonly string[]).includes(s.provider));
 const selections = configured.filter(s => !(removedLlmProviders as readonly string[]).includes(s.provider));
 if (hadRemoved && !selections.length) selections.push({ provider: 'openrouter', model: 'openrouter/free', tier: 'Econômico' });
 const policy=(integrations as any)?.aiCostPolicy;
 const free=(s:any)=>s.provider==='gemini'||s.provider==='openrouter'&&(s.model==='openrouter/free'||s.model?.endsWith(':free'));
 
 const rank:Record<string,number>={'Econômico':0,'Equilíbrio':1,'Inteligente':2};
 const seen=new Set<string>();
 return selections.filter(s=>!policy?.freeFirst||policy.allowPaidFallback||free(s)).sort((a,b)=>{
  const priority=(s:any)=>free(s)?1:2;
  const costA=a.provider==='openrouter'?modelPrice(a.model):null,costB=b.provider==='openrouter'?modelPrice(b.model):null;
  return (policy?.freeFirst?priority(a)-priority(b):0)||(costA!==null&&costB!==null?costA-costB:0)||(rank[a.tier]??9)-(rank[b.tier]??9);
 }).flatMap(s=>{
  const apiKey=['openrouter','openai','gemini','anthropic','muse'].includes(s.provider)?providerApiKey(s.provider,integrations,tenantId):undefined;
  const id=s.provider+':'+s.model;
  if(!apiKey||!s.model||seen.has(id))return [];seen.add(id);
  return [{provider:s.provider,model:s.model,apiKey,timeoutMs:20000,maxTokens:1200,...(s.provider==='openrouter'&&free(s)?{freeOnly:true}:{})} as AiProvider];
 }).slice(0,3);
}
