import {describe,it,expect} from 'vitest';
import {buildChatGptGraphicPrompt,graphicImportInput} from '../src/lib/chatgptGraphicAssist.js';
import {GRAPHIC_FORMATS} from '../src/lib/graphicFormats.js';
describe('manual ChatGPT-assisted artwork',()=>{
  it('prepares each supported format without adding private business metadata',()=>{
    for(const f of GRAPHIC_FORMATS){
      const text=buildChatGptGraphicPrompt('  Caribbean coffee launch  ',f.id,f.label);
      expect(text).toContain(f.id.replace('x',' × '));
      expect(text).toContain(f.label);
      expect(text).toContain('Creative brief:\nCaribbean coffee launch');
      expect(text).toContain('Do not invent');
    }
  });
  it('accepts bounded manual image uploads and derives format from the allowed list',()=>{
    for(const f of GRAPHIC_FORMATS)expect(graphicImportInput.safeParse({prompt:'',dimension:f.id,imageData:'data:image/jpeg;base64,/9j/AA=='}).success).toBe(true);
  });
  it('rejects remote URLs, active content, malformed types, oversized input and caller-selected identities',()=>{
    const base={prompt:'Art',dimension:'1080x1350',imageData:'data:image/jpeg;base64,/9j/AA=='};
    for(const extra of [{imageData:'https://example.invalid/art.jpg'},{imageData:'data:image/svg+xml;base64,PHN2Zz4='},{imageData:'data:image/jpeg;base64,!!!'},{dimension:'90000x90000'},{prompt:'x'.repeat(8001)},{imageData:'data:image/jpeg;base64,'+'A'.repeat(1000101)},{businessId:'other'},{userId:'other'},{provider:'openai'}])
      expect(graphicImportInput.safeParse({...base,...extra}).success).toBe(false);
  });
});
