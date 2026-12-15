import {signPlatformRequest} from './platform.js';
export const validMarketingLineage=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
type Binding={hubSessionId:string;organizationId:string;scopedUserId:string};
export function createMarketingHubSessionChecker({baseUrl,secret,transport=fetch,now=Date.now}:{baseUrl:string;secret:string;transport?:typeof fetch;now?:()=>number}){
 const url=new URL('/api/platform/session/status',baseUrl);
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||secret.length<32)throw Error('Invalid Marketing Hub session configuration');
 return async({hubSessionId,organizationId,scopedUserId}:Binding):Promise<boolean>=>{
  if(!validMarketingLineage(hubSessionId)||typeof organizationId!=='string'||organizationId.length<5||organizationId.length>180||typeof scopedUserId!=='string'||scopedUserId.length<5||scopedUserId.length>180)return false;
  const body=JSON.stringify({product:'marketing',hubSessionId,organizationId,scopedUserId}),timestamp=String(now());
  const signature=signPlatformRequest({method:'POST',pathname:url.pathname,timestamp,body,secret});
  try{const r=await transport(url,{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(3500),headers:{'content-type':'application/json','x-v79-service-id':'v79-marketing','x-v79-timestamp':timestamp,'x-v79-signature':signature}});return r.ok&&(await r.json())?.active===true}catch{return false}
 };
}
