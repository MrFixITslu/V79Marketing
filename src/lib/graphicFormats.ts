export const GRAPHIC_PROMPT_LIMIT = 8000;
export const GRAPHIC_FORMATS = [
  { id: '1080x1080', label: 'Instagram / Facebook square' },
  { id: '1080x1350', label: 'Instagram portrait / carousel' },
  { id: '1080x1920', label: 'Story / Reel / TikTok' },
  { id: '1200x630', label: 'Facebook landscape post' },
  { id: '1200x627', label: 'LinkedIn landscape post' },
  { id: '851x315', label: 'Facebook cover' },
  { id: '1584x396', label: 'LinkedIn personal banner' },
] as const;
export type GraphicDimension = typeof GRAPHIC_FORMATS[number]['id'];
export function graphicSize(value: string): [number,number] {
  if (!GRAPHIC_FORMATS.some(f => f.id === value)) throw Error('Unsupported graphic dimensions');
  const [w,h] = value.split('x').map(Number);
  return [w,h];
}

export const GRAPHIC_STYLES = ['Social Graphic','Promotional Flyer','Minimalist Banner','Split Hero','Editorial','Spotlight','Geometric','Framed','Announcement','Modern Grid'] as const;
export const GRAPHIC_FONTS = ['Modern','Editorial','Classic'] as const;
export const GRAPHIC_ALIGNMENTS = ['left','center','right'] as const;
export const GRAPHIC_POSITIONS = ['top','middle','bottom'] as const;
