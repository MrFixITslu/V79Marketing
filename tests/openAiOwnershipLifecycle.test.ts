import {describe,it,expect,vi} from 'vitest';
import Database from 'better-sqlite3';
import {createHash,randomUUID,randomBytes} from 'node:crypto';
import {ensureOpenAiKeyOwnership,claimOpenAiKeyFingerprint,ownsOpenAiKeyFingerprint} from '../src/lib/mediaKeyOwnership.js';
import {ensureMediaKeyTable,saveOwnMediaKey,deleteOwnMediaKey,readOwnMediaCredential} from '../src/lib/mediaProviderVault.js';
import {createHubEntitlementChecker} from '../src/lib/hubEntitlement.js';
import {openAiImageEnabled,openAiImageInput,requestOpenAiImage} from '../src/lib/personalOpenAiImage.js';

const owner={businessId:'sample-a',id:'member-a'};
const colleague={businessId:'sample-a',id:'member-b'};
const otherTenant={businessId:'sample-b',id:'member-c'};
const digest=createHash('sha256').update('synthetic-ownership-record-only').digest('hex');
function memory(){
  const db=new Database(':memory:');
  db.exec("PRAGMA foreign_keys=ON;CREATE TABLE businesses(id TEXT PRIMARY KEY);CREATE TABLE users(id TEXT PRIMARY KEY,business_id TEXT NOT NULL);INSERT INTO businesses VALUES('sample-a'),('sample-b');INSERT INTO users VALUES('member-a','sample-a'),('member-b','sample-a'),('member-c','sample-b')");
  ensureMediaKeyTable(db);
  return db;
}
describe('OpenAI credential ownership lifecycle',()=>{
  it('keeps the original fingerprint binding after disconnect and account removal',()=>{
    const db=memory();try{
      claimOpenAiKeyFingerprint(db,owner,digest);
      expect(ownsOpenAiKeyFingerprint(db,owner,digest)).toBe(true);
      expect(ownsOpenAiKeyFingerprint(db,colleague,digest)).toBe(false);
      expect(ownsOpenAiKeyFingerprint(db,otherTenant,digest)).toBe(false);
      expect(()=>claimOpenAiKeyFingerprint(db,colleague,digest)).toThrow();
      expect(()=>claimOpenAiKeyFingerprint(db,otherTenant,digest)).toThrow();
      db.prepare('DELETE FROM users WHERE id=?').run(owner.id);
      ensureMediaKeyTable(db);
      expect(()=>claimOpenAiKeyFingerprint(db,otherTenant,digest)).toThrow();
      expect(ownsOpenAiKeyFingerprint(db,owner,digest)).toBe(true);
      expect(db.prepare('SELECT COUNT(*) n FROM openai_key_ownership').get()).toEqual({n:1});
    }finally{db.close();}
  });
  it('makes repeated migration and original-owner claim idempotent',()=>{
    const db=memory();try{
      claimOpenAiKeyFingerprint(db,owner,digest);
      ensureOpenAiKeyOwnership(db);
      claimOpenAiKeyFingerprint(db,owner,digest);
      expect(db.prepare('SELECT COUNT(*) n FROM openai_key_ownership').get()).toEqual({n:1});
      expect(()=>claimOpenAiKeyFingerprint(db,owner,'invalid')).toThrow();
    }finally{db.close();}
  });
  it('blocks cross-tenant account identity substitution at the ownership ledger',()=>{
    const db=memory();try{
      claimOpenAiKeyFingerprint(db,owner,digest);
      expect(ownsOpenAiKeyFingerprint(db,{...owner,businessId:otherTenant.businessId},digest)).toBe(false);
      expect(ownsOpenAiKeyFingerprint(db,{...otherTenant,id:owner.id},digest)).toBe(false);
    }finally{db.close();}
  });
  it('forces a fresh Hub decision despite a cached positive lease',async()=>{
    let allowed=true,calls=0;
    const check=createHubEntitlementChecker({baseUrl:'http://127.0.0.1:1',secret:'test-only-hub-signing-material-for-unit-check',now:()=>1000,
      transport:async()=>{calls++;return new Response(JSON.stringify({allowed,validForSeconds:30}),{status:200});}});
    const input={organizationId:'sample-a',scopedUserId:'member-a'};
    expect(await check(input)).toBe(true);
    allowed=false;
    expect(await check(input)).toBe(true);
    expect(calls).toBe(1);
    expect(await check({...input,fresh:true})).toBe(false);
    expect(calls).toBe(2);
    expect(await check(input)).toBe(false);
  });
  it('requires the three provider policy gates',()=>{
    const env={V79_OPENAI_PERSONAL_IMAGE_ENABLED:'1',V79_MEDIA_CLOUD_SPEND_POLICY_ENABLED:'1',V79_ENTITLEMENT_RECHECK_ENABLED:'1'};
    expect(openAiImageEnabled(env)).toBe(true);
    for(const key of Object.keys(env))expect(openAiImageEnabled({...env,[key]:'0'})).toBe(false);
  });
  it('rejects caller-selected account and routing overrides',()=>{
    const input={requestId:randomUUID(),prompt:'An original promotional artwork for a local business',aspectRatio:'4:5',useMyKey:true,acknowledgeCost:true,acknowledgeExternalProcessing:true};
    expect(openAiImageInput.safeParse(input).success).toBe(true);
    for(const extra of [{businessId:owner.businessId},{userId:owner.id},{model:'other'},{baseUrl:'https://example.invalid'},{acknowledgeCost:false},{acknowledgeExternalProcessing:false}])
      expect(openAiImageInput.safeParse({...input,...extra}).success).toBe(false);
  });
  it('does not dispatch a provider request when a member has no registered personal credential',async()=>{
    const db=memory();try{
      let dispatches=0;
      const input={requestId:randomUUID(),prompt:'An original promotional artwork for a local business',aspectRatio:'4:5' as const,useMyKey:true as const,acknowledgeCost:true as const,acknowledgeExternalProcessing:true as const};
      claimOpenAiKeyFingerprint(db,owner,digest);
      const options={enabled:true,hubAuthorised:true,revalidate:async()=>true,generate:async()=>{dispatches++;throw Error('Unexpected dispatch');}};
      for(const actor of [colleague,otherTenant])
        await expect(requestOpenAiImage(db,actor,input,options)).rejects.toThrow('Connect your own OpenAI key');
      expect(dispatches).toBe(0);
    }finally{db.close();}
  });
});

describe('Durable ownership lifecycle integration',()=>{
  it('preserves the binding when an owner disconnects, including after key replacement',()=>{
    // Disposable in-memory data only. Random test strings cannot authenticate
    // to a real provider; no provider transport is invoked.
    const db=memory();
    vi.stubEnv('V79_MEDIA_CREDENTIALS_MASTER_KEY',randomBytes(32).toString('base64url'));
    try{
      const original='sk-'+randomBytes(32).toString('hex');
      const replacement='sk-'+randomBytes(32).toString('hex');
      saveOwnMediaKey(db,owner,'openai',original);
      expect(!!readOwnMediaCredential(db,owner,'openai')).toBe(true);
      expect(readOwnMediaCredential(db,colleague,'openai')).toBeNull();
      expect(readOwnMediaCredential(db,otherTenant,'openai')).toBeNull();
      expect(()=>saveOwnMediaKey(db,otherTenant,'openai',original)).toThrow();
      saveOwnMediaKey(db,owner,'openai',replacement);
      expect(deleteOwnMediaKey(db,owner,'openai').deleted).toBe(true);
      expect(readOwnMediaCredential(db,owner,'openai')).toBeNull();
      for(const candidate of [original,replacement])
        expect(()=>saveOwnMediaKey(db,colleague,'openai',candidate)).toThrow();
      saveOwnMediaKey(db,owner,'openai',original);
      expect(!!readOwnMediaCredential(db,owner,'openai')).toBe(true);
      expect(db.pragma('foreign_key_check')).toEqual([]);
    }finally{db.close();vi.unstubAllEnvs();}
  });
});

describe('OpenAI paid-request execution boundary',()=>{
  const input=()=>({requestId:randomUUID(),prompt:'An original editorial marketing image for a local business',aspectRatio:'4:5' as const,useMyKey:true as const,acknowledgeCost:true as const,acknowledgeExternalProcessing:true as const});
  const fixtureImage={mimeType:'image/jpeg' as const,bytes:Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(256)])};
  it('uses only the active initiating member binding, once per request, with an inert test renderer',async()=>{
    const db=memory();vi.stubEnv('V79_MEDIA_CREDENTIALS_MASTER_KEY',randomBytes(32).toString('base64url'));
    try{
      const a='sk-'+randomBytes(32).toString('hex'),b='sk-'+randomBytes(32).toString('hex');
      saveOwnMediaKey(db,owner,'openai',a);
      saveOwnMediaKey(db,otherTenant,'openai',b);
      const observed:string[]=[];
      const options={enabled:true,hubAuthorised:true,revalidate:async()=>true,generate:async(value:string)=>{
        // Compare only in memory; neither credentials nor provider calls leave the fixture.
        observed.push(value===a?'owner':value===b?'other':'unexpected');
        return fixtureImage;
      }};
      const request=input();
      await requestOpenAiImage(db,owner,request,options);
      await expect(requestOpenAiImage(db,owner,request,options)).rejects.toThrow();
      await expect(requestOpenAiImage(db,colleague,input(),options)).rejects.toThrow();
      await requestOpenAiImage(db,otherTenant,request,options);
      expect(observed).toEqual(['owner','other']);
      expect(db.prepare("SELECT COUNT(*) n FROM personal_media_generation_attempts WHERE status='SUCCEEDED'").get()).toEqual({n:2});
    }finally{db.close();vi.unstubAllEnvs();}
  });
  it('stops dispatch when an owner removes the binding during entitlement verification',async()=>{
    const db=memory();vi.stubEnv('V79_MEDIA_CREDENTIALS_MASTER_KEY',randomBytes(32).toString('base64url'));
    try{
      saveOwnMediaKey(db,owner,'openai','sk-'+randomBytes(32).toString('hex'));
      let calls=0;
      await expect(requestOpenAiImage(db,owner,input(),{enabled:true,hubAuthorised:true,revalidate:async()=>{
        deleteOwnMediaKey(db,owner,'openai');return true;
      },generate:async()=>{calls++;return fixtureImage;}})).rejects.toThrow('Request blocked before provider dispatch');
      expect(calls).toBe(0);
      expect(db.prepare("SELECT status FROM personal_media_generation_attempts").get()).toEqual({status:'BLOCKED'});
    }finally{db.close();vi.unstubAllEnvs();}
  });
  it('counts five successful requests and never retries an unknown outcome',async()=>{
    const db=memory();vi.stubEnv('V79_MEDIA_CREDENTIALS_MASTER_KEY',randomBytes(32).toString('base64url'));
    try{
      saveOwnMediaKey(db,owner,'openai','sk-'+randomBytes(32).toString('hex'));
      saveOwnMediaKey(db,otherTenant,'openai','sk-'+randomBytes(32).toString('hex'));
      let calls=0;
      const opts={enabled:true,hubAuthorised:true,revalidate:async()=>true,generate:async()=>{calls++;return fixtureImage;}};
      for(let n=0;n<5;n++)await requestOpenAiImage(db,owner,input(),opts);
      await expect(requestOpenAiImage(db,owner,input(),opts)).rejects.toThrow(/limit/);
      await expect(requestOpenAiImage(db,otherTenant,input(),{...opts,generate:async()=>{throw Error('simulated provider timeout');}})).rejects.toThrow(/uncertain/);
      await expect(requestOpenAiImage(db,otherTenant,input(),opts)).rejects.toThrow(/unresolved/);
      expect(calls).toBe(5);
    }finally{db.close();vi.unstubAllEnvs();}
  });
});
