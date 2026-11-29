import { useEffect, useState } from 'react';
import * as api from '../data/api';
import { DOMAINS } from '../engine/taxonomy';
import { PSAT_TOTAL, estimateSat, weeksToGo } from '../engine/estimate';
import { ColA, ColB } from './ui';

type Data = Awaited<ReturnType<typeof api.loadParent>>;
const DAY = 24 * 3600 * 1000;
const monday = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x.getTime();
};
const pctOf = (rows: api.ParentSession[]) => {
  const answered = rows.reduce((a, r) => a + (r.answered ?? 0), 0);
  const correct = rows.reduce((a, r) => a + (r.correct ?? 0), 0);
  return answered ? Math.round((100 * correct) / answered) : null;
};

/** Cengiz's view: countdown, SAT-equivalent estimate, this week, trend, accuracy by subcategory, weekly note. */
export function Progress({ onBack }: { onBack: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const load = async () => setData(await api.loadParent());
  useEffect(() => { void load(); }, []);

  const now = Date.now();
  const sessions = data?.sessions ?? [];
  const est = estimateSat(data?.attempts ?? [], now);
  const weekStart = monday(new Date());
  const thisWeek = sessions.filter((s) => Date.parse(s.started_at) >= weekStart);
  const daysSoFar = Math.floor((now - weekStart) / DAY) + 1;
  const weekAcc = pctOf(thisWeek);
  const minutes = Math.round(thisWeek.reduce((a, s) => a + (s.ended_at ? Math.min(15, (Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60000) : 0), 0));

  // Accuracy by week, the last 6 weeks that have sessions.
  const weeks: { start: number; pct: number }[] = [];
  for (let i = 9; i >= 0; i--) {
    const start = weekStart - i * 7 * DAY;
    const p = pctOf(sessions.filter((s) => { const t = Date.parse(s.started_at); return t >= start && t < start + 7 * DAY; }));
    if (p !== null) weeks.push({ start, pct: p });
  }
  const trend = weeks.slice(-6);
  const delta = trend.length > 1 ? trend[trend.length - 1].pct - trend[0].pct : null;
  const yOf = (p: number) => 100 - p * 0.9; // 0% -> 100, 100% -> 10
  const xOf = (i: number) => (trend.length === 1 ? 312 : 12 + (300 * i) / (trend.length - 1));

  // Accuracy by subcategory over the last 4 weeks.
  const recent = sessions.filter((s) => now - Date.parse(s.started_at) <= 28 * DAY);
  const order = ['algebra', 'advanced-math', 'problem-solving-and-data-analysis', 'geometry-and-trigonometry',
    'information-and-ideas', 'craft-and-structure', 'expression-of-ideas', 'standard-english-conventions'];
  const bySub = order.map((id) => DOMAINS.find((d) => d.id === id)!).map((d) => ({ d, v: pctOf(recent.filter((s) => s.domain === d.id)) }));

  const decide = async (id: string, keep: boolean) => { await api.reviewQuestion(id, keep); void load(); };
  const sign = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

  return (
    <div className="screen">
      <main className="body" style={{ gap: 16 }}>
        <ColA>
          <div>
            <span className="lbl" style={{ color: 'var(--rw)' }}>Parent view</span>
            <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-.02em', lineHeight: 1.1, margin: 0 }}>Leyla's progress</h1>
          </div>
          <div className="row countdown">
            <div>
              <span className="lbl" style={{ color: 'inherit', opacity: 0.7 }}>SAT · March 2027</span>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{weeksToGo(now)} weeks to go</div>
            </div>
            <span style={{ fontSize: 13, fontWeight: 600, opacity: 0.8 }}>PSAT {PSAT_TOTAL}</span>
          </div>
          <div className="today" style={{ gap: 10 }}>
            <div className="row">
              <span className="lbl" style={{ color: 'var(--accent)' }}>SAT-equivalent score</span>
              <b style={{ color: est.sincePsAT >= 0 ? 'var(--good)' : 'var(--muted)', fontSize: 13 }}>{sign(est.sincePsAT)} since PSAT</b>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
              <b style={{ fontSize: 40, fontWeight: 800, letterSpacing: '-.03em', lineHeight: 1 }}>{est.total}</b>
              <span className="sm" style={{ fontSize: 14 }}>range {est.low}–{est.high}</span>
            </div>
            <div className="facts" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div><b style={{ color: 'var(--rw)', fontSize: 20 }}>{est.rw.score}</b>Reading &amp; Writing</div>
              <div><b style={{ color: 'var(--accent)', fontSize: 20 }}>{est.math.score}</b>Math</div>
            </div>
            <div className="sm" style={{ fontSize: 12 }}>
              Estimate from her accuracy at each difficulty tier over the last 4 weeks. Not an official score; Bluebook practice tests are the check.
              {est.rw.attempts + est.math.attempts === 0 && ' No answers yet, so this is her PSAT.'}
            </div>
          </div>
          <div className="stat">
            <div><b>{thisWeek.length} / {daysSoFar}</b>sessions this week</div>
            <div><b>{weekAcc === null ? '–' : `${weekAcc}%`}</b>accuracy this week</div>
            <div><b>{minutes}</b>minutes this week</div>
          </div>
        </ColA>
        <ColB>
          <div className="box">
            <div className="row"><b style={{ fontSize: 15 }}>Accuracy by week</b>{delta !== null && <b style={{ color: delta >= 0 ? 'var(--good)' : 'var(--amber)', fontSize: 13 }}>{sign(delta)} pts</b>}</div>
            <svg viewBox="0 0 318 110" style={{ width: '100%', marginTop: 8, display: 'block' }} fill="none" role="img"
              aria-label={trend.length ? `Weekly accuracy: ${trend.map((w) => `${w.pct}%`).join(', ')}` : 'No sessions yet'}>
              <path d="M0 100H318M0 66H318M0 32H318" stroke="var(--line)" />
              {trend.length > 1 && <path d={trend.map((w, i) => `${i ? 'L' : 'M'}${xOf(i)} ${yOf(w.pct)}`).join('')} stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />}
              {trend.length > 0 && <circle cx={xOf(trend.length - 1)} cy={yOf(trend[trend.length - 1].pct)} r="5" fill="var(--accent)" />}
              {trend.length === 0 && <text x="159" y="58" textAnchor="middle" fontSize="12" fill="var(--muted)">No sessions yet</text>}
            </svg>
          </div>
          <div className="box sub">
            <b style={{ fontSize: 15 }}>By subcategory</b>
            {bySub.map(({ d, v }) => {
              const weak = v !== null && v < 65;
              return (
                <div key={d.id}>
                  <div className="row"><span>{d.shortName}</span><span style={{ color: weak ? 'var(--amber)' : v === null ? 'var(--muted)' : 'inherit' }}>{v === null ? '–' : `${v}%`}</span></div>
                  <div className="bar"><i style={{ width: `${v ?? 0}%`, background: weak ? 'var(--amber)' : d.section === 'MATH' ? 'var(--accent)' : 'var(--rw)' }} /></div>
                </div>
              );
            })}
          </div>
          <div className="card" style={{ background: 'var(--rw-soft)' }}>
            <span className="lbl" style={{ color: 'var(--rw)' }}>Weekly note</span>
            <p>{data?.note ?? 'No weekly note yet.'}</p>
          </div>
          {data && data.review.length > 0 && (
            <div className="box">
              <b style={{ fontSize: 15 }}>Questions to check ({data.review.length})</b>
              <p className="sm" style={{ fontSize: 12, margin: '4px 0 0' }}>These failed a check. Keep means the official College Board answer stands.</p>
              {data.review.map((q) => (
                <div key={q.id} className="review">
                  <p className="sm">{q.source_id} · {q.skill}</p>
                  <p>{q.stem.slice(0, 220)}</p>
                  {q.review_note && <p className="muted">{q.review_note}</p>}
                  <button onClick={() => decide(q.id, true)}>Keep</button><button onClick={() => decide(q.id, false)}>Drop</button>
                </div>
              ))}
            </div>
          )}
        </ColB>
      </main>
      <footer className="foot"><button className="btn ghost" onClick={onBack}>Back to Leyla's home</button></footer>
    </div>
  );
}
