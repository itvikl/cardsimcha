'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ImageAsset } from '@/lib/types';
import type { TreeNode } from '@/lib/data/tree';
import { useTreeData } from './PlacePicker';

/** the chip for the images filed nowhere in the tree yet */
const UNFILED = '__unfiled__';

/**
 * Library images by topic, for the author's editor: a row of chips for the categories, and under it, once one is
 * chosen, a row for its events and then its types, as on the customer's background picker.
 * An image filed on a node shows in everything under it, so a node lists what is filed on it, under it and above it.
 * Admin only (it reads /api/tree). While that loads, or if it can't, every image is listed.
 */
export function TopicBrowse({ images, children }: { images: ImageAsset[]; children: (shown: ImageAsset[]) => ReactNode }) {
  const { data } = useTreeData();
  const [places, setPlaces] = useState<Record<string, string[]> | null>(null);
  const [spot, setSpot] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/tree/assets')
      .then((r) => (r.ok ? r.json() : null))
      .then((p: Record<string, string[]> | null) => alive && p && setPlaces(p))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const index = useMemo(() => {
    const nodes: TreeNode[] = data?.nodes ?? [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const kids = new Map<string | null, TreeNode[]>();
    for (const n of [...nodes].sort((a, b) => a.position - b.position)) kids.set(n.parentId, [...(kids.get(n.parentId) ?? []), n]);
    /** the node and everything above it */
    const above = (id: string) => {
      const out: string[] = [];
      for (let n = byId.get(id); n; n = n.parentId ? byId.get(n.parentId) : undefined) out.unshift(n.id);
      return out;
    };
    return { byId, kids, above };
  }, [data]);

  /** what a node lists: what is filed on it or below it (the image shows under it), plus what is filed on a node above it */
  const listed = (node: string) => {
    const up = new Set(index.above(node));
    const down = new Set<string>();
    const walk = (id: string) => {
      down.add(id);
      for (const k of index.kids.get(id) ?? []) walk(k.id);
    };
    walk(node);
    return images.filter((img) => (places?.[img.id] ?? []).some((p) => up.has(p) || down.has(p)));
  };
  const unfiled = useMemo(() => (places ? images.filter((img) => (places[img.id] ?? []).length === 0) : []), [places, images]);

  if (!data || !places) {
    return <>{children(images)}</>;
  }

  const path = spot && spot !== UNFILED ? index.above(spot) : [];
  // one row per level of the chosen path: the roots, then the kids of each chosen node
  const rows: { parent: string | null; nodes: TreeNode[] }[] = [{ parent: null, nodes: index.kids.get(null) ?? [] }];
  for (const id of path) {
    const next = index.kids.get(id) ?? [];
    if (next.length) rows.push({ parent: id, nodes: next });
  }
  const count = (id: string) => listed(id).length;
  const shown = spot === UNFILED ? unfiled : spot ? listed(spot) : images;

  const chip = (key: string, label: string, on: boolean, n: number, onClick: () => void) => (
    <button key={key} type="button" className="topic-chip" aria-pressed={on} disabled={n === 0 && !on} onClick={onClick}>
      {label}
      <span className="topic-chip-n">{n}</span>
    </button>
  );

  return (
    <div className="topic-browse">
      <div className="topic-rows" role="group" aria-label="נושא">
        {rows.map((row, ri) => (
          <div key={row.parent ?? 'root'} className="topic-row">
            {ri === 0 && chip('all', 'הכל', spot === null, images.length, () => setSpot(null))}
            {row.nodes.map((n) =>
              chip(n.id, n.name, path.includes(n.id), count(n.id), () => setSpot(path.includes(n.id) && path[path.length - 1] === n.id ? (n.parentId ?? null) : n.id)),
            )}
            {ri === 0 && unfiled.length > 0 && chip(UNFILED, 'לא משויכים', spot === UNFILED, unfiled.length, () => setSpot(UNFILED))}
          </div>
        ))}
      </div>
      {children(shown)}
    </div>
  );
}
