import { createHash, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

type Actor = { id: string; businessId: string };
export type GraphicDraft = { prompt: string; dimension: string; platformTarget: string; imageUrl: string };
type Pending = { actor: Actor; draft: GraphicDraft; expires: number };
const previews = new Map<string, Pending>();
const TTL = 15 * 60 * 1000;
const MAX_BYTES = 32 * 1024 * 1024;
function prune() {
  for (const [id, p] of previews) if (p.expires <= Date.now()) previews.delete(id);
}
export function rememberGraphic(actor: Actor, draft: GraphicDraft) {
  prune();
  const bytes = draft.imageUrl.length * 2;
  if (bytes > MAX_BYTES / 2) throw Error('Graphic exceeds preview capacity');
  let total = [...previews.values()].reduce((n, p) => n + p.draft.imageUrl.length * 2, 0);
  while (previews.size >= 24 || total + bytes > MAX_BYTES) {
    const id = previews.keys().next().value;
    if (!id) throw Error('Graphic capacity unavailable');
    total -= previews.get(id)!.draft.imageUrl.length * 2;
    previews.delete(id);
  }
  const token = randomUUID();
  previews.set(token, { actor: { id: actor.id, businessId: actor.businessId }, draft: { ...draft }, expires: Date.now() + TTL });
  return token;
}
export function saveRememberedGraphic(db: Database.Database, actor: Actor, token: string) {
  prune();
  const p = previews.get(token);
  if (!p || p.actor.id !== actor.id || p.actor.businessId !== actor.businessId) return null;
  const d = p.draft;
  const id = 'graphic-' + createHash('sha256').update(JSON.stringify([actor.businessId,d])).digest('hex');
  db.prepare('INSERT OR IGNORE INTO media_assets (id,business_id,prompt,dimension,platform_target,image_url,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(id,actor.businessId,d.prompt,d.dimension,d.platformTarget,d.imageUrl,new Date().toISOString());
  const row = db.prepare('SELECT created_at FROM media_assets WHERE id=? AND business_id=?').get(id,actor.businessId) as {created_at:string}|undefined;
  if (!row) throw Error('Graphic not saved');
  return { id, businessId: actor.businessId, ...d, createdAt: row.created_at };
}
