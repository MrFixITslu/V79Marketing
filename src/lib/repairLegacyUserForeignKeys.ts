import type Database from 'better-sqlite3';

const affected=['media_provider_keys','personal_marketing_skill_versions','personal_marketing_skill_drafts'] as const;
const quote=(value:string)=>'"'+value.replace(/"/g,'""')+'"';

// Repair the known historical migration defect on existing installations.
// Do not touch populated or unfamiliar tables. No FK checks are disabled.
export function repairLegacyUserForeignKeys(db:Database.Database) {
  db.transaction(()=>{
    const tables=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as {name:string;sql:string}[];
    const foreignKeys=(name:string)=>db.pragma('foreign_key_list('+quote(name)+')') as {table:string;from:string;to:string;on_delete:string}[];
    const broken=tables.filter(t=>foreignKeys(t.name).some(f=>f.table==='users_global_email_legacy'));
    if(!broken.length)return;
    for(const table of broken){
      if(!(affected as readonly string[]).includes(table.name))throw Error('Unrecognised legacy user foreign key; migration requires review');
      const fk=foreignKeys(table.name).filter(f=>f.table==='users_global_email_legacy');
      if(fk.length!==1||fk[0].from!=='user_id'||fk[0].to!=='id'||fk[0].on_delete!=='CASCADE')throw Error('Unexpected legacy user constraint');
      if(tables.some(t=>foreignKeys(t.name).some(f=>f.table===table.name)))throw Error('Legacy table has dependent foreign keys');
      if((db.prepare('SELECT COUNT(*) n FROM '+quote(table.name)).get() as {n:number}).n!==0)throw Error('Legacy user table contains records; manual migration required');
      const objects=db.prepare("SELECT sql FROM sqlite_master WHERE tbl_name=? AND type IN ('index','trigger') AND sql IS NOT NULL").all(table.name) as {sql:string}[];
      const replacement=table.sql.replace(/REFERENCES\s+(?:"users_global_email_legacy"|users_global_email_legacy)\s*\(/i,'REFERENCES users(');
      if(replacement===table.sql||replacement.includes('users_global_email_legacy'))throw Error('Could not safely repair legacy constraint');
      db.exec('DROP TABLE '+quote(table.name));
      db.exec(replacement);
      for(const object of objects)db.exec(object.sql);
      if(!foreignKeys(table.name).some(f=>f.table==='users'&&f.from==='user_id'&&f.to==='id'&&f.on_delete==='CASCADE'))throw Error('Repaired user constraint not verified');
    }
    if((db.pragma('foreign_key_check') as unknown[]).length)throw Error('Foreign key verification failed');
  }).immediate();
}
