import { installedVoiceOptions, VoiceOption } from './voice-options';
import { providerApiKey } from './provider-credentials';
import { remoteProviders, llmProviders, providerHeaders } from './llm-providers';
import { localServiceUrl } from './local-services';
import { rememberModelPrices } from './model-prices';
export async function modelCatalog(integrations:unknown,tenantId:string){
 const voiceOptions:VoiceOption[]=[];
 const models:any[]=[],services:{provider:string;available:boolean;message?:string;partial?:boolean}[]=[];
 const targets=[...llmProviders,'local-stt','local-tts'];
 await Promise.all(targets.map(async provider=>{
  try{
   const local=provider==='local-stt'||provider==='local-tts';
   const definition=remoteProviders[provider as keyof typeof remoteProviders];
   const key=local||provider==='openrouter'?'':providerApiKey(provider,integrations,tenantId);
   if(!local&&provider!=='openrouter'&&!key){services.push({provider,available:false,message:'Cadastre a chave deste provedor em Conexões de IA.'});return;}
   let url=provider.startsWith('local-')?localServiceUrl('LOCAL_VOICE_URL','/v1/models?task='+(provider==='local-stt'?'automatic-speech-recognition':'text-to-speech')):definition.models;
   const headers=key?providerHeaders(provider,key):{};
   const deadline=Date.now()+10000;
   for(let page=1;page<=10;page++){
    const remaining=deadline-Date.now();if(remaining<=0)throw Error('timeout');
    const response=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(remaining)});
    if(!response.ok)throw Error('HTTP '+response.status);
    const data=await response.json() as any;
    const items=data.data;
    if(!Array.isArray(items))throw Error('Invalid catalog');
    if(provider==='openrouter')rememberModelPrices(items);
    for(const item of items.slice(0,1000)){
     const id=item.id;
     if(typeof id!=='string'||!id||id.length>180||models.some(m=>m.provider===provider&&m.id===id))continue;
     if(provider==='openai'){
      const kind=/^(whisper-1|gpt-transcribe(?:-|$)|gpt-4o(?:-mini)?-transcribe(?:-|$))/.test(id)&&!/diarize/.test(id)?'stt':/^(tts-1(?:-hd)?|gpt-4o-mini-tts)(?:-|$)/.test(id)?'tts':null;
      if(kind)models.push({provider:'openai-'+kind,id,name:id,installed:false,pricePerMillionInputUsd:null});
     }
     // Text-only editor: omit known non-chat OpenAI models, retain manual entry for custom IDs.
     if(provider==='openai'&&(!/^(gpt-|chatgpt-|o[1-9]|ft:)/.test(id)||/audio|realtime|transcribe|tts|image|search|codex/.test(id)))continue;
     if(item.lifecycle==='retired')continue;
     if(provider==='local-tts')voiceOptions.push(...installedVoiceOptions(id,item.voices));
     models.push({provider,id,name:String(item.display_name||item.name||id),installed:local,
      pricePerMillionInputUsd:item.pricing?.prompt!==undefined?Number(item.pricing.prompt)*1e6:null,
      pricePerMillionOutputUsd:item.pricing?.completion!==undefined?Number(item.pricing.completion)*1e6:null});
    }
    const more=provider==='anthropic'?data.has_more===true:false;
    if(more){if(typeof data.last_id!=='string')throw Error('Invalid cursor');const next=new URL(url);next.searchParams.set('after_id',data.last_id);url=next.toString();continue;}
    services.push({provider,available:true});return;
   }
  }catch{services.push({provider,available:false,message:'Não foi possível consultar o catálogo. Verifique a chave e a disponibilidade do serviço.'});}
 }));
 return {providers:llmProviders,voices:{stt:['local','openai','browser'],tts:['local','openai','browser']},models,voiceOptions,services,live:services.some(s=>s.available)};
}
