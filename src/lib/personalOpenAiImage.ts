import {createHash,randomUUID} from 'node:crypto';
import type Database from 'better-sqlite3';
import {z} from 'zod';
import {readOwnMediaCredential,type MediaKeyActor} from './mediaProviderVault.js';
import {cloudImageInput,ensureCloudImageAttempts,type ProviderImage} from './personalGeminiImage.js';

export const openAiImageInput=cloudImageInput.extend({requestId:z.string().uuid()}).strict();
export type OpenAiImageInput=z.infer<typeof openAiImageInput>;
export const OPENAI_IMAGE_MODEL='gpt-image-2.6-flare';
export const OPENAI_IMAGE_MONTHLY_LIMIT=5;
const MAX_BYTES=5*1024*1024;
export function openAiImageEnabled(env:NodeJS.ProcessEnv=process.env){
  return env.V79_OPENAI_PERSONAL_IMAGE_ENABLED==='1'&&env.V79_MEDIA_CLOUD_SPEND_POLICY_ENABLED==='1'&&env.V79_ENTITLEMENT_RECHECK_ENABLED==='1';
}
export function ensureOpenAiImageAttempts(db:Database.Database){
  ensureCloudImageAttempts(db);
  const columns=db.pragma('table_info(personal_media_generation_attempts)') as {name:string}[];
  if(!columns.some(c=>c.name==='client_request_id'))
    db.exec("ALTER TABLE personal_media_generation_attempts ADD COLUMN client_request_id TEXT");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_personal_image_request ON personal_media_generation_attempts(business_id,user_id,client_request_id) WHERE client_request_id IS NOT NULL");
}
type Aspect=OpenAiImageInput['aspectRatio'];
type Generate=(key:string,prompt:string,aspect:Aspect,safetyId:string)=>Promise<ProviderImage>;
export const generateOpenAiImage:Generate=async(key,prompt,aspect,safetyId)=>{
  // Fixed HTTPS endpoint and model; no client-supplied URL, header, org, project or model.
  // No SDK retries, no redirects, and never log provider response/error data.
  const size=aspect==='1:1'?'1024x1024':aspect==='4:5'?'1024x1280':'1008x1792';
  const response=await fetch('https://api.openai.com/v1/images/generations',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(180000),
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({model:OPENAI_IMAGE_MODEL,prompt,n:1,size,quality:'medium',
      output_format:'jpeg',output_compression:85,background:'opaque',safety_identifier:safetyId}),
  });
  if(!response.ok||!response.body){await response.body?.cancel();throw Error('Provider request unavailable');}
  const reader=response.body.getReader(),chunks:Buffer[]=[];let count=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;
    if(count>8*1024*1024)throw Error('Provider response exceeds capacity');chunks.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});}
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const encoded=data?.data?.length===1?data.data[0]?.b64_json:null;
  if(typeof encoded!=='string'||encoded.length>Math.ceil(MAX_BYTES*4/3)+4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
    throw Error('Unexpected provider image');
  return {mimeType:'image/jpeg',bytes:Buffer.from(encoded,'base64')};
};
export async function requestOpenAiImage(db:Database.Database,actor:MediaKeyActor,input:OpenAiImageInput,
  options:{enabled:boolean;hubAuthorised:boolean;revalidate:()=>Promise<boolean>;generate?:Generate}){
  const req=openAiImageInput.parse(input);
  if(!options.enabled||!options.hubAuthorised||typeof options.revalidate!=='function')throw Error('OpenAI image generation disabled');
  ensureOpenAiImageAttempts(db);
  const credential=readOwnMediaCredential(db,actor,'openai');
  if(!credential)throw Error('Connect your own OpenAI key');
  const prompt='Create one original, professional marketing image. Respect the requested visual brief; do not invent statistics, testimonials or brand endorsements. Keep important elements away from crop edges. Brief: '+req.prompt;
  const id=randomUUID(),created=new Date().toISOString();
  const month=new Date();month.setUTCDate(1);month.setUTCHours(0,0,0,0);
  db.transaction(()=>{
    if(!db.prepare('SELECT 1 FROM users WHERE id=? AND business_id=?').get(actor.id,actor.businessId))throw Error('Personal authorisation unavailable');
    const attempts=db.prepare("SELECT COUNT(*) n FROM personal_media_generation_attempts WHERE business_id=? AND user_id=? AND provider='openai' AND created_at>=? AND status<>'BLOCKED'").get(actor.businessId,actor.id,month.toISOString()) as {n:number};
    const active=db.prepare("SELECT COUNT(*) n FROM personal_media_generation_attempts WHERE business_id=? AND user_id=? AND status IN ('DISPATCHING','UNKNOWN')").get(actor.businessId,actor.id) as {n:number};
    const global=db.prepare("SELECT COUNT(*) n FROM personal_media_generation_attempts WHERE provider='openai' AND status='DISPATCHING'").get() as {n:number};
    if(attempts.n>=OPENAI_IMAGE_MONTHLY_LIMIT||active.n>0||global.n>=2)throw Error('Generation limit or unresolved request reached');
    db.prepare("INSERT INTO personal_media_generation_attempts(id,business_id,user_id,provider,credential_generation,model,prompt_sha256,status,created_at,client_request_id) VALUES (?,?,?,?,?,?,?,'DISPATCHING',?,?)")
      .run(id,actor.businessId,actor.id,'openai',credential.generationId,OPENAI_IMAGE_MODEL,createHash('sha256').update(prompt).digest('hex'),created,req.requestId);
  }).immediate();
  let dispatched=false;
  try{
    if(!await options.revalidate())throw Error('Hub entitlement unavailable');
    const current=readOwnMediaCredential(db,actor,'openai');
    if(!current||current.generationId!==credential.generationId)throw Error('Credential changed');
    const safetyId=createHash('sha256').update('v79-image-user:'+actor.businessId+':'+actor.id).digest('hex');
    dispatched=true;
    const image=await (options.generate||generateOpenAiImage)(current.value,prompt,req.aspectRatio,safetyId);
    const bytes=image.bytes;
    if(image.mimeType!=='image/jpeg'||!Buffer.isBuffer(bytes)||bytes.length<128||bytes.length>MAX_BYTES||bytes.subarray(0,3).toString('hex')!=='ffd8ff')
      throw Error('Invalid generated image');
    db.prepare("UPDATE personal_media_generation_attempts SET status='SUCCEEDED',finished_at=? WHERE id=?").run(new Date().toISOString(),id);
    return {jobId:id,model:OPENAI_IMAGE_MODEL,provider:'openai',source:'cloud-ai-image',format:req.aspectRatio,
      imageSha256:createHash('sha256').update(bytes).digest('hex'),imageUrl:'data:image/jpeg;base64,'+bytes.toString('base64'),
      connectionVerified:true,actualProviderCostUsd:null,priceStatus:'Billed by OpenAI to your own project; actual cost unverified'};
  }catch{
    db.prepare("UPDATE personal_media_generation_attempts SET status=?,finished_at=? WHERE id=?").run(dispatched?'UNKNOWN':'BLOCKED',new Date().toISOString(),id);
    throw Error(dispatched?'Provider outcome uncertain; no automatic retry':'Request blocked before provider dispatch');
  }
}
