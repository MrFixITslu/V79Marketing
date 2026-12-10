// Disposable actual route/schema regression, synthetic verified middleware context.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import Database from 'better-sqlite3';
import {z} from 'zod';
assert.equal(process.env.V79_QA_DISPOSABLE,'yes');
const db=new Database(':memory:');
const source=readFileSync(new URL('./qa-source/server.ts',import.meta.url),'utf8');
const schema=readFileSync(new URL('./qa-source/db.ts',import.meta.url),'utf8');
for(const table of ['users','businesses']){
 const ddl=schema.match(new RegExp('CREATE TABLE IF NOT EXISTS '+table+' \\([\\s\\S]*?\\n    \\);'))?.[0];
 assert.ok(ddl,table);db.exec(ddl);
}
const start=source.indexOf('const businessUpdateSchema = z.object('),end=source.indexOf('\nconst LEGAL_VERSION',start);
const routeStart=source.indexOf('app.put("/api/businesses/:id", authenticate, requireMarketingPermission("business.write"), requireTenantAccess,');
const routeEnd=source.indexOf('\n});',routeStart)+4;
assert.ok(start>=0&&end>start&&routeStart>=0&&routeEnd>routeStart);
let handler, release, started;
let waiting,entered;
function resetPause(){waiting=new Promise(r=>{release=r});entered=new Promise(r=>{started=r});}
resetPause();
let mode='pause',requests=0;
const rename=async()=>{requests++;if(mode==='pause'){started();await waiting;}return mode==='deny'?{ok:false,status:409}:{ok:true}};
const app={put(...args){handler=args.at(-1)}};
new Function('z','db','app','authenticate','requireMarketingPermission','requireTenantAccess','requestHubOrganizationRename',stripTypeScriptTypes(source.slice(start,end)+'\n'+source.slice(routeStart,routeEnd)))(z,db,app,()=>{},()=>()=>{},()=>{},rename);
const id='qa-business',user='qa-owner',org='qa-org';
const row=()=>db.prepare('SELECT * FROM businesses WHERE id=?').get(id);
db.prepare('INSERT INTO businesses(id,name,slug,industry,description,phone,brand_profile_json,plan,hub_organization_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,'Old Name','old-name','ICT','Old description','old-phone',JSON.stringify({fonts:{heading:'Old heading',body:'Old body'}}),'HUB',org,'2026-12-09');
db.prepare('INSERT INTO users(id,email,password_hash,name,role,business_id,hub_user_id,created_at) VALUES(?,?,?,?,?,?,?,?)').run(user,'qa@example.invalid','synthetic','Owner','BUSINESS_OWNER',id,'qa-scoped-owner','2026-12-09');
function call(body,role='BUSINESS_OWNER'){
 return new Promise(resolve=>{
  const res={headersSent:false,code:200,status(n){this.code=n;return this},json(payload){this.headersSent=true;resolve({status:this.code,payload});return this}};
  handler({params:{id},body,user:{id:user,role}},res);
 });
}
try{
 const pending=call({name:'New Name',brandProfile:{fonts:{heading:'New heading'}}});
 await entered;
 const edit=await call({description:'Concurrent description',phone:'new-phone',brandProfile:{fonts:{body:'New body'}}},'MARKETING_MANAGER');
 assert.equal(edit.status,200);
 // Hub provisioning may update subscription independently while rename is pending.
 db.prepare('UPDATE businesses SET plan=? WHERE id=?').run('PRO',id);
 release();
 const result=await pending;
 assert.equal(result.status,200);
 const final=row(),brand=JSON.parse(final.brand_profile_json);
 console.log('PROFILE_CONCURRENT_RESULT',JSON.stringify({name:final.name,description:final.description,phone:final.phone,plan:final.plan,fonts:brand.fonts}));
 assert.equal(final.name,'New Name');
 assert.equal(final.description,'Concurrent description');
 assert.equal(final.phone,'new-phone');
 assert.equal(final.plan,'PRO');
 assert.deepEqual(brand.fonts,{heading:'New heading',body:'New body'});
 assert.equal((await call({name:'Forbidden'},'MARKETING_MANAGER')).status,403);
 mode='deny';assert.equal((await call({name:'Rejected'})).status,409);assert.equal(row().name,'New Name');
 assert.equal((await call({description:'',phone:''})).status,200);assert.equal(row().description,'');assert.equal(row().phone,'');
 // A newer canonical name received during an older rename must not be overwritten.
 resetPause();mode='pause';
 const delayed=call({name:'Earlier Rename',description:'Should not be saved'});
 await entered;
 db.prepare('UPDATE businesses SET name=? WHERE id=?').run('Newer Canonical Name',id);
 release();
 const conflict=await delayed;
 assert.equal(conflict.status,409);assert.equal(conflict.payload.code,'HUB_NAME_SYNC_PENDING');
 assert.equal(row().name,'Newer Canonical Name');assert.equal(row().description,'');
 console.log('MARKETING_PROFILE_CONCURRENCY_PASS: disjoint profile/plan/brand edits preserved; manager rename denied; rejected Hub rename unchanged; empty values retained.');
}finally{db.close();}
