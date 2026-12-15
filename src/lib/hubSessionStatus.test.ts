import {describe,it,expect,vi} from 'vitest';
import {createHmac,createHash} from 'node:crypto';
import {createMarketingHubSessionChecker} from './hubSessionStatus.js';
const secret='isolated-marketing-session-test-key-123456';
const identity={hubSessionId:'a'.repeat(64),organizationId:'qa-org-a',scopedUserId:'qa-user-a'};
describe('Marketing signed Hub session checker',()=>{
 it('signs exact request and never caches active session',async()=>{
  let active=true;
  const transport=vi.fn(async(url:any,opts:any)=>{
   expect(url.pathname).toBe('/api/platform/session/status');
   expect(opts.redirect).toBe('error');
   expect(JSON.parse(opts.body)).toEqual({product:'marketing',...identity});
   expect(opts.headers['x-v79-service-id']).toBe('v79-marketing');
   const signature=createHmac('sha256',secret).update(['POST',url.pathname,opts.headers['x-v79-timestamp'],createHash('sha256').update(opts.body).digest('hex')].join('\n')).digest('hex');
   expect(opts.headers['x-v79-signature']).toBe(signature);
   return {ok:true,json:async()=>({active})} as Response;
  });
  const check=createMarketingHubSessionChecker({baseUrl:'http://hub.invalid:3040',secret,transport:transport as any});
  expect(await check(identity)).toBe(true);
  active=false;expect(await check(identity)).toBe(false);
  expect(transport).toHaveBeenCalledTimes(2);
 });
 it('rejects malformed lineage without network calls',async()=>{
  const transport=vi.fn();
  const check=createMarketingHubSessionChecker({baseUrl:'http://hub.invalid:3040',secret,transport:transport as any});
  expect(await check({...identity,hubSessionId:'bad'})).toBe(false);expect(transport).not.toHaveBeenCalled();
 });
 it('denies HTTP errors, invalid response types, and transport failures',async()=>{
  const transport=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({active:'true'})}).mockResolvedValueOnce({ok:false}).mockRejectedValueOnce(new Error('offline'));
  const check=createMarketingHubSessionChecker({baseUrl:'http://hub.invalid:3040',secret,transport:transport as any});
  for(let i=0;i<3;i++)expect(await check(identity)).toBe(false);
 });
});
