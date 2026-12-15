import {createProducer} from './dashboard-producer.mjs';
const tables={
 posts:['status','business_id'],
 campaigns:['status','business_id'],
 customers:['status','business_id'],
 social_accounts:['connected','business_id'],
 credit_balances:['monthly_allowance','purchased_credits','bonus_credits','used_credits','business_id']
};
const uuid="lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))";
const stamp="CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)";
function queue(ref){
 return `INSERT INTO dashboard_change_outbox(account_ref,event_id,changed_ms)
 SELECT ${ref},${uuid},${stamp} WHERE ${ref} IS NOT NULL AND ${ref}<>''
 ON CONFLICT(account_ref) DO UPDATE SET event_id=excluded.event_id,changed_ms=excluded.changed_ms;`;
}
export function installMarketingOutbox(db){
 db.transaction(()=>{
  db.exec('CREATE TABLE IF NOT EXISTS dashboard_change_outbox(account_ref TEXT PRIMARY KEY,event_id TEXT NOT NULL,changed_ms INTEGER NOT NULL)');
  for(const [table,columns] of Object.entries(tables)){
   db.exec(`CREATE TRIGGER IF NOT EXISTS dashboard_${table}_ins AFTER INSERT ON ${table} BEGIN ${queue('NEW.business_id')} END;
    CREATE TRIGGER IF NOT EXISTS dashboard_${table}_del AFTER DELETE ON ${table} BEGIN ${queue('OLD.business_id')} END;
    CREATE TRIGGER IF NOT EXISTS dashboard_${table}_upd AFTER UPDATE OF ${columns.join(',')} ON ${table}
    WHEN ${columns.map(c=>'OLD.'+c+' IS NOT NEW.'+c).join(' OR ')}
    BEGIN ${queue('OLD.business_id')} ${queue('NEW.business_id')} END;`);
  }
 })();
 return {pending(limit){return db.prepare(`SELECT o.account_ref,o.event_id,o.changed_ms,b.hub_organization_id AS organization_ref
 FROM dashboard_change_outbox o JOIN businesses b ON b.id=o.account_ref
 WHERE b.hub_organization_id IS NOT NULL AND b.hub_organization_id<>'' ORDER BY o.changed_ms LIMIT ?`).all(limit);},
 ack(account,id){return db.prepare('DELETE FROM dashboard_change_outbox WHERE account_ref=? AND event_id=?').run(account,id);}};
}
export function startMarketingDashboard(db,env=process.env){
 if(env.V79_DASHBOARD_EVENTS_ENABLED!=='1')return;
 const store=installMarketingOutbox(db);
 const producer=createProducer({product:'marketing',store,endpoint:env.V79_DASHBOARD_EVENT_URL,
 secret:env.V79_DASHBOARD_EVENT_MARKETING_SECRET,report:(...a)=>console.warn('[dashboard]',...a)});
 producer.start();return producer;
}
