import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
const secret='synthetic-search-fixture-key-not-for-production';
const now=()=>1796920000000;
const path='/api/platform/workspace-search';
const body={organizationId:'org-a',scopedUserId:'user-a',hubSessionId:'a'.repeat(64),query:'fixture',requestId:'req-a'};
function request(payload=body,signatureOverride){
 const rawBody=Buffer.from(JSON.stringify(payload)),time=String(now());
 const canonical=['POST',path,time,createHash('sha256').update(rawBody).digest('hex')].join('\n');
 const headers={'x-v79-timestamp':time,'x-v79-service-id':'v79-hub-search','x-v79-signature':signatureOverride??createHmac('sha256',secret).update(canonical).digest('hex')};
 return {method:'POST',originalUrl:path,rawBody,get:name=>headers[name]};
}
function response(){return {code:200,setHeader(){},status(code){this.code=code;return this;},json(value){this.value=value;return this;}};}
import {createWorkspaceSearch} from '../src/lib/workspace-search.mjs';
async function invoke({active=true,permission=true,req=request(),duplicate=false}={}){
 let queries=0;
 const db={prepare(sql){return {all(...args){
   if(sql.startsWith('SELECT b.id')){assert.deepEqual(args,['org-a','user-a']);const row={id:'local-a',business_id:'business-a',role:'fixture-role'};return duplicate?[row,row]:[row];}
   queries++;assert.match(sql,/WHERE business_id=\?/);assert.deepEqual(args,['business-a','fixture','fixture']);
   return [{id:'campaign-a',name:'fixture campaign'}];
 }};}};
 const res=response();
 await createWorkspaceSearch({db,secret,now,checkEntitlement:async()=>true,checkSession:async()=>active,hasContentRead:()=>permission})(req,res);
 return {res,queries};
}
test('campaign search uses exact mapped business and minimal projection',async()=>{
 const {res}=await invoke();assert.equal(res.code,200);assert.deepEqual(res.value.results,[{type:'campaign',id:'campaign-a',label:'fixture campaign',reference:'campaign-a'}]);
});
test('missing permission, ambiguous mapping or inactive identity fail closed',async()=>{
 for(const options of [{active:false},{permission:false},{duplicate:true},{req:request(body,'b'.repeat(64))}]){
  const {res,queries}=await invoke(options);assert.notEqual(res.code,200);assert.equal(queries,0);
 }
});
