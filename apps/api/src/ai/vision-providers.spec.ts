import { visionProviders } from './vision-providers';
describe('visual captions use a vision-capable model',()=>{
 it('skips a removed local provider while retaining the free multimodal router',async()=>{
  const providers:any=[{provider:'ollama',model:'text-only',apiKey:'local'},{provider:'openrouter',model:'openrouter/free',apiKey:'test',freeOnly:true}];
  expect((await visionProviders(providers)).map(p=>p.model)).toEqual(['openrouter/free']);
 });
 it('retains Claude and Muse models with image input',async()=>{
  const providers:any=[{provider:'anthropic',model:'claude-sonnet-4-5',apiKey:'k'},{provider:'muse',model:'muse-wonder-1.0',apiKey:'k'}];
  expect((await visionProviders(providers)).map(p=>p.provider)).toEqual(['anthropic','muse']);
 });
});
