import {afterEach,describe,expect,it,vi} from 'vitest';
import Database from 'better-sqlite3';
import {rememberGraphic,saveRememberedGraphic} from '../src/lib/graphicAssets.js';
import {renderGraphicTemplate,wrapHeadline} from '../src/lib/graphicTemplate.js';
import {GRAPHIC_FORMATS,GRAPHIC_PROMPT_LIMIT,graphicSize} from '../src/lib/graphicFormats.js';
import {buildAuthorizationUrl} from '../src/lib/socialProviders.js';
const owner={id:'owner-a',businessId:'tenant-a'};
const draft={prompt:'Original description',dimension:'1080x1080',platformTarget:'Square post',imageUrl:'data:image/svg+xml;base64,PHN2Zy8+'};
function fixture(){
  const db=new Database(':memory:');
  db.exec('CREATE TABLE media_assets (id TEXT PRIMARY KEY,business_id TEXT,prompt TEXT,dimension TEXT,platform_target TEXT,image_url TEXT,created_at TEXT)');
  return db;
}
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
describe('Graphic Studio repairs',()=>{
  it('uses a single 8000 character limit and supported dimensions',()=>{
    expect(GRAPHIC_PROMPT_LIMIT).toBe(8000);
    expect(graphicSize('1080x1350')).toEqual([1080,1350]);
    expect(()=>graphicSize('100000x100000')).toThrow();
  });
  it('renders exact dimensions, escapes XML and wraps headlines before escaping',()=>{
    for(const format of GRAPHIC_FORMATS){
      const result=renderGraphicTemplate({dimension:format.id,headline:'Caribbean & technology <for all>',businessName:'V79 & Co',color:'#123456',style:'Social Graphic'});
      const xml=Buffer.from(result.split(',')[1],'base64').toString();
      const [w,h]=graphicSize(format.id);
      expect(xml).toContain('width="'+w+'" height="'+h+'"');
      expect(xml).toContain('&amp;');
      expect(xml).not.toContain('<for all>');
      expect(xml).not.toContain('<script');
    }
    expect(wrapHeadline('hello world',5)).toEqual(['hello','world']);
  });
  it('does not embed external logos or invalid colour values',()=>{
    const result=renderGraphicTemplate({dimension:'1080x1080',headline:'Hello',businessName:'V79',color:'url(https://example.invalid)',style:'Social Graphic',logo:'https://example.invalid/logo.svg'});
    const xml=Buffer.from(result.split(',')[1],'base64').toString();
    expect(xml).not.toContain('example.invalid');
    expect(xml).toContain('#EA580C');
  });
  it('saves only the immutable server-generated draft and deduplicates retries',()=>{
    const db=fixture();try{
      const mutable={...draft};
      const token=rememberGraphic(owner,mutable);
      mutable.prompt='Changed form';mutable.dimension='1200x630';
      const first=saveRememberedGraphic(db,owner,token);
      const second=saveRememberedGraphic(db,owner,token);
      expect(first).toMatchObject(draft);
      expect(second).toEqual(first);
      expect(db.prepare('SELECT COUNT(*) AS n FROM media_assets').get()).toEqual({n:1});
    }finally{db.close();}
  });
  it('denies unknown, cross-user and cross-business tokens',()=>{
    const db=fixture();try{
      const token=rememberGraphic(owner,draft);
      expect(saveRememberedGraphic(db,{id:'owner-b',businessId:'tenant-a'},token)).toBeNull();
      expect(saveRememberedGraphic(db,{id:'owner-a',businessId:'tenant-b'},token)).toBeNull();
      expect(saveRememberedGraphic(db,owner,'unissued')).toBeNull();
      expect(db.prepare('SELECT COUNT(*) AS n FROM media_assets').get()).toEqual({n:0});
    }finally{db.close();}
  });
  it('expires previews without saving them',()=>{
    const db=fixture();try{
      vi.useFakeTimers();const token=rememberGraphic(owner,draft);
      vi.advanceTimersByTime(16*60*1000);
      expect(saveRememberedGraphic(db,owner,token)).toBeNull();
    }finally{db.close();}
  });
  it('preserves Meta configuration login instead of legacy combined scopes',()=>{
    vi.stubEnv('META_APP_ID','test-app');vi.stubEnv('META_APP_SECRET','test-secret');
    vi.stubEnv('META_FACEBOOK_CONFIG_ID','123456789');vi.stubEnv('META_INSTAGRAM_CONFIG_ID','987654321');
    const fb=new URL(buildAuthorizationUrl('facebook','state','https://example.invalid/callback'));
    const ig=new URL(buildAuthorizationUrl('instagram','state','https://example.invalid/callback'));
    expect(fb.searchParams.get('config_id')).toBe('123456789');
    expect(ig.searchParams.get('config_id')).toBe('987654321');
    expect(fb.searchParams.has('scope')).toBe(false);
    expect(ig.searchParams.has('scope')).toBe(false);
  });
});
