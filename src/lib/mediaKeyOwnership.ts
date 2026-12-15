import {createHash} from 'node:crypto';
import type Database from 'better-sqlite3';
import type {MediaKeyActor} from './mediaProviderVault.js';

function ownerRef(actor:MediaKeyActor) {
  return createHash('sha256').update(JSON.stringify(['v79-openai-owner-v1',actor.businessId,actor.id])).digest('hex');
}
export function ensureOpenAiKeyOwnership(db:Database.Database) {
  // A non-reusable digest, not a credential. Retain ownership after disconnect
  // and account removal so a previously registered key cannot be rebound.
  db.exec("CREATE TABLE IF NOT EXISTS openai_key_ownership (fingerprint TEXT PRIMARY KEY CHECK(length(fingerprint)=64), owner_ref TEXT NOT NULL CHECK(length(owner_ref)=64), created_at TEXT NOT NULL)");
}
export function ownsOpenAiKeyFingerprint(db:Database.Database,actor:MediaKeyActor,fingerprint:string) {
  if(!/^[a-f0-9]{64}$/.test(fingerprint))return false;
  const row=db.prepare('SELECT owner_ref FROM openai_key_ownership WHERE fingerprint=?').get(fingerprint) as {owner_ref:string}|undefined;
  return row?.owner_ref===ownerRef(actor);
}
export function claimOpenAiKeyFingerprint(db:Database.Database,actor:MediaKeyActor,fingerprint:string) {
  if(!/^[a-f0-9]{64}$/.test(fingerprint))throw Error('Credential ownership unavailable');
  db.prepare('INSERT OR IGNORE INTO openai_key_ownership(fingerprint,owner_ref,created_at) VALUES(?,?,?)')
    .run(fingerprint,ownerRef(actor),new Date().toISOString());
  if(!ownsOpenAiKeyFingerprint(db,actor,fingerprint))throw Error('Could not register personal provider key');
}
