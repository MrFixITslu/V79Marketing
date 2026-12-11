import { test } from 'vitest';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {installMarketingOutbox,startMarketingDashboard} from '../src/lib/marketing-dashboard-outbox.mjs';
import {createProducer} from '../src/lib/dashboard-producer.mjs';

function fixture(){
 const db=new Database(':memory:');
 db.exec("CREATE TABLE businesses(id TEXT PRIMARY KEY,hub_organization_id TEXT); INSERT INTO businesses VALUES ('a','org-a'),('b','org-b'),('c',NULL);");
 for(const table of ['posts','campaigns','customers'])db.exec("CREATE TABLE "+table+"(id TEXT,business_id TEXT,status TEXT);");
 db.exec("CREATE TABLE social_accounts(id TEXT,business_id TEXT,connected INTEGER); CREATE TABLE credit_balances(business_id TEXT,monthly_allowance INTEGER,purchased_credits INTEGER,bonus_credits INTEGER,used_credits INTEGER);");
 return db;
}
test('disabled dashboard does not install an outbox',()=>{
 const db=fixture();
 try{assert.equal(startMarketingDashboard(db,{}),undefined);assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='dashboard_change_outbox'").get().n,0);}
 finally{db.close();}
});
test('only linked tenants produce events, old acknowledgements preserve newer changes',()=>{
 const db=fixture();
 try{
  const store=installMarketingOutbox(db);
  db.exec("INSERT INTO posts VALUES ('1','a','draft'),('2','b','draft'),('3','c','draft');");
  const rows=store.pending(20);
  assert.deepEqual(rows.map(x=>x.organization_ref).sort(),['org-a','org-b']);
  const old=rows.find(x=>x.account_ref==='a');
  db.exec("UPDATE posts SET status='published' WHERE id='1';");
  store.ack('a',old.event_id);
  const fresh=store.pending(20).find(x=>x.account_ref==='a');
  assert.ok(fresh);assert.notEqual(fresh.event_id,old.event_id);
  store.ack('a',fresh.event_id);
  assert.deepEqual(store.pending(20).map(x=>x.organization_ref),['org-b']);
 }finally{db.close();}
});
test('rejected delivery is retained; successful delivery sends no business payload',async()=>{
 let now=100000, status=503;const seen=[],acks=[];
 const row={account_ref:'internal-a',organization_ref:'org-a',event_id:'fixture-event',changed_ms:now};
 const producer=createProducer({product:'marketing',store:{pending:()=>[row],ack:(...a)=>acks.push(a)},endpoint:'http://v79-hub/api/platform/dashboard-events',secret:'synthetic-test-value-not-a-real-credential',clock:()=>now,fetchImpl:async(_url,options)=>{seen.push(JSON.parse(options.body));return {status};}});
 await producer.tick();assert.equal(acks.length,0);
 now+=11000;status=202;await producer.tick();
 assert.deepEqual(acks,[['internal-a','fixture-event']]);
 assert.deepEqual(Object.keys(seen[1]).sort(),['id','occurredAt','organizationRef','type','version'].sort());
 assert.equal(seen[1].organizationRef,'org-a');
});
