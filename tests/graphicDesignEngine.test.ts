import {describe,it,expect} from 'vitest';
import {GRAPHIC_FORMATS,GRAPHIC_STYLES} from '../src/lib/graphicFormats.js';
import {renderGraphicTemplate} from '../src/lib/graphicTemplate.js';
import {graphicDesignSchema,graphicStyleSchema} from '../src/lib/graphicDesignSchema.js';
const base={dimension:'1080x1350',headline:'Transform Your Business with AI',businessName:'V79 Digital',color:'#0B93AA',secondary:'#14243A',accent:'#5EEAD4',style:'Social Graphic',support:'Work smarter. Save time. Grow your business.',cta:'Discover v79sl.com'};
const xml=(p:Parameters<typeof renderGraphicTemplate>[0])=>Buffer.from(renderGraphicTemplate(p).split(',')[1],'base64').toString();
describe('Professional graphic composition',()=>{
  for(const f of GRAPHIC_FORMATS){
    for(const style of GRAPHIC_STYLES){
      it(style+' adapts to '+f.id,()=>{
        const out=xml({...base,dimension:f.id,style});
        const [w,h]=f.id.split('x');
        expect(out).toContain('width="'+w+'" height="'+h+'"');
        expect(out).toContain('Transform Your Business with AI');
        expect(out).toContain('Work smarter.');
        expect(out).toContain('v79sl.com');
        expect(out).not.toMatch(/NaN|Infinity|undefined/);
      });
    }
  }
  it('each preset has a genuinely different composition',()=>{
    expect(new Set(GRAPHIC_STYLES.map(style=>xml({...base,style}))).size).toBe(10);
  });
  it('uses copy, palette and typographic settings without allowing markup',()=>{
    const out=xml({...base,headline:'<script> & "Hello"',support:'Support & care',cta:'Visit <site>',font:'Editorial',alignment:'right',position:'top',headlineScale:.8,color:'#FFFFFF'});
    expect(out).not.toContain('<script>');
    expect(out).toContain('&lt;script&gt;');
    expect(out).toContain('Support &amp; care');
    expect(out).toContain('Georgia,serif');
    expect(out).toContain('text-anchor="end"');
  });
  it('rejects unsafe schema values and unbounded design inputs',()=>{
    for(const d of [{support:'x'.repeat(181)},{cta:'x'.repeat(61)},{headlineScale:2},{alignment:'anywhere'},{font:'<script>'},{background:'data:image/svg+xml;base64,PHN2Zz4='},{background:'https://example.invalid/x.jpg'},{palette:{primary:'url(x)',secondary:'#111111',accent:'#222222'}},{background:'data:image/jpeg;base64,'+'a'.repeat(1000000)}])expect(graphicDesignSchema.safeParse(d).success).toBe(false);
    expect(graphicStyleSchema.safeParse('unknown').success).toBe(false);
    expect(graphicDesignSchema.safeParse({}).success).toBe(true);
  });
  it('does not use externally referenced images',()=>{
    const out=xml({...base,background:'https://example.invalid/background.jpg',logo:'data:image/svg+xml;base64,PHN2Zz4='});
    expect(out).not.toContain('example.invalid');
    expect(out).not.toContain('<image ');
  });
  it('supports optional logo control',()=>{
    const image='data:image/png;base64,iVBORw0KGgo=';
    expect(xml({...base,logo:image})).toContain(image);
    expect(xml({...base,logo:image,showLogo:false})).not.toContain(image);
  });
});
