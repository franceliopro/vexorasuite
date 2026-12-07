import {BusinessTemplatesController} from './business-templates.controller';
import {SEGMENTS,modulesForSegment,profileForSegment,segmentAgentPrompt,templateFlow} from './business-templates';
import {validateRuntimeFlow} from '../ai/flow-runtime';
describe('department presets',()=>{
 const req:any={user:{tenantId:'a',role:'OWNER',sub:'owner'}};
 const departmentId='12345678-1234-4234-8234-123456789abc';
 function fixture(target:any={id:departmentId,key:'FINANCEIRO_LINK',name:'Financeiro Link',modules:['EMAIL'],isActive:true}){
 let integrations:any={google:{connected:true},chatbotDraft:{name:'Preservar'}};
 const tx:any={$queryRaw:jest.fn(),tenant:{findUniqueOrThrow:jest.fn(async()=>({integrations})),update:jest.fn(async(v:any)=>{integrations=v.data.integrations})},department:{findFirst:jest.fn(async()=>target),create:jest.fn(),update:jest.fn(async(v:any)=>({...target,...v.data}))},crmPipeline:{findUnique:jest.fn(async()=>null),create:jest.fn()},internalWorkflow:{findFirst:jest.fn(async()=>null),create:jest.fn(async()=>({id:'workflow'})),update:jest.fn()},auditLog:{create:jest.fn()}};
 const db:any={$transaction:(fn:any)=>fn(tx)};
 return {tx,controller:new BusinessTemplatesController(db),root:()=>integrations};
 }
 it('applies to the selected tenant department and preserves existing configuration',async()=>{
 const f=fixture();await f.controller.apply(req,{segmentId:'vehicle-tracking',department:'FINANCE',departmentId});
 expect(f.tx.department.findFirst).toHaveBeenCalledWith({where:{id:departmentId,tenantId:'a',isActive:true}});
 expect(f.tx.department.create).not.toHaveBeenCalled();
 expect(f.tx.department.update.mock.calls[0][0].data.modules).toEqual(expect.arrayContaining(['EMAIL','FINANCE','CRM']));
 const root=f.root();expect(root.google.connected).toBe(true);expect(root.chatbotDraft.name).toBe('Preservar');
 const flow:any=Object.values(root.businessFlows)[0];expect(flow.draft.name).toBe('Fluxo Financeiro Link');
 expect(flow.draft.steps.some((s:any)=>s.config?.includes('FINANCEIRO_LINK'))).toBe(true);
 await f.controller.apply(req,{segmentId:'vehicle-tracking',department:'FINANCE',departmentId});
 expect(f.tx.auditLog.create).toHaveBeenCalledTimes(1);
 });
 it('rejects missing or inaccessible department without creating a fallback',async()=>{
 const f=fixture(null);
 await expect(f.controller.apply(req,{segmentId:'vehicle-tracking',department:'FINANCE',departmentId})).rejects.toThrow('Departamento não encontrado');
 expect(f.tx.department.create).not.toHaveBeenCalled();expect(f.tx.tenant.update).not.toHaveBeenCalled();
 });
 it('stores a direct attendant preset independently from inherited departments',async()=>{
 const f=fixture();const userId='22345678-1234-4234-8234-123456789abc';
 f.tx.membership={findFirst:jest.fn(async()=>({id:'membership',modules:['INBOX'],user:{name:'Ana'}})),update:jest.fn()};
 await f.controller.apply(req,{segmentId:'vehicle-tracking',department:'FINANCE',userId});
 expect(f.tx.membership.findFirst).toHaveBeenCalledWith({where:{tenantId:'a',userId,user:{isActive:true}},include:{user:{select:{name:true}}}});
 expect(f.tx.department.create).not.toHaveBeenCalled();
 expect(f.root().businessPresets['user:'+userId+':FINANCE'].userId).toBe(userId);
 expect(f.root().google.connected).toBe(true);
 });
 it('rejects non-admin configuration',async()=>{
 const f=fixture();await expect(f.controller.apply({user:{role:'AGENT'}} as any,{})).rejects.toThrow('administradores');
 expect(f.tx.$queryRaw).not.toHaveBeenCalled();
 });
 it('keeps only segments with a real client or contracted profile',()=>{
  expect(SEGMENTS.map(s=>s.id)).toEqual(['vehicle-tracking','music-school','school']);
  const tracking=segmentAgentPrompt('vehicle-tracking','SUPPORT');
  expect(tracking).toContain('Rastreamento veicular');
  expect(tracking).toContain('Suporte');
  expect(tracking).toContain('Use somente preços');
  expect(segmentAgentPrompt('school','SALES')).toContain('Escola');
 });
 it('falls back safely for a saved segment that was removed',()=>{
  const profile=profileForSegment('restaurant');
  expect(profile.id).toBe('generic');
  expect(profile.overview).toBe('GENERIC');
  expect(profile.modules).toEqual([]);
  expect(profile.navigation).toEqual([]);
  expect(profile.flows).toEqual([]);
  expect(modulesForSegment('restaurant')).toEqual([]);
  expect(segmentAgentPrompt('restaurant')).toBe('');
  const flow=templateFlow('restaurant');flow.channelIds=['channel'];
  expect(validateRuntimeFlow(flow)).toEqual([]);
 });
 it('uses a school profile without human handoff for music-school',()=>{
  const modules=modulesForSegment('music-school');
  expect(modules).toEqual(expect.arrayContaining(['SCHOOL','CALENDAR','FINANCE','AUTOMATION','SETTINGS']));
  expect(modules).not.toEqual(expect.arrayContaining(['INBOX','CRM','TASKS']));
  const profile=profileForSegment('music-school');
  expect(profile.overview).toBe('SCHOOL');
  expect(profile.vocabulary.aluno).toBe('aluno');
  expect(profile.navigation.some(group=>group.section==='ESCOLA')).toBe(true);
  expect(profile.navigation.some(group=>group.items.some(item=>item.label==='Atendimento'||item.label==='CRM'))).toBe(false);
  const flow=templateFlow('music-school');
  expect(flow.steps.some(step=>step.action==='human.handoff')).toBe(false);
  expect(segmentAgentPrompt('music-school')).toContain('não há equipe de atendimento humano');
 });
 it.each(SEGMENTS.map(s=>[s.id]))('generates an executable draft for %s after channel selection',(id)=>{
 const flow=templateFlow(id);flow.channelIds=['channel'];
 expect(validateRuntimeFlow(flow)).toEqual([]);
 expect(JSON.stringify(flow)).not.toMatch(/Rastreabem|Ceeb Vision/);
 });
});

