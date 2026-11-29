import { useEffect, useState } from 'react';
import { supabase } from '../data/api';
import { DOMAINS } from '../engine/taxonomy';

interface SessionRow { started_at: string; domain: string; answered: number | null; correct: number | null; percent: number | null; medium_hard_correct: number | null }
interface MasteryRow { domain: string; skill: string; tier: string; attempts: number; accuracy: number; last_seen: string }
interface ReviewRow { id: string; source_id: string; domain: string; skill: string; stem: string; review_note: string | null }

const weekStart = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // Monday
  return x.toISOString().slice(0, 10);
};

/** Cengiz's view: domain heat map by week, skill table, recent sessions, review queue, weekly note. */
export function Progress({ onBack }: { onBack: () => void }) {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [mastery, setMastery] = useState<MasteryRow[]>([]);
  const [review, setReview] = useState<ReviewRow[]>([]);
  const [note, setNote] = useState<string | null>(null);

  const load = async () => {
    const [s, m, r, n] = await Promise.all([
      supabase.from('sessions').select('started_at, domain, answered, correct, percent, medium_hard_correct').order('started_at', { ascending: false }).limit(200),
      supabase.from('skill_mastery').select('*'),
      supabase.from('questions').select('id, source_id, domain, skill, stem, review_note').eq('status', 'review').limit(50),
      supabase.from('weekly_notes').select('note').order('week_start', { ascending: false }).limit(1),
    ]);
    setSessions((s.data ?? []) as SessionRow[]);
    setMastery((m.data ?? []) as MasteryRow[]);
    setReview((r.data ?? []) as ReviewRow[]);
    setNote(n.data?.[0]?.note ?? null);
  };
  useEffect(() => { void load(); }, []);

  const weeks = [...new Set(sessions.map((s) => weekStart(new Date(s.started_at))))].slice(0, 6).reverse();
  const cell = (domain: string, week: string) => {
    const rows = sessions.filter((s) => s.domain === domain && weekStart(new Date(s.started_at)) === week && s.answered);
    const answered = rows.reduce((a, r) => a + (r.answered ?? 0), 0);
    const correct = rows.reduce((a, r) => a + (r.correct ?? 0), 0);
    return answered ? Math.round((100 * correct) / answered) : null;
  };
  const streak = (() => {
    const days = new Set(sessions.map((s) => s.started_at.slice(0, 10)));
    let n = 0;
    const d = new Date();
    while (days.has(d.toISOString().slice(0, 10))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  })();

  const decide = async (id: string, keep: boolean) => {
    await supabase.from('questions').update({ status: keep ? 'live' : 'retired' }).eq('id', id);
    void load();
  };

  return (
    <div className="progress">
      <button className="link" onClick={onBack}>← Back</button>
      <h1>Leyla's progress</h1>
      <p className="muted">{sessions.length} sessions · current streak {streak} day{streak === 1 ? '' : 's'}</p>
      {note && <section className="card"><h2>This week</h2><p>{note}</p></section>}

      <section className="card">
        <h2>Accuracy by area and week</h2>
        <table className="heat">
          <thead><tr><th>Area</th>{weeks.map((w) => <th key={w}>{w.slice(5)}</th>)}</tr></thead>
          <tbody>
            {DOMAINS.map((d) => (
              <tr key={d.id}><td>{d.name}</td>{weeks.map((w) => {
                const v = cell(d.id, w);
                return <td key={w} style={{ background: v === null ? 'transparent' : `color-mix(in srgb, var(--good) ${v}%, var(--bad))`, color: v === null ? 'var(--muted)' : '#fff' }}>{v === null ? '·' : `${v}%`}</td>;
              })}</tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Skills</h2>
        <table>
          <thead><tr><th>Skill</th><th>Tier</th><th>Tries</th><th>Accuracy</th></tr></thead>
          <tbody>
            {[...mastery].sort((a, b) => a.accuracy - b.accuracy).map((m) => (
              <tr key={`${m.skill}-${m.tier}`}><td>{m.skill}</td><td>{m.tier}</td><td>{m.attempts}</td><td>{Math.round(m.accuracy * 100)}%</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Review queue ({review.length})</h2>
        <p className="muted">These questions failed a check. Keep means the official College Board answer stands.</p>
        {review.map((q) => (
          <div key={q.id} className="review">
            <p className="meta">{q.source_id} · {q.skill}</p>
            <p>{q.stem.slice(0, 220)}</p>
            {q.review_note && <p className="muted">{q.review_note}</p>}
            <button onClick={() => decide(q.id, true)}>Keep</button> <button onClick={() => decide(q.id, false)}>Drop</button>
          </div>
        ))}
      </section>
    </div>
  );
}
