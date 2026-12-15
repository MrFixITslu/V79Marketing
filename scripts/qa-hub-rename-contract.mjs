// Offline paired-source contract test. Supply the reviewed Hub source root.
// The production helper and actual Hub handler/authorisation are used; only persistence is simulated.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {requestHubOrganizationRename} from '../src/lib/platform.ts';
const hub=process.env.V79_QA_HUB_SOURCE;
assert.ok(hub,'Explicit reviewed Hub source required');
const load=name=>import(pathToFileURL(resolve(hub,'server',name)).href);
const {createMarketingRenameHandler}=await load('marketing-rename-endpoint.mjs');
const {resolveMarketingScopedOwner,validateMarketingRenameAuthorization}=await load('marketing-rename-authorization.mjs');
const {verifyPlatformRequest}=await load('platform-contract.mjs');
const key='synthetic-marketing-rename-paired-fixture-only';
const org='qa-org', owner='qa-owner', scoped='qa-scoped-owner';
const input={organizationId:org,scopedOwnerUserId:scoped,marketingBusinessId:'qa-business',marketingUserId:'qa-marketing-user',expectedName:'Old Name',name:'New Name'};
const state=()=>({organizations:[{id:org,status:'active',name:'Old Name'}],users:[{id:owner}],memberships:[{organizationId:org,userId:owner,status:'active',role:'owner'}],appEntitlements:[{organizationId:org,appId:'app-marketing',enabled:true}],organizationPlans:[{organizationId:org,status:'active',accessPolicyType:'paid',paidThroughAt:new Date(Date.now()+86400000).toISOString()}],appTenantMappings:[{organizationId:org,appId:'app-marketing',status:'active',externalTenantId:'qa-business',externalOwnerId:'qa-marketing-user'}]});
process.env.V79_HUB_INTERNAL_URL='http://hub.example.test';
process.env.V79_MARKETING_LAUNCH_SECRET=key;
process.env.V79_PLATFORM_SHARED_SECRET='different-synthetic-summary-key-not-for-rename';
function fixture({mutate=()=>{},tamper=false,duplicate=false,replyOverride=null}={}){
 const s=state();mutate(s);let calls=0,requests=0;
 const handler=createMarketingRenameHandler({verify:verifyPlatformRequest,secret:()=>key,resolveScopedOwner:(o,u)=>resolveMarketingScopedOwner(s,o,u,(id,tenant)=>id===owner&&tenant===org?scoped:'different'),rename:async i=>{
  validateMarketingRenameAuthorization(s,{organizationId:i.organizationId,...i.marketingAuthorization});
  assert.deepEqual(i.destinations,['tiquet','pos']);assert.equal(i.auditEvent.actorUserId,owner);
  calls++;s.organizations[0].name=i.name;return {applied:!duplicate,duplicate,revision:2,state:s};
 }});
 const fetchImpl=async(url,options)=>{
  requests++;
  assert.equal(url.pathname,'/api/platform/organization/rename');assert.equal(options.redirect,'error');
  const b=JSON.parse(options.body);
  assert.equal(typeof b.eventId,'string');assert.ok(Number.isFinite(Date.parse(b.occurredAt)));
  assert.ok(!Object.hasOwn(b,'hubOwnerUserId'));
  const headers=new Headers(options.headers);
  if(tamper)headers.set('x-v79-signature','invalid');
  let status,payload;
  await handler({body:b,rawBody:Buffer.from(options.body),get:n=>headers.get(n)||''},{setHeader(){},status(n){status=n;return this},json(v){payload=v;return this}});
  if(replyOverride)payload=replyOverride(payload);
  return new Response(JSON.stringify(payload),{status});
 };
 return {fetchImpl,get calls(){return calls},get requests(){return requests}};
}
test('actual Hub handler accepts signed scoped owner, exact identity and pending delivery',async()=>{const f=fixture();assert.deepEqual(await requestHubOrganizationRename(input,f.fetchImpl),{ok:true});assert.equal(f.calls,1);assert.equal(f.requests,1)});
test('actual Hub duplicate acknowledgement accepted',async()=>{const f=fixture({duplicate:true});assert.deepEqual(await requestHubOrganizationRename(input,f.fetchImpl),{ok:true})});
test('wrong scope, wrong tenant and wrong local owner denied',async()=>{for(const bad of [{scopedOwnerUserId:'other'},{organizationId:'other'},{marketingUserId:'other'},{marketingBusinessId:'other'}]){const f=fixture();assert.deepEqual(await requestHubOrganizationRename({...input,...bad},f.fetchImpl),{ok:false,status:403});assert.equal(f.calls,0)}});
test('expired entitlement and revoked owner denied',async()=>{for(const mutate of [s=>s.organizationPlans[0].paidThroughAt=new Date(Date.now()-86400000).toISOString(),s=>s.memberships[0].status='revoked']){const f=fixture({mutate});assert.deepEqual(await requestHubOrganizationRename(input,f.fetchImpl),{ok:false,status:403});assert.equal(f.calls,0)}});
test('stale expected name cannot overwrite canonical Hub state',async()=>{const f=fixture({mutate:s=>s.organizations[0].name='Newer Name'});assert.deepEqual(await requestHubOrganizationRename(input,f.fetchImpl),{ok:false,status:409});assert.equal(f.calls,0)});
test('invalid signature rejected without persistence',async()=>{const f=fixture({tamper:true});assert.deepEqual(await requestHubOrganizationRename(input,f.fetchImpl),{ok:false,status:503});assert.equal(f.calls,0)});
test('mismatched or missing acknowledgement never confirms local rename',async()=>{for(const override of [p=>({...p,organizationId:'other'}),p=>({...p,name:'other'}),p=>({...p,accepted:false})]){const f=fixture({replyOverride:override});assert.deepEqual(await requestHubOrganizationRename(input,f.fetchImpl),{ok:false,status:503})}});
test('unavailable Hub does not cause automatic retry or local fallback',async()=>{let calls=0;const fail=async()=>{calls++;throw Error('synthetic outage')};assert.deepEqual(await requestHubOrganizationRename(input,fail),{ok:false,status:503});assert.equal(calls,1)});
test('missing dedicated signing configuration never uses shared summary key',async()=>{const previous=process.env.V79_MARKETING_LAUNCH_SECRET;try{delete process.env.V79_MARKETING_LAUNCH_SECRET;let calls=0;assert.deepEqual(await requestHubOrganizationRename(input,async()=>{calls++;throw Error('unexpected')}),{ok:false,status:503});assert.equal(calls,0)}finally{process.env.V79_MARKETING_LAUNCH_SECRET=previous}});
