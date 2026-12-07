import { jest as jestGlobals } from "@jest/globals";
const jest = jestGlobals as any;

jest.unstable_mockModule('./provider-credentials',()=>({providerApiKey:(provider:string,root:any)=>root?.keys?.[provider]}));

let AiService: typeof import('./ai.service').AiService;
let modelCatalog: typeof import('./model-catalog').modelCatalog;
let economicalProviders: typeof import('./economical-providers').economicalProviders;
beforeAll(async()=>{
 ({AiService}=await import('./ai.service'));
 ({modelCatalog}=await import('./model-catalog'));
 ({economicalProviders}=await import('./economical-providers'));
});
describe('provider catalogs and execution',()=>{
 const env={...process.env};
 afterEach(()=>{process.env={...env};jest.restoreAllMocks();});
 it.each(['openai','gemini'] as const)('executes %s with its own fixed endpoint and token budget',async provider=>{
  const fetcher=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content:'ok'}}],usage:{prompt_tokens:2,completion_tokens:3,total_tokens:5}})));
  const providers=economicalProviders({llm:{provider,model:'selected'}},undefined,{keys:{[provider]:'tenant-key'}},'tenant');
  const result=await new AiService().generate([{role:'user',content:'test'}],providers);
  const [url,init]=fetcher.mock.calls[0]!,body=JSON.parse(init?.body as string);
  expect(String(url)).toContain(({openai:'api.openai.com',gemini:'generativelanguage.googleapis.com'})[provider]);
  expect((init?.headers as any).authorization).toBe('Bearer tenant-key');
  expect(body[provider==='openai'?'max_completion_tokens':'max_tokens']).toBe(1200);
  expect(init?.redirect).toBe('error');expect(result.provider).toBe(provider);expect(result.usage.totalTokens).toBe(5);
 });
 it('falls back explicitly to OpenRouter Free when the saved provider was removed',()=>{
  const providers=economicalProviders({llm:{provider:'ollama',model:'selected'}},undefined,{keys:{openrouter:'tenant-key'}},'tenant');
  expect(providers.map(x=>[x.provider,x.model,x.freeOnly])).toEqual([['openrouter','openrouter/free',true]]);
  // Without an OpenRouter key there is no invented fallback.
  expect(economicalProviders({llm:{provider:'groq',model:'selected'}},undefined,{keys:{}},'tenant')).toEqual([]);
  // A valid configured fallback wins over the removed primary.
  const withFallback=economicalProviders({llm:{provider:'deepseek',model:'selected'},fallbackModels:[{provider:'gemini',model:'gemini-3.8-flash'}]},undefined,{keys:{gemini:'k',openrouter:'k2'}},'tenant');
  expect(withFallback.map(x=>x.provider)).toEqual(['gemini']);
 });
 it('does not bypass free-only policy for a newly supported provider',()=>{
  const rootA={keys:{openai:'secret'},aiCostPolicy:{freeFirst:true,allowPaidFallback:false}};
  expect(economicalProviders({llm:{provider:'openai',model:'selected'}},undefined,rootA,'tenant')).toEqual([]);
  // Gemini via Google AI Studio entra na classe gratuita.
  const root={keys:{gemini:'secret'},aiCostPolicy:{freeFirst:true,allowPaidFallback:false}};
  expect(economicalProviders({llm:{provider:'gemini',model:'gemini-3.8-flash'}},undefined,root,'tenant').map(x=>x.provider)).toEqual(['gemini']);
 });
 it('converts Claude system instructions, images and usage without dropping context',async()=>{
  const fetcher=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({content:[{type:'text',text:'ok'}],usage:{input_tokens:2,output_tokens:3}})));
  const providers=economicalProviders({llm:{provider:'anthropic',model:'selected'}},undefined,{keys:{anthropic:'tenant-key'}},'tenant');
  const result=await new AiService().generate([{role:'system',content:'Tenant rules'},{role:'user',content:[{type:'text',text:'look'},{type:'image_url',image_url:{url:'https://example.test/image.png'}}]}],providers);
  const [url,init]=fetcher.mock.calls[0]!,body=JSON.parse(init?.body as string);
  expect(String(url)).toBe('https://api.anthropic.com/v1/messages');expect((init?.headers as any)['x-api-key']).toBe('tenant-key');
  expect(body.system).toBe('Tenant rules');expect(body.messages[0].content[1]).toEqual({type:'image',source:{type:'url',url:'https://example.test/image.png'}});
  expect(result).toMatchObject({text:'ok',provider:'anthropic',usage:{totalTokens:5}});
 });
 it('executes Muse only when explicitly selected with a Model API key',async()=>{
  const fetcher=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content:'ok'}}],usage:{prompt_tokens:2,completion_tokens:3,total_tokens:5}})));
  // Never a silent default: no selection, no Muse; free-only policy excludes it.
  expect(economicalProviders({},undefined,{keys:{muse:'k'}},'tenant')).toEqual([]);
  expect(economicalProviders({llm:{provider:'muse',model:'muse-wonder-1.0'}},undefined,{keys:{muse:'k'},aiCostPolicy:{freeFirst:true,allowPaidFallback:false}},'tenant')).toEqual([]);
  const providers=economicalProviders({llm:{provider:'muse',model:'muse-wonder-1.0'}},undefined,{keys:{muse:'tenant-key'}},'tenant');
  const result=await new AiService().generate([{role:'user',content:'test'}],providers);
  const [url,init]=fetcher.mock.calls[0]!;
  expect(String(url)).toBe('https://api.meta.ai/v1/chat/completions');
  expect((init?.headers as any).authorization).toBe('Bearer '+'tenant-key');
  expect(result.provider).toBe('muse');
 });
 it('uses each tenant key for catalog requests and never shares catalog results',async()=>{
  const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(url,init)=>{
   if(String(url).includes('api.openai.com'))return new Response(JSON.stringify({data:[{id:(init?.headers as any).authorization==='Bearer a'?'gpt-tenant-a':'gpt-tenant-b'}]}));
   return new Response(JSON.stringify({data:[]}));
  });
  delete process.env.LOCAL_VOICE_URL;
  const a=await modelCatalog({keys:{openai:'a'}},'a'),b=await modelCatalog({keys:{openai:'b'}},'b');
  expect(a.models.map(m=>m.id)).toEqual(['gpt-tenant-a']);expect(b.models.map(m=>m.id)).toEqual(['gpt-tenant-b']);
  expect(a.services.map(s=>s.provider)).toContain('anthropic');
  expect(a.providers).toEqual(['openrouter','openai','gemini','anthropic','muse']);
 });
 it('keeps a failing provider isolated in the catalog',async()=>{
  jest.spyOn(global,'fetch').mockImplementation(async url=>{
   if(String(url).includes('api.openai.com'))return new Response('private provider error',{status:401});
   return new Response(JSON.stringify({data:[]}));
  });
  const result=await modelCatalog({keys:{openai:'bad-key'}},'tenant');
  expect(result.services.find(s=>s.provider==='openai')?.available).toBe(false);
  expect(JSON.stringify(result)).not.toContain('bad-key');expect(JSON.stringify(result)).not.toContain('private provider error');
 });
});
