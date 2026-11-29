import { useEffect, useState } from 'react';
import * as api from '../data/api';
import type { History } from '../data/api';
import { DomainId, domainById } from '../engine/taxonomy';
import { isFocusArea, likelyUpcoming, pickNextDomain } from '../engine/rules';
import { ColA, ColB, SectionTag } from './ui';
import { InstallButton } from './InstallButton';

export interface Plan { domain: DomainId; hist: History; available: DomainId[] }

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const monday = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};

/** Leyla's home: greeting, this week's streak dots, up next, and today's subcategory. */
export function Home({ onStart, onParent }: { onStart: (p: Plan) => void; onParent: () => void }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [days, setDays] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [hist, available, done] = await Promise.all([api.loadHistory(), api.availableDomains(), api.sessionDaysSince(monday(new Date()))]);
        setDays(done);
        if (available.length === 0) throw new Error('No questions are ready yet. Check back after the next import.');
        // Today's subcategory comes from the rotation: the other section from last time, never the same domain.
        const domain = pickNextDomain({ ...hist, available, rand: Math.random() });
        setPlan({ domain, hist, available });
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  const now = new Date();
  const mon = monday(now);
  const todayIdx = (now.getDay() + 6) % 7;
  const today = plan ? domainById(plan.domain) : null;
  const upNext = plan ? likelyUpcoming({ ...plan.hist, available: plan.available }, plan.domain, 2).map(domainById) : [];

  return (
    <div className="screen">
      <main className="body" style={{ gap: 18 }}>
        <ColA>
          <div>
            <div className="sm" style={{ fontSize: 13 }}>{`${now.toLocaleDateString('en-GB', { weekday: 'long' })}, ${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`}</div>
            <h1 className="hi" style={{ margin: 0 }}>Hi Lays</h1>
            <div className="muted">Ready for today's 15 minutes?</div>
          </div>
          <div className="week" aria-label="Sessions this week">
            {DAYS.map((d, i) => {
              const day = new Date(mon);
              day.setDate(mon.getDate() + i);
              const done = days.has(api.localDay(day));
              const cls = done ? 'd' : i === todayIdx ? 't' : '';
              return <div key={i}>{d}<i className={cls} aria-label={done ? 'done' : undefined}>{done ? '✓' : ''}</i></div>;
            })}
          </div>
          {upNext.length > 0 && (
            <div style={{ display: 'grid', gap: 10 }}>
              <span className="lbl">Up next</span>
              {upNext.map((d) => (
                <div key={d.id} className="box row"><b style={{ fontSize: 15 }}>{d.name}</b><SectionTag section={d.section} /></div>
              ))}
            </div>
          )}
        </ColA>
        <ColB>
          {today && plan ? (
            <div className="today">
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                <SectionTag section={today.section} />
                {isFocusArea(today.id, plan.hist.stats) && <span className="tag am">Focus area</span>}
              </div>
              <div>
                <span className="lbl" style={{ color: 'var(--accent)' }}>Today</span>
                <div className="big">{today.name}</div>
                <div className="muted" style={{ fontSize: 14 }}>{today.blurb}</div>
              </div>
              <div className="facts">
                <div><b>15 min</b>hard stop</div>
                <div><b>Adaptive</b>difficulty</div>
                <div><b>Real</b>bank questions</div>
              </div>
            </div>
          ) : (
            <div className="today"><span className="muted">{error ?? 'Getting today ready…'}</span></div>
          )}
        </ColB>
      </main>
      <footer className="foot">
        <button className="btn" disabled={!plan} onClick={() => plan && onStart(plan)}>Start session</button>
        <button className="btn ghost" onClick={onParent}>Parent view</button>
      </footer>
      <div className="install-row"><InstallButton /></div>
    </div>
  );
}
