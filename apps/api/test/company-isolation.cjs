const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PrismaClient}=require('../dist/generated/prisma/client');
const { createPrismaAdapter } = require('../dist/prisma/adapter');
const {AuthService}=require('../dist/auth/auth.service');
async function main(){
 const url=new URL(process.env.DATABASE_URL||'');
 assert(process.env.CI==='true'&&['localhost','127.0.0.1'].includes(url.hostname),'Use isolated CI database only');
 const db=new PrismaClient({ adapter: createPrismaAdapter() }),userId=randomUUID(),sharedId=randomUUID(),sourceId=randomUUID();
 try{
  await db.user.create({data:{id:userId,email:randomUUID()+'@example.test',name:'CI owner',passwordHash:'not-a-login',isPlatformAdmin:true}});
  await db.tenant.create({data:{id:sourceId,name:'Source CI',slug:'source-'+sourceId,kind:'PLATFORM'}});
  await db.membership.create({data:{userId,tenantId:sourceId,role:'OWNER'}});
  const service=new AuthService(db,{signAsync:async()=> 'ci-token'}),requestId=randomUUID();
  const input={name:'Escola de música CI',segmentId:'music-school',requestId};
  const results=await Promise.all([service.createCompany(userId,sourceId,input),service.createCompany(userId,sourceId,input)]);
  const targetId=results[0].tenant.id;assert.equal(results[1].tenant.id,targetId);
  assert.notEqual(targetId,sourceId);assert.equal(await db.department.count({where:{tenantId:targetId}}),0);
  assert.equal(await db.crmPipeline.count({where:{tenantId:targetId}}),0);
  assert.equal(await db.internalWorkflow.count({where:{tenantId:targetId}}),0);
  assert.equal(await db.department.count({where:{tenantId:sourceId}}),0);
  const tenant=await db.tenant.findUniqueOrThrow({where:{id:targetId}});
  assert.equal(tenant.integrations.onboarding.segmentId,'music-school');assert.equal(Object.keys(tenant.integrations.businessFlows).length,1);assert.equal(tenant.integrations.assistant.agents.length,7);assert.equal(tenant.integrations.assistant.agents.some(a=>a.id==='vexora:web-designer'),true);
  await db.user.create({data:{id:sharedId,email:randomUUID()+'@example.test',name:'Shared CI',passwordHash:'not-a-login',isActive:true}});
  await db.membership.createMany({data:[{tenantId:sourceId,userId:sharedId,role:'AGENT'},{tenantId:targetId,userId:sharedId,role:'AGENT'}]});
  await assert.rejects(()=>service.updateUserProfile(sharedId,targetId,false,{name:'Leak'}),/outra empresa/i);
  await assert.rejects(()=>service.companySession(userId,randomUUID()));
  console.log('Company creation, concurrent idempotency and isolation OK');
 }finally{
  const rows=await db.membership.findMany({where:{userId},select:{tenantId:true}});
  await db.tenant.deleteMany({where:{id:{in:rows.map(r=>r.tenantId)}}});
  await db.user.deleteMany({where:{id:{in:[userId,sharedId]}}});await db.$disconnect();
 }
}
main().catch(error=>{console.error(error);process.exitCode=1});
