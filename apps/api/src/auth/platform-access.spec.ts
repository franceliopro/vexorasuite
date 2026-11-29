import {AuthGuard} from './auth.guard';
describe('platform identity and temporary password gate',()=>{
  const prior=process.env.JWT_ACCESS_SECRET;beforeAll(()=>{process.env.JWT_ACCESS_SECRET='platform-test-secret-more-than-thirty-two-bytes'});afterAll(()=>{if(prior===undefined)delete process.env.JWT_ACCESS_SECRET;else process.env.JWT_ACCESS_SECRET=prior});
  function fixture(overrides:any={},version=0,path='/api/contacts',tenantSlug='company'){
   const member:any={
     role:'OWNER',modules:[],deniedModules:[],authVersion:0,
     user:{authVersion:0,isPlatformAdmin:false,mustChangePassword:false},
     tenant:{slug:'company',kind:'COMPANY',integrations:{}},
     ...overrides,
   };
   member.user={authVersion:0,isPlatformAdmin:false,mustChangePassword:false,...(overrides.user||{})};
   member.tenant={slug:'company',kind:'COMPANY',integrations:{},...(overrides.tenant||{})};
   const db:any={membership:{findFirst:jest.fn().mockResolvedValue(member)},departmentMember:{findMany:jest.fn().mockResolvedValue([])}},jwt:any={verifyAsync:jest.fn().mockResolvedValue({sub:'user',tenantId:'tenant',tenantSlug,role:'OWNER',isPlatformAdmin:true,sessionVersion:version})};
   const request:any={headers:{authorization:'Bearer token'},path,method:'GET'};
   return ()=>new AuthGuard(jwt,db).canActivate({switchToHttp:()=>({getRequest:()=>request})} as any);
  }
  it('allows internal staff (non-administrator) of the platform workspace to use the app',async()=>{await expect(fixture({tenant:{kind:'PLATFORM',integrations:{}}})()).resolves.toBe(true);});
  it('rejects sessions issued before a password reset',async()=>{await expect(fixture({user:{authVersion:1,isPlatformAdmin:false,mustChangePassword:true}})()).rejects.toThrow('sessão foi encerrada');});
  it('requires a password change even for a company owner and for direct URLs',async()=>{await expect(fixture({user:{authVersion:0,isPlatformAdmin:false,mustChangePassword:true}})()).rejects.toThrow('senha temporária');await expect(fixture({user:{authVersion:0,isPlatformAdmin:false,mustChangePassword:true}},0,'/api/auth/me')()).resolves.toBe(true);});
  it('enforces a denied module on a company owner',async()=>{await expect(fixture({deniedModules:['WORDPRESS']},0,'/api/wordpress/sites')()).rejects.toThrow('não está habilitado');});
  it('rejects a token presented for a different company slug',async()=>{await expect(fixture({tenant:{slug:'empresa-a',kind:'COMPANY',integrations:{}}},0,'/api/contacts','empresa-b')()).rejects.toThrow('Token inválido para esta empresa.');});
});
