import {describe,it,expect} from 'vitest';
import Database from 'better-sqlite3';
import {repairLegacyUserForeignKeys} from '../src/lib/repairLegacyUserForeignKeys.js';
const names=['media_provider_keys','personal_marketing_skill_versions','personal_marketing_skill_drafts'];
function fixture(){
 const db=new Database(':memory:');
 db.pragma('foreign_keys=ON');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE businesses(id TEXT PRIMARY KEY); INSERT INTO users VALUES('member-a'); INSERT INTO businesses VALUES('tenant-a');");
 for(const name of names)db.exec('CREATE TABLE '+name+' (business_id TEXT NOT NULL,user_id TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(business_id,user_id),FOREIGN KEY(business_id) REFERENCES businesses(id) ON DELETE CASCADE,FOREIGN KEY(user_id) REFERENCES "users_global_email_legacy"(id) ON DELETE CASCADE)');
 db.exec('CREATE UNIQUE INDEX idx_fixture_value ON media_provider_keys(value)');
 return db;
}
describe('historic user foreign-key repair',()=>{
 it('repairs the actual dangling parent references, preserves constraints and is idempotent',()=>{
  const db=fixture();try{
   expect(()=>db.prepare('INSERT INTO media_provider_keys VALUES(?,?,?)').run('tenant-a','member-a','fixture')).toThrow();
   repairLegacyUserForeignKeys(db);repairLegacyUserForeignKeys(db);
   expect(db.pragma('foreign_keys',{simple:true})).toBe(1);
   expect(db.pragma('foreign_key_check')).toEqual([]);
   for(const name of names){
    const fk=db.pragma('foreign_key_list('+name+')') as {table:string}[];
    expect(fk.map(f=>f.table).sort()).toEqual(['businesses','users']);
    db.prepare('INSERT INTO '+name+' VALUES(?,?,?)').run('tenant-a','member-a','fixture');
    expect(()=>db.prepare('INSERT INTO '+name+' VALUES(?,?,?)').run('tenant-a','unknown-member','invalid')).toThrow();
   }
   expect(db.prepare("SELECT name FROM sqlite_master WHERE name='idx_fixture_value'").get()).toBeTruthy();
   db.prepare('DELETE FROM users WHERE id=?').run('member-a');
   for(const name of names)expect(db.prepare('SELECT COUNT(*) n FROM '+name).get()).toEqual({n:0});
  }finally{db.close();}
 });
 it('fails atomically for an unfamiliar dependent table',()=>{
  const db=fixture();try{
   db.exec('CREATE TABLE unexpected (user_id TEXT REFERENCES users_global_email_legacy(id))');
   expect(()=>repairLegacyUserForeignKeys(db)).toThrow();
   expect((db.pragma('foreign_key_list(media_provider_keys)') as {table:string}[]).some(f=>f.table==='users_global_email_legacy')).toBe(true);
  }finally{db.close();}
 });
});
