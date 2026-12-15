/* Disposable container only: synthetic data, no live keys or publishing. */
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const Database=require('better-sqlite3');
const jwt=require('jsonwebtoken');
const secret='isolated-marketing-smoke-credential-20261124';
const root='http://127.0.0.1:3070';
const dbPath='/tmp/graphic-smoke.sqlite';
const env={...process.env,NODE_ENV:'production',PORT:'3070',APP_URL:root,DATABASE_PATH:dbPath,
  JWT_SECRET:secret,V79_MARKETING_LAUNCH_SECRET:secret,V79_HUB_PROVISION_SECRET:secret,
  V79_PLATFORM_SHARED_SECRET:secret,V79_MARKETING_SEED_DEMO:'0',V79_ALLOW_LEGACY_LOGIN:'0',
  V79_ENTITLEMENT_RECHECK_ENABLED:'0',V79_MARKETING_PRODUCTION_ENABLED:'0',
  V79_STUDIO_PUBLISH_ENABLED:'0',V79_ENABLE_SIMULATED_PUBLISHER:'0',
  V79_PERSONAL_IMAGE_GENERATION_ENABLED:'0',V79_MEDIA_CLOUD_SPEND_POLICY_ENABLED:'0'};
const child=spawn(process.execPath,['dist/server.cjs'],{env,stdio:['ignore','ignore','inherit']});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let tests=0;
function pass(name){tests++;console.log('PASS',name);}
async function request(path,token,body){
  const headers={};if(token)headers.authorization='Bearer '+token;
  if(body!==undefined){headers.origin=root;headers['content-type']='application/json';}
  const r=await fetch(root+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  return {status:r.status,data:await r.json().catch(()=>({}))};
}
async function main(){
  for(let i=0;i<50;i++){try{if((await request('/api/health')).status===200)break;}catch{}if(i===49)throw Error('Server failed to start');await sleep(200);}
  const db=new Database(dbPath);
  try{
    const now=new Date().toISOString();
    for(const id of ['tenant-a','tenant-b'])db.prepare('INSERT INTO businesses(id,name,slug,industry,created_at) VALUES(?,?,?,?,?)').run(id,'Synthetic '+id,id,'Test',now);
    for(const [id,tenant,role] of [['owner-a','tenant-a','BUSINESS_OWNER'],['owner-b','tenant-b','BUSINESS_OWNER'],['viewer-a','tenant-a','MARKETING_VIEWER'],['member-a','tenant-a','MARKETING_STAFF']]){
      db.prepare('INSERT INTO users(id,email,password_hash,name,role,business_id,created_at) VALUES(?,?,?,?,?,?,?)').run(id,id+'@example.invalid','no-real-password',id,role,tenant,now);
    }
  }finally{db.close();}
  const token=(id,businessId,role='BUSINESS_OWNER')=>jwt.sign({id,businessId,role,name:id,email:id+'@example.invalid'},secret,{issuer:'v79-marketing',audience:'v79-marketing',expiresIn:'5m'});
  const a=token('owner-a','tenant-a'),b=token('owner-b','tenant-b'),v=token('viewer-a','tenant-a','MARKETING_VIEWER'),m=token('member-a','tenant-a','MARKETING_STAFF');
  const prompt='a'.repeat(8000),body={prompt,headline:'Caribbean & technology',dimension:'1080x1350',platformTarget:'Instagram portrait',style:'Social Graphic'};
  assert.equal((await request('/api/auth/me',a)).status,200);pass('authenticated HTTP session');
  assert.equal((await request('/api/ai/generate-image',undefined,body)).status,401);pass('unauthenticated image request denied');
  assert.equal((await request('/api/ai/generate-image',v,body)).status,403);pass('read-only role cannot generate');
  const generated=await request('/api/ai/generate-image',a,body);assert.equal(generated.status,200);assert.equal(generated.data.source,'brand-template');assert.equal(generated.data.creditsCharged,0);
  const svg=Buffer.from(generated.data.imageUrl.split(',')[1],'base64').toString();assert.match(svg,/width="1080" height="1350"/);assert.match(svg,/Caribbean &amp;/);assert.match(svg,/technology/);pass('8000-character prompt and exact 1080x1350 safe SVG');
  const invalid=await request('/api/ai/generate-image',a,{...body,prompt:prompt+'b'});assert.equal(invalid.status,400);assert.equal(invalid.data.code,'INVALID_GRAPHIC_INPUT');pass('8001-character prompt returns readable validation');
  assert.equal((await request('/api/assets',a,{imageUrl:'data:image/svg+xml;base64,PHN2Zy8+',prompt:'not server-generated',dimension:'1080x1080',platformTarget:'test'})).status,400);pass('browser-supplied media rejected');
  const receipt={generationToken:generated.data.generationToken};
  assert.equal((await request('/api/assets',b,receipt)).status,404);assert.equal((await request('/api/assets',m,receipt)).status,404);pass('cross-business and cross-member save denied');
  const first=await request('/api/assets',a,receipt);assert.equal(first.status,201);assert.equal(first.data.asset.prompt,prompt);assert.equal(first.data.asset.dimension,'1080x1350');
  const second=await request('/api/assets',a,receipt);assert.equal(second.data.asset.id,first.data.asset.id);
  assert.equal((await request('/api/assets',a)).data.assets.length,1);assert.equal((await request('/api/assets',b)).data.assets.length,0);pass('immutable asset metadata, idempotent save, tenant isolation');
  const cloud=await request('/api/creative/personal-image',a,{prompt:'A synthetic test background, no actual provider use',aspectRatio:'1:1',useMyKey:true,acknowledgeCost:true,acknowledgeExternalProcessing:true,studio:{dimension:'1080x1080',platformTarget:'Square'}});
  assert.equal(cloud.status,503);pass('cloud image generation fails closed with spending policy disabled');
  console.log('HTTP smoke tests passed:',tests);
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>child.kill());
