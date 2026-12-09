import {AssistantController} from '../ai/assistant.controller';
import {randomUUID} from 'node:crypto';
import {provisionCompany} from './company-blueprint';
import {entitlementsForSegment} from './entitlements';
import {AuthService} from './auth.service';
describe('company onboarding and switching',()=>{
 const originalSecret=process.env.JWT_ACCESS_SECRET;
 beforeAll(()=>{process.env.JWT_ACCESS_SECRET='company-test-secret-with-at-least-thirty-two-bytes';});
 afterAll(()=>{if(originalSecret===undefined)delete process.env.JWT_ACCESS_SECRET;else process.env.JWT_ACCESS_SECRET=originalSecret;});
 it('prepares an isolated school profile without human queues or copied credentials',async()=>{
  const tx:any={department:{create:jest.fn(async({data})=>({id:randomUUID(),...data}))},departmentMember:{create:jest.fn()},crmPipeline:{create:jest.fn(async()=>({id:randomUUID()}))},internalWorkflow:{create:jest.fn(async()=>({id:randomUUID()}))},tenant:{update:jest.fn()}};
  await provisionCompany(tx,{id:randomUUID()},randomUUID(),'music-school',randomUUID());
  expect(tx.department.create).not.toHaveBeenCalled();
  expect(tx.departmentMember.create).not.toHaveBeenCalled();
  expect(tx.crmPipeline.create).not.toHaveBeenCalled();
  expect(tx.internalWorkflow.create).not.toHaveBeenCalled();
  const root=tx.tenant.update.mock.calls[0][0].data.integrations;
  expect(root.onboarding.segmentId).toBe('music-school');
  expect(root.onboarding.version).toBe(3);
  expect(root.segment).toHaveProperty('id','music-school');
  expect(String(root.segment.name)).toBe('Aulas particulares');
  expect(root.segment.vocabulary).toHaveProperty('matricula');
  expect(root.assistant.agents.some((a:any)=>String(a.instructions||'').includes('não há equipe de atendimento humano'))).toBe(true);
  expect(Object.keys(root.businessFlows)).toHaveLength(1);
  for(const flow of Object.values(root.businessFlows) as any[])expect(flow.draft.steps.some((s:any)=>s.action==='human.handoff')).toBe(false);
  expect(root.automationControls).toBeUndefined();
  expect(root.assistant.agents).toHaveLength(7);expect(root.assistant.agents.some((a:any)=>a.id==='vexora:web-designer')).toBe(true);expect(root.assistant.enabled).toBe(false);
  expect(root.google).toBeUndefined();expect(root.asaas).toBeUndefined();
  const saved:any={$queryRaw:jest.fn(),tenant:{findUniqueOrThrow:jest.fn(async()=>({integrations:root})),update:jest.fn()}};
  const db:any={$transaction:(fn:any)=>fn(saved)};
  await expect(new AssistantController(db,{} as any,{} as any,{} as any).save({user:{role:'OWNER',tenantId:randomUUID()}} as any,root.assistant)).resolves.toMatchObject({enabled:false});
 });
 it('prepares the academic school profile (Faeter) without agency departments',async()=>{
  const tx:any={department:{create:jest.fn(async({data})=>({id:randomUUID(),...data}))},departmentMember:{create:jest.fn()},crmPipeline:{create:jest.fn(async()=>({id:randomUUID()}))},internalWorkflow:{create:jest.fn(async()=>({id:randomUUID()}))},tenant:{update:jest.fn()}};
  await provisionCompany(tx,{id:randomUUID()},randomUUID(),'school',randomUUID());
  expect(tx.department.create).not.toHaveBeenCalled();
  expect(tx.crmPipeline.create).not.toHaveBeenCalled();
  expect(tx.internalWorkflow.create).not.toHaveBeenCalled();
  const root=tx.tenant.update.mock.calls[0][0].data.integrations;
  expect(root.onboarding.segmentId).toBe('school');
  expect(root.segment).toHaveProperty('id','school');
  expect(root.segment.vocabulary.secretaria).toBe('secretaria acadêmica');
  expect(root.segment.vocabulary).not.toHaveProperty('instrumento');
  const preset=root.businessPresets['segment:school'];
  expect(preset.modules).toEqual(expect.arrayContaining(['SCHOOL','INBOX','FINANCE','AUTOMATION','CHANNELS']));
  expect(preset.modules).not.toEqual(expect.arrayContaining(['CRM','MARKETING','SITES']));
  expect(root.assistant.enabled).toBe(true);
  expect(root.automationControls).toEqual({enabled:true,chatbot:true,ai:true});
  expect(root.assistant.agents.some((a:any)=>a.name==='Assistente da secretaria'&&a.enabled===true)).toBe(true);
  expect(root.assistant.agents.some((a:any)=>String(a.instructions||'').includes('secretaria acadêmica'))).toBe(true);
  expect(Object.keys(root.businessFlows)).toEqual(['segment:school']);
  expect(root.businessFlows['segment:school'].draft.name).toBe('Secretaria acadêmica');
  expect(root.google).toBeUndefined();expect(root.asaas).toBeUndefined();expect(root.infinitepay).toBeUndefined();
 });
 it('refuses switching to a company outside the users owner memberships',async()=>{
  const db:any={membership:{findFirst:jest.fn(async()=>null)}},jwt:any={signAsync:jest.fn()};
  await expect(new AuthService(db,jwt).companySession(randomUUID(),randomUUID())).rejects.toThrow('não está vinculada');
  expect(jwt.signAsync).not.toHaveBeenCalled();
 });
 it('rejects malformed tenant ids before a database query',async()=>{
  const db:any={membership:{findFirst:jest.fn()}};
  await expect(new AuthService(db,{} as any).companySession(randomUUID(),'other')).rejects.toThrow('empresa válida');
  expect(db.membership.findFirst).not.toHaveBeenCalled();
 });
 it('issues a token with the target tenant and a current verified owner role',async()=>{
  const id=randomUUID(),userId=randomUUID(),member={role:'OWNER',user:{id:userId,name:'Ana',email:'ana@example.test'},tenant:{id,name:'Escola',slug:'escola-123'}};
  const db:any={membership:{findFirst:jest.fn(async()=>member)}},jwt:any={signAsync:jest.fn(async()=> 'new-session')};
  const session=await new AuthService(db,jwt).companySession(userId,id);
  expect(session.tenant.id).toBe(id);
  expect(jwt.signAsync.mock.calls[0][0]).toEqual({sub:userId,tenantId:id,tenantSlug:'escola-123',role:'OWNER',sessionVersion:0});
 });
 it('lists only active companies owned by the current user',async()=>{
  const userId=randomUUID(),db:any={membership:{findMany:jest.fn(async()=>[])}};
  await new AuthService(db,{} as any).companies(userId);
  expect(db.membership.findMany.mock.calls[0][0].where).toEqual({userId,role:'OWNER',isActive:true,user:{isActive:true},tenant:{status:'ACTIVE'}});
 });
});

describe('multiple platforms inside one client company',()=>{
 it('creates isolated finance and support for each platform and shared commercial and administration',async()=>{
  const tx:any={department:{create:jest.fn(async({data})=>({id:randomUUID(),...data}))},departmentMember:{create:jest.fn()},crmPipeline:{create:jest.fn(async()=>({id:randomUUID()}))},internalWorkflow:{create:jest.fn(async()=>({id:randomUUID()}))},tenant:{update:jest.fn()}};
  await provisionCompany(tx,{id:randomUUID()},randomUUID(),'vehicle-tracking',randomUUID(),['Link','Ceeb Vision','Rastreabem']);
  const departments=tx.department.create.mock.calls.map(([input]:any)=>input.data);
  expect(departments).toHaveLength(8);
  expect(departments.filter((d:any)=>d.routingCategory==='FINANCE').map((d:any)=>d.routingPlatform)).toEqual(['Link','Ceeb Vision','Rastreabem']);
  expect(departments.filter((d:any)=>d.routingCategory==='SUPPORT')).toHaveLength(3);
  const root=tx.tenant.update.mock.calls[0][0].data.integrations;
  for(const value of Object.values(root.businessFlows) as any[]){for(const step of value.draft.steps.filter((s:any)=>s.action==='human.handoff')){const config=JSON.parse(step.config);expect(config.targetMode==='PLATFORM'
    ? departments.some((d:any)=>d.routingCategory===config.routingCategory&&d.routingPlatform===config.routingPlatform)
    : departments.some((d:any)=>d.key===config.departmentKey)).toBe(true);}}
  // Triagem setor->plataforma nasce como draft publicável, não ativada.
  expect(root.businessFlows['segment:vehicle-tracking'].draft.name).toBe('Triagem de atendimento');
 });
});

describe('segment-scoped entitlements',()=>{
 it('grants SCHOOL only to the segment that contracts it',()=>{
  const fermata=entitlementsForSegment(null,'music-school') as any;
  expect(fermata.modules).toEqual(expect.arrayContaining(['SCHOOL','CALENDAR','FINANCE','AUTOMATION','SETTINGS']));
  expect(fermata.modules).not.toEqual(expect.arrayContaining(['CRM','MARKETING','SITES','TASKS']));
  expect((entitlementsForSegment(null,'vehicle-tracking') as any).modules).toEqual(['INBOX','FINANCE','AUTOMATION','CHANNELS','SETTINGS']);
  expect(entitlementsForSegment({modules:['INBOX','CRM'],bots:2},'music-school')).toMatchObject({modules:expect.arrayContaining(['INBOX','CRM','SCHOOL','SETTINGS']),bots:2});
 });
 it('materializes only the contracted academic modules for school (Faeter)',()=>{
  const faeter=entitlementsForSegment(null,'school') as any;
  expect(faeter.modules).toEqual(['SCHOOL','INBOX','CALENDAR','FINANCE','AUTOMATION','CHANNELS','SETTINGS']);
  expect(faeter.finance).toBe(true);
  expect(faeter.crm).toBe(false);
  const withPlan=entitlementsForSegment({modules:['INBOX'],paymentProvider:'INFINITEPAY'},'school') as any;
  expect(withPlan.modules).toEqual(expect.arrayContaining(['INBOX','SCHOOL','FINANCE','SETTINGS']));
  expect(withPlan.paymentProvider).toBe('INFINITEPAY');
 });
});