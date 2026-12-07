import { jest as jestGlobals } from '@jest/globals';
const jest = jestGlobals as any;

jest.unstable_mockModule('./provider-credentials',()=>({providerApiKey:()=> 'test-key'}));

let economicalProviders: typeof import('./economical-providers').economicalProviders;
beforeAll(async()=>{({economicalProviders}=await import('./economical-providers'));});
describe('explicit AI providers',()=>{
 it('drops a saved local selection and falls back explicitly to OpenRouter Free',()=>{
  const providers=economicalProviders({llm:{provider:'ollama',model:'installed-model'}},undefined,{},'tenant');
  expect(providers.map(p=>[p.provider,p.model])).toEqual([['openrouter','openrouter/free']]);
 });
 it('migrates personal-assistant and copilot selections off removed providers',()=>{
  // Assistente pessoal (agent llm) and conversation copilot (copilotLlm override)
  // both resolve through economicalProviders: a saved local selection must land
  // on a kept configured provider, never on the removed endpoint.
  const assistant={llm:{provider:'ollama',model:'installed-model'},copilotLlm:{provider:'llama-cpp',model:'local'}};
  expect(economicalProviders(assistant,assistant.llm,{},'tenant').map(p=>p.provider)).toEqual(['openrouter']);
  expect(economicalProviders(assistant,assistant.copilotLlm,{},'tenant').map(p=>p.provider)).toEqual(['openrouter']);
 });
 it('does not invent an OpenRouter model when none is selected',()=>{
  expect(economicalProviders({},undefined,{aiCostPolicy:{freeFirst:true}},'tenant')).toEqual([]);
 });
 it('uses the global model when an override has no model',()=>{
  expect(economicalProviders({llm:{provider:'openai',model:'selected'}},{provider:'openrouter'},{} ,'tenant')[0]?.provider).toBe('openai');
 });
});
