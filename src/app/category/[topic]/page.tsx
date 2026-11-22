'use client';

import { use, useEffect, useMemo, useState, type MouseEvent } from 'react';
import Link from 'next/link';
import { DesignPreview, type PreviewItem } from '@/components/DesignPreview';
import { SiteFooter } from '@/components/SiteFooter';
import { setMood } from '@/components/SiteBackdrop';
import s from '@/components/festive.module.css';
import { categoryHref, decodeTopic, GENERAL_TOPIC, groupHref, groupOf } from '@/lib/categories';
import { formatLine, shownName, UNFINISHED } from '@/lib/designNames';
import { moodOf } from '@/lib/mood';

type Published = { id: string; name: string; topic: string | null; width_mm: number; height_mm: number; thumbnail: string | null };

const topicOf = (t: Published) => t.topic || GENERAL_TOPIC;

/**
 * One kind's cards (שלום זכר, חתונה…) in the private door's look: the site's backdrop in the kind's own light, its
 * name under its group's gold eyebrow, the group's other kinds a click away, and every design as a printed card with
 * a gilded edge and what it's good for. A click shows the design large over the list (DesignPreview), where the way
 * into it is; a click with a modifier still opens its page. Unfinished templates stay out, and the paper size an
 * admin adds to a name doesn't show.
 */
export default function CategoryPage({ params }: { params: Promise<{ topic: string }> }) {
  const name = decodeTopic(use(params).topic);
  const group = groupOf(name);
  const [all, setAll] = useState<Published[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    fetch('/api/templates')
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'טעינת הכרטיסים נכשלה');
        setAll((d as Published[]).filter((t) => !UNFINISHED.test(t.name)));
      })
      .catch((e) => setError(e.message));
  }, []);

  // the site takes on this simcha's light while its page is open
  useEffect(() => {
    setMood(moodOf(name));
    return () => setMood(null);
  }, [name]);

  const items = useMemo(() => all?.filter((t) => topicOf(t) === name) ?? null, [all, name]);
  // the group's kinds that have designs, in the group's order, this one among them
  const kinds = useMemo(
    () => (all ? group.topics.filter((k) => k === name || all.some((t) => topicOf(t) === k)) : []),
    [all, group, name],
  );
  const previews = useMemo<PreviewItem[]>(
    () =>
      (items ?? []).map((t) => ({
        id: t.id,
        name: shownName(t.name),
        info: formatLine(t.width_mm, t.height_mm),
        image: t.thumbnail,
        width_mm: t.width_mm,
        height_mm: t.height_mm,
      })),
    [items],
  );

  function show(i: number, e: MouseEvent<HTMLAnchorElement>) {
    // a new tab or window still gets the design's page
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setOpen(i);
  }

  return (
    <div className={s.root}>
      <section className={`${s.wrap} ${s.catPage}`}>
        <Link className={s.back} href={groupHref(group.id)}>
          → {group.name}
        </Link>

        <div className={`${s.head} ${s.rise}`}>
          <span className={s.eyebrow}>{group.name}</span>
          <h1 className={s.h2}>{name}</h1>
          {items && items.length > 0 && <p>{items.length === 1 ? 'עיצוב אחד' : `${items.length} עיצובים`}. בוחרים אחד, ממלאים את הפרטים ומורידים.</p>}
          {kinds.length > 1 && (
            <nav className={s.kinds} aria-label={`עוד ב${group.name}`}>
              {kinds.map((k) => (
                <Link key={k} href={categoryHref(k)} className={s.kind} aria-current={k === name ? 'page' : undefined}>
                  {k}
                </Link>
              ))}
            </nav>
          )}
        </div>

        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}

        {items === null && !error ? (
          <div className={`${s.designs} ${s.designsDense}`} aria-busy="true" aria-label="טוען כרטיסים">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={s.design}>
                <span className={s.designFace} data-loading="true" style={{ aspectRatio: '5 / 7' }} />
              </div>
            ))}
          </div>
        ) : items && items.length === 0 ? (
          <div className={s.emptyState}>
            <strong>עוד אין כאן עיצובים</strong>
            <span>אנחנו מכינים עיצובים ל{name}. בינתיים אפשר להציץ בשאר ה{group.name}.</span>
            <Link className={`${s.btn} ${s.dark}`} href={groupHref(group.id)}>
              לכל ה{group.name}
            </Link>
          </div>
        ) : (
          items && (
            <div className={`${s.designs} ${s.designsDense} ${s.rise}`} style={{ animationDelay: '.15s' }}>
              {items.map((t, i) => (
                <Link key={t.id} href={`/t/${t.id}`} className={s.design} onClick={(e) => show(i, e)}>
                  <span
                    className={s.designFace}
                    style={{ aspectRatio: `${t.width_mm} / ${t.height_mm}`, ...(t.thumbnail ? { backgroundImage: `url("${t.thumbnail}")` } : {}) }}
                    aria-hidden="true"
                  />
                  <span className={s.designName}>{previews[i].name}</span>
                  <span className={s.designHint}>{previews[i].info}</span>
                </Link>
              ))}
            </div>
          )
        )}
      </section>
      {open !== null && previews[open] && (
        <DesignPreview items={previews} index={open} kind={name} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
      <SiteFooter />
    </div>
  );
}
