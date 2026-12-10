import {MODULES,UNKNOWN_ROUTE_MODULE,effectiveModules,routeModules,moduleSelection,patternModules} from './module-policy';
import {AuthGuard} from './auth.guard';
describe('company module policy',()=>{
 it('requires both individual and active department permission',()=>{expect(effectiveModules('AGENT',['INBOX','CRM','FINANCE'],[{modules:['INBOX','CRM']}])).toEqual(['INBOX','CRM']);expect(effectiveModules('AGENT',['CRM'],[{modules:['CRM'],isActive:false}])).toEqual([]);expect(effectiveModules('AGENT',['CRM'],[])).toEqual([])});
 it('preserves the administrative recovery path and rejects invented module keys',()=>{expect(effectiveModules('OWNER',[],[])).toEqual([...MODULES]);expect(()=>moduleSelection(['SUPER_ADMIN'])).toThrow();expect(moduleSelection(['CRM','CRM'])).toEqual(['CRM'])});
 it('maps direct CRM URLs to the same permission as the navigation',()=>{expect(routeModules('/api/contacts/123/stage','PATCH')).toEqual(['CRM']);expect(routeModules('/api/crm/pipelines','GET')).toEqual(['CRM']);expect(routeModules('/api/auth/me','GET')).toEqual([])});
  it('lets every signed-in member read brand settings but only admins write them',()=>{expect(routeModules('/api/contacts/brand-settings','GET')).toEqual([]);expect(routeModules('/api/contacts/brand-settings','PATCH')).toEqual(['SETTINGS','MARKETING','CRM']);expect(routeModules('/api/contacts/profile-config/tags/1','PATCH')).toEqual(['INBOX','CRM','SETTINGS','MARKETING']);});
  it('gates the site creator behind SITES, keeping the legacy image endpoint available to MARKETING',()=>{expect(routeModules('/api/sites','GET')).toEqual(['SITES']);expect(routeModules('/api/sites/123/document','POST')).toEqual(['SITES']);expect(routeModules('/api/sites/123/deploy','POST')).toEqual(['SITES']);expect(routeModules('/api/sites/123/blocks/456/ai-image','POST')).toEqual(['SITES','MARKETING']);});
  it('keeps public form submission anonymous but protects response reading with SITES',()=>{expect(routeModules('/api/public/sites/123/forms/bloco/submit','POST')).toEqual([]);expect(routeModules('/api/sites/123/forms/submissions','GET')).toEqual(['SITES']);});
  it('keeps the signed temporary preview link outside the SITES module gate',()=>{expect(routeModules('/api/public/sites/preview/token','GET')).toEqual([]);expect(routeModules('/api/sites/123/document/preview','POST')).toEqual(['SITES']);});
  it('keeps the public storefront anonymous and lets attendants read the share text',()=>{expect(routeModules('/api/public/storefront/vx_store_token','GET')).toEqual([]);expect(routeModules('/api/storefront/share','GET')).toEqual(['INBOX','SETTINGS']);expect(routeModules('/api/storefront/tokens','GET')).toEqual(['SETTINGS']);});
 it('rejects direct requests even when the old token contains an administrative role',async()=>{const prior=process.env.JWT_ACCESS_SECRET;process.env.JWT_ACCESS_SECRET='test-value-that-has-more-than-thirty-two-bytes';const prisma:any={membership:{findFirst:jest.fn().mockResolvedValue({role:'AGENT',modules:['CRM'],authVersion:0,user:{isPlatformAdmin:false,mustChangePassword:false,authVersion:0},tenant:{slug:'company',kind:'CLIENT',integrations:{}}})},departmentMember:{findMany:jest.fn().mockResolvedValue([{department:{id:'department',modules:['INBOX'],isActive:true}}])}};const jwt:any={verifyAsync:jest.fn().mockResolvedValue({sub:'user',tenantId:'company',tenantSlug:'company',role:'OWNER'})},req:any={headers:{authorization:'Bearer test'},path:'/api/crm/pipelines',method:'GET'},context:any={switchToHttp:()=>({getRequest:()=>req})};try{await expect(new AuthGuard(jwt,prisma).canActivate(context)).rejects.toThrow('não está habilitado');}finally{if(prior===undefined)delete process.env.JWT_ACCESS_SECRET;else process.env.JWT_ACCESS_SECRET=prior;}});
});

describe('modules inherited from department patterns',()=>{
 it('inherits only current department patterns and filters against department capabilities',()=>{
 const root={businessPresets:{link:{departmentId:'link',modules:['FINANCE','CRM']},tracking:{departmentId:'tracking',modules:['MARKETING']},direct:{userId:'ana',modules:['TASKS','SETTINGS']}}};
 const inherited=patternModules(root,'ana',['link']);
 expect(inherited).toEqual(['FINANCE','CRM','TASKS','SETTINGS']);
 expect(effectiveModules('AGENT',['INBOX'],[{modules:['INBOX','FINANCE','CRM','TASKS']}],inherited)).toEqual(['INBOX','FINANCE','CRM','TASKS']);
 expect(patternModules(root,'bob',[])).toEqual([]);
 });
});


describe('explicit module denial',()=>{
 it('takes priority over department and personal patterns, including administrative company roles',()=>{
  expect(effectiveModules('AGENT',['CRM'],[{modules:['CRM','WORDPRESS']}],['WORDPRESS'],['WORDPRESS'])).toEqual(['CRM']);
  expect(effectiveModules('OWNER',[],[],[],['WORDPRESS'])).not.toContain('WORDPRESS');
  expect(routeModules('/api/wordpress/sites','GET')).toEqual(['WORDPRESS']);
 });
});

it('uses calendar permission for Google calendar actions in the inbox',()=>{expect(routeModules('/api/integrations/google/calendar/account/events','POST')).toEqual(['CALENDAR']);});

it('aplica SCHOOL à gestão escolar sem herdar CALENDAR e sem ignorar negação individual',()=>{
 expect(routeModules('/api/school/snapshot','GET')).toEqual(['SCHOOL']);
 expect(routeModules('/api/school/records','POST')).toEqual(['SCHOOL']);
 expect(routeModules('/api/school-registry/students','GET')).toEqual(['SCHOOL']);
 expect(routeModules('/api/school-registry/courses/123','PATCH')).toEqual(['SCHOOL']);
 expect(routeModules('/api/music-school/students','GET')).toEqual(['SCHOOL']);
 expect(routeModules('/api/school-teacher/classes','GET')).toEqual(['SCHOOL']);
 expect(routeModules('/api/school-teacher/exams-available','GET')).toEqual(['SCHOOL']);
 expect(routeModules('/api/school-teacher/exams/123/submit','POST')).toEqual(['SCHOOL']);
 // Controle público da apresentação continua anônimo (código de pareamento).
 expect(routeModules('/api/school-teacher/presentation-public/123/control','POST')).toEqual([]);
 expect(routeModules('/api/calendar/events','GET')).toEqual(['CALENDAR']);
 expect(effectiveModules('AGENT',['SCHOOL'],[{modules:['SCHOOL']}],[],['SCHOOL'])).toEqual([]);
 expect(effectiveModules('OWNER',[],[],[],['SCHOOL'])).not.toContain('SCHOOL');
});

it('mantém os atalhos escolares dentro do módulo SCHOOL sem herdar CRM ou canais gerais',()=>{
 expect(routeModules('/api/sites/assets','GET')).toEqual(['SCHOOL','SITES','SETTINGS']);
 expect(routeModules('/api/sites/assets/123/content','GET')).toEqual(['SCHOOL','SITES','SETTINGS']);
 expect(routeModules('/api/documents/recent','GET')).toEqual(['CRM','SCHOOL']);
 expect(routeModules('/api/channels/waha','POST')).toEqual(['SCHOOL','CHANNELS']);
 expect(routeModules('/api/channels/123/qr','GET')).toEqual(['SCHOOL','CHANNELS']);
});

it('mantém WORDPRESS apenas como chave de negação e EMAIL como módulo ativo',()=>{
 expect(MODULES).toContain('WORDPRESS');
 expect(MODULES).toContain('EMAIL');
 expect(routeModules('/api/mail/inboxes','GET')).toEqual(['EMAIL']);
 expect(effectiveModules('OWNER',[],[],[],['WORDPRESS','EMAIL'])).not.toContain('WORDPRESS');
 expect(effectiveModules('OWNER',[],[],[],['WORDPRESS','EMAIL'])).not.toContain('EMAIL');
});

it('nega rota autenticada desconhecida em vez de cair em SETTINGS, preservando prefixos legados conhecidos',()=>{
 expect(routeModules('/api/modulo-novo-sem-mapeamento','GET')).toEqual([UNKNOWN_ROUTE_MODULE]);
 expect(routeModules('/api/modulo-novo-sem-mapeamento','POST')).toEqual([UNKNOWN_ROUTE_MODULE]);
 expect(MODULES).not.toContain(UNKNOWN_ROUTE_MODULE);
 expect(routeModules('/api/storefront/tokens','GET')).toEqual(['SETTINGS']);
 expect(routeModules('/api/catalog','GET')).toEqual(['CATALOG','CRM','SCHOOL']);
 expect(routeModules('/api/notifications/push/subscribe','POST')).toEqual(['SETTINGS']);
 expect(routeModules('/api/public/design-approvals/token','GET')).toEqual([]);
});

it('Studio/Traffic exigem MARKETING no backend (além da trava PLATFORM no guard)',()=>{expect(routeModules('/api/studio/projects','GET')).toEqual(['MARKETING']);expect(routeModules('/api/api/traffic/campaigns','GET')).toEqual(['MARKETING']);expect(routeModules('/api/api/creatives','GET')).toEqual(['MARKETING']);expect(routeModules('/api/api/instagram/automations','GET')).toEqual(['MARKETING']);});

describe('AuthGuard agência e segmento',()=>{
 const prior=process.env.JWT_ACCESS_SECRET;
 const contextFor=(path:string)=>{const req:any={headers:{authorization:'Bearer test'},path,method:'GET',query:{},body:{}};return {req,context:any=>context,ctx:{switchToHttp:()=>({getRequest:()=>req})}}};
 const guardFor=(tenant:any,user:any={isPlatformAdmin:false,mustChangePassword:false,authVersion:0})=>{
  process.env.JWT_ACCESS_SECRET='test-value-that-has-more-than-thirty-two-bytes';
  const prisma:any={membership:{findFirst:jest.fn().mockResolvedValue({role:'OWNER',modules:[],deniedModules:[],authVersion:0,user,tenant})},departmentMember:{findMany:jest.fn().mockResolvedValue([])}};
  const jwt:any={verifyAsync:jest.fn().mockResolvedValue({sub:'user',tenantId:'company',tenantSlug:'company',role:'OWNER'})};
  return new AuthGuard(jwt,prisma);
 };
 afterAll(()=>{if(prior===undefined)delete process.env.JWT_ACCESS_SECRET;else process.env.JWT_ACCESS_SECRET=prior;});
 it.each(['/api/marketing/manual-drafts/1/publish','/api/assistant/automations/1/publish','/api/studio/browser-tasks','/api/api/traffic/campaigns'])('nega %s para cliente legado sem snapshot',async(path)=>{
  const guard=guardFor({slug:'company',kind:'CLIENT',integrations:{onboarding:{segmentId:'vehicle-tracking'}},entitlements:null});
  const {ctx}=contextFor(path);
  await expect(guard.canActivate(ctx as any)).rejects.toThrow('exclusivos da agência');
 });
 it('platform admin dentro de cliente continua preso ao segmento da empresa',async()=>{
  const guard=guardFor({slug:'company',kind:'CLIENT',integrations:{onboarding:{segmentId:'music-school'}},entitlements:{modules:['SCHOOL','FINANCE','SETTINGS']}},{isPlatformAdmin:true,mustChangePassword:false,authVersion:0});
  const {ctx}=contextFor('/api/school-library/materials');
  await expect(guard.canActivate(ctx as any)).rejects.toThrow('escola acadêmica');
 });
});
