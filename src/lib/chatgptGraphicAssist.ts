import { z } from 'zod';
import { GRAPHIC_FORMATS, GRAPHIC_PROMPT_LIMIT, graphicSize, type GraphicDimension } from './graphicFormats.js';

export function buildChatGptGraphicPrompt(brief:string, dimension:GraphicDimension, layout:string){
  const [w,h]=graphicSize(dimension);
  return [
    'Create one finished, original marketing image for the following brief.',
    'Target format: '+layout+'; '+w+' × '+h+' pixels, matching the aspect ratio as closely as possible.',
    'Keep essential text and visual elements inside safe margins. Do not invent statistics, testimonials, endorsements, contact details or offers. Return the image itself, not a written description.',
    'Creative brief:\n'+brief.trim()
  ].join('\n\n');
}

export const graphicImportInput=z.object({
  prompt:z.string().trim().max(GRAPHIC_PROMPT_LIMIT),
  dimension:z.enum(GRAPHIC_FORMATS.map(f=>f.id) as [GraphicDimension,...GraphicDimension[]]),
  imageData:z.string().max(1000100).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/),
}).strict();
