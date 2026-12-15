import { createHmac, createHash, timingSafeEqual } from 'node:crypto';

const path='/api/platform/workspace-search';
const id=v=>typeof v==='string'&&/^[A-Za-z0-9._:@-]{1,180}$/.test(v);
const lineage=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function createWorkspaceSearch({db,secret,checkSession,checkEntitlement,hasContentRead,now=Date.now}){
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if(typeof secret!=='string'||secret.length<32||!checkSession||!checkEntitlement)
      return res.status(503).json({error:'Search unavailable'});
    const time=req.get('x-v79-timestamp'),sig=req.get('x-v79-signature');
    if(req.method!=='POST'||req.originalUrl!==path||req.get('x-v79-service-id')!=='v79-hub-search'||
       !Buffer.isBuffer(req.rawBody)||req.rawBody.length>4096||!/^\d{13}$/.test(time||'')||
       Math.abs(now()-Number(time))>30000||!lineage(sig))return res.status(401).json({error:'Search unavailable'});
    const canonical=['POST',path,time,createHash('sha256').update(req.rawBody).digest('hex')].join('\n');
    if(!timingSafeEqual(createHmac('sha256',secret).update(canonical).digest(),Buffer.from(sig,'hex')))
      return res.status(401).json({error:'Search unavailable'});
    try{
      const b=JSON.parse(req.rawBody.toString('utf8'));
      if(!b||Object.keys(b).sort().join('|')!=='hubSessionId|organizationId|query|requestId|scopedUserId'||
        !id(b.organizationId)||!id(b.scopedUserId)||!id(b.requestId)||!lineage(b.hubSessionId)||
        typeof b.query!=='string'||b.query.trim().length<2||b.query.length>100||/[\x00-\x1f\x7f]/.test(b.query))
        return res.status(400).json({error:'Search unavailable'});
      const identity={organizationId:b.organizationId,scopedUserId:b.scopedUserId,hubSessionId:b.hubSessionId};
      const live=async()=>await checkEntitlement(identity)===true&&await checkSession(identity)===true;
      if(!await live())return res.status(403).json({error:'Search unavailable'});
      const readActor=()=>{
        const rows=db.prepare("SELECT b.id AS business_id,u.id,u.role FROM businesses b JOIN users u ON u.business_id=b.id WHERE b.hub_organization_id=? AND u.hub_user_id=? LIMIT 2").all(b.organizationId,b.scopedUserId);
        return rows.length===1&&hasContentRead(rows[0].role)?rows[0]:null;
      };
      const actor=readActor();
      if(!actor)return res.status(403).json({error:'Search unavailable'});
      if(!await live())return res.status(403).json({error:'Search unavailable'});
      const current=readActor();
      if(!current||current.id!==actor.id||current.business_id!==actor.business_id)return res.status(403).json({error:'Search unavailable'});
      const q=b.query.trim();
      const rows=db.prepare("SELECT id,name FROM campaigns WHERE business_id=? AND (lower(id)=lower(?) OR instr(lower(name),lower(?))>0) ORDER BY created_at DESC,id LIMIT 10").all(actor.business_id,q,q);
      return res.json({requestId:b.requestId,tenantId:b.organizationId,scopedUserId:b.scopedUserId,
        results:rows.map(p=>({type:'campaign',id:String(p.id),label:String(p.name).slice(0,500),reference:String(p.id)}))});
    }catch{return res.status(503).json({error:'Search unavailable'});}
  };
}
