import {z} from 'zod';
import {GRAPHIC_STYLES,GRAPHIC_FONTS,GRAPHIC_ALIGNMENTS,GRAPHIC_POSITIONS} from './graphicFormats.js';
const hex=z.string().regex(/^#[0-9a-f]{6}$/i);
export const graphicDesignSchema=z.object({
  support:z.string().trim().max(180).default(''),
  cta:z.string().trim().max(60).default(''),
  palette:z.object({primary:hex,secondary:hex,accent:hex}).strict().optional(),
  font:z.enum(GRAPHIC_FONTS).default('Modern'),
  alignment:z.enum(GRAPHIC_ALIGNMENTS).default('left'),
  position:z.enum(GRAPHIC_POSITIONS).default('middle'),
  headlineScale:z.number().min(.8).max(1.2).default(1),
  showLogo:z.boolean().default(true),
  background:z.string().max(1000000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).optional(),
}).strict();
export type GraphicDesign=z.infer<typeof graphicDesignSchema>;
export const graphicStyleSchema=z.enum(GRAPHIC_STYLES);
