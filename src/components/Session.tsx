import { useCallback, useEffect, useRef, useState } from 'react';
import type { Question } from '../engine/schema';
import { isCorrect } from '../engine/schema';
import { DomainId, Tier, domainById } from '../engine/taxonomy';
import { nextTier, pickFollowUp, pickNextDomain, pickQuestion, startingTier } from '../engine/rules';
import {
  ClockState, canStartQuestion, dismissExplanation, formatRemaining, remainingMs, startExplanation, tick, withAudio,
} from '../engine/clock';
import { audioUrlFor } from '../engine/voice';
import { Attempt, SessionSummary, fallbackNote, summarize } from '../engine/scoring';
import * as api from '../data/api';
import { Diagram, revealMsFor } from '../diagrams/Diagram';
import { MathText } from './MathText';

type Step =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'question'; q: Question; isFollowUp: boolean; followUpOf: Question | null; shownAt: number }
  | { kind: 'explanation'; q: Question; response: string; isFollowUp: boolean }
  | { kind: 'nearly-up' }
  | { kind: 'frozen'; summary: SessionSummary; note: string | null };

export function Session({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [clock, setClock] = useState<ClockState | null>(null);
  const [now, setNow] = useState(Date.now());
  const ctx = useRef({
    sessionId: '', domain: 'algebra' as DomainId, pool: [] as Question[], tier: 'Easy' as Tier,
    results: [] as boolean[], attempts: [] as Attempt[], used: new Set<string>(),
    seen: [] as { questionId: string; at: number }[], offset: 0, finishing: false,
  });
  const serverNow = useCallback(() => Date.now() + ctx.current.offset, []);

  // Start: pick the domain, open the session on the server, serve the first question.
  useEffect(() => {
    (async () => {
      try {
        const [hist, available] = await Promise.all([api.loadHistory(), api.availableDomains()]);
        const domain = pickNextDomain({ ...hist, available, rand: Math.random() });
        const d = domainById(domain);
        const pool = await api.loadPool(domain);
        const easy = hist.easyByDomain[domain] ?? { attempts: 0, correct: 0 };
        const c = ctx.current;
        Object.assign(c, { domain, pool, tier: startingTier(easy.attempts, easy.correct), seen: hist.seen });
        const first = pickQuestion(pool, { domain, tier: c.tier, excludeIds: c.used, seen: c.seen, now: Date.now(), rand: Math.random() });
        if (!first) throw new Error('No questions ready yet for ' + d.name);
        const s = await api.startSession(d.section, domain); // clock starts as the first question appears
        c.sessionId = s.id;
        c.offset = s.offset;
        c.used.add(first.id);
        setClock({ startedAt: s.startedAt, phase: { kind: 'question', questionId: first.id } });
        setStep({ kind: 'question', q: first, isFollowUp: false, followUpOf: null, shownAt: serverNow() });
      } catch (e) {
        setStep({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
  }, [serverNow]);

  // Tick 4 times a second; freeze when the clock says so.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const freeze = useCallback(async () => {
    const c = ctx.current;
    if (c.finishing) return;
    c.finishing = true;
    const summary = summarize(c.attempts);
    const name = domainById(c.domain).name;
    setStep({ kind: 'frozen', summary, note: null });
    const note = (await api.coachNote(summary, name)) ?? fallbackNote(summary, name);
    setStep({ kind: 'frozen', summary, note });
    await api.finishSession(c.sessionId, summary, note);
  }, []);

  useEffect(() => {
    if (!clock) return;
    const next = tick(clock, serverNow());
    if (next.phase.kind === 'frozen' && clock.phase.kind !== 'frozen') {
      setClock(next);
      void freeze();
    }
  }, [now, clock, freeze, serverNow]);

  const serveNext = useCallback((afterFollowUpOf: Question | null) => {
    const c = ctx.current;
    if (!clock) return;
    const t = serverNow();
    if (!canStartQuestion(clock, t)) {
      setClock({ ...clock, phase: { kind: 'waiting' } });
      setStep({ kind: 'nearly-up' });
      return;
    }
    let q: Question | null = null;
    let isFollowUp = false;
    if (afterFollowUpOf) {
      q = pickFollowUp(c.pool, afterFollowUpOf, { excludeIds: c.used, seen: c.seen, now: Date.now(), rand: Math.random() });
      isFollowUp = q !== null;
    }
    if (!q) q = pickQuestion(c.pool, { domain: c.domain, tier: c.tier, excludeIds: c.used, seen: c.seen, now: Date.now(), rand: Math.random() });
    if (!q) {
      // Ran out at this tier: try the others before giving up.
      for (const tier of ['Medium', 'Easy', 'Hard'] as Tier[]) {
        q = pickQuestion(c.pool, { domain: c.domain, tier, excludeIds: c.used, seen: c.seen, now: Date.now(), rand: Math.random() });
        if (q) break;
      }
    }
    if (!q) {
      setStep({ kind: 'nearly-up' });
      return;
    }
    c.used.add(q.id);
    setClock({ ...clock, phase: { kind: 'question', questionId: q.id } });
    setStep({ kind: 'question', q, isFollowUp, followUpOf: isFollowUp ? afterFollowUpOf : null, shownAt: t });
  }, [clock, serverNow]);

  const answer = useCallback((response: string) => {
    if (step.kind !== 'question' || !clock || clock.phase.kind === 'frozen') return;
    const c = ctx.current;
    const { q, isFollowUp, followUpOf, shownAt } = step;
    const correct = isCorrect(q, response);
    const seconds = Math.round((serverNow() - shownAt) / 1000);
    c.attempts.push({ questionId: q.id, skill: q.skill, tier: q.difficulty as Tier, correct, seconds, isFollowUp });
    void api.recordAttempt({ sessionId: c.sessionId, questionId: q.id, response, correct, tier: q.difficulty as Tier, seconds, isFollowUp, followUpOf: followUpOf?.id ?? null });
    if (!isFollowUp) {
      c.results.push(correct);
      c.tier = nextTier(c.tier, c.results);
    }
    if (correct) {
      serveNext(null);
    } else {
      setClock(startExplanation(clock, q.id, serverNow(), revealMsFor(q.diagram)));
      setStep({ kind: 'explanation', q, response, isFollowUp });
    }
  }, [step, clock, serverNow, serveNext]);

  // Julian's voice-over started or stopped. At 0:00 the clock waits for it to stop (60 s cap);
  // the 4-per-second tick above does the freezing, so it also writes the summary.
  const onAudio = useCallback((playing: boolean) => {
    setClock((c) => (c ? withAudio(c, playing) : c));
  }, []);

  const gotIt = useCallback(() => {
    if (step.kind !== 'explanation' || !clock) return;
    const next = dismissExplanation(clock, serverNow());
    if (next.phase.kind === 'frozen') {
      setClock(next);
      void freeze();
      return;
    }
    // A miss on a regular question earns one follow-up on the same skill; a missed follow-up moves on.
    serveNext(step.isFollowUp ? null : step.q);
  }, [step, clock, serverNow, serveNext, freeze]);

  if (step.kind === 'loading') return <div className="center muted">Getting your session ready…</div>;
  if (step.kind === 'error') return <div className="center"><p>{step.message}</p><button onClick={onDone}>Back</button></div>;
  if (step.kind === 'frozen') return <EndScreen summary={step.summary} note={step.note} domain={domainById(ctx.current.domain).name} onDone={onDone} />;

  const left = clock ? remainingMs(clock, serverNow()) : 0;
  const pastZero = clock !== null && serverNow() >= clock.startedAt + 15 * 60 * 1000;
  return (
    <div className="session">
      <header className="bar">
        <span className="domain">{domainById(ctx.current.domain).name}</span>
        <span className={`timer ${left <= 60000 ? 'last-minute' : ''}`} aria-live="off">{pastZero ? 'Finishing up' : formatRemaining(left)}</span>
      </header>
      {step.kind === 'question' && <QuestionView key={step.q.id} q={step.q} isFollowUp={step.isFollowUp} onAnswer={answer} />}
      {step.kind === 'explanation' && <ExplanationView key={step.q.id} q={step.q} response={step.response} onGotIt={gotIt} onAudio={onAudio} />}
      {step.kind === 'nearly-up' && <div className="center muted">Time's nearly up. Nice work today.</div>}
    </div>
  );
}

function QuestionView({ q, isFollowUp, onAnswer }: { q: Question; isFollowUp: boolean; onAnswer: (r: string) => void }) {
  const [picked, setPicked] = useState<string>('');
  return (
    <main className="question">
      {isFollowUp && <p className="tag">Try one more on this skill</p>}
      <p className="meta">{q.skill} · {q.difficulty}</p>
      {q.passage && <blockquote className="passage"><MathText text={q.passage} /></blockquote>}
      {q.figureUrl && <img className="figure" src={q.figureUrl} alt="Figure for this question" />}
      <p className="stem"><MathText text={q.stem} /></p>
      {q.choices.length > 0 ? (
        <div className="choices">
          {q.choices.map((c) => (
            <button key={c.id} className={`choice ${picked === c.id ? 'picked' : ''}`} onClick={() => setPicked(c.id)}>
              <span className="letter">{c.id}</span><MathText text={c.text} />
            </button>
          ))}
        </div>
      ) : (
        <input className="gridin" inputMode="decimal" placeholder="Your answer" value={picked} onChange={(e) => setPicked(e.target.value)} />
      )}
      <button className="primary" disabled={!picked} onClick={() => onAnswer(picked)}>Check</button>
      <p className="attribution">Question © College Board, SAT Suite Question Bank ({q.sourceId})</p>
    </main>
  );
}

function ExplanationView({ q, response, onGotIt, onAudio }: {
  q: Question; response: string; onGotIt: () => void; onAudio: (playing: boolean) => void;
}) {
  const note = q.explanations[response] ?? q.explanations['default'] ?? null;
  const audioUrl = audioUrlFor(q, response);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [blocked, setBlocked] = useState(false); // the browser refused autoplay: show a Listen button

  useEffect(() => {
    if (!audioUrl) return;
    const el = new Audio(audioUrl);
    audio.current = el;
    const on = () => onAudio(true);
    const off = () => onAudio(false);
    el.addEventListener('playing', on);
    el.addEventListener('ended', off);
    el.addEventListener('pause', off);
    el.addEventListener('error', off);
    el.play().catch(() => setBlocked(true));
    return () => {
      el.pause();
      el.removeEventListener('playing', on);
      el.removeEventListener('ended', off);
      el.removeEventListener('pause', off);
      el.removeEventListener('error', off);
      audio.current = null;
      onAudio(false);
    };
  }, [audioUrl, onAudio]);

  const listen = () => {
    setBlocked(false);
    void audio.current?.play().catch(() => setBlocked(true));
  };
  const right = q.choices.length > 0 ? q.answer.join(', ') : q.answer[0];
  return (
    <main className="explanation">
      <p className="tag soft">Not quite. Here's the idea.</p>
      <p className="answer-line">Correct answer: <strong>{right}</strong></p>
      {note ? <p className="note"><MathText text={note} /></p> : <p className="note"><MathText text={q.rationale} /></p>}
      {audioUrl && blocked && <button className="listen" onClick={listen}>▶ Listen</button>}
      {q.diagram && <Diagram spec={q.diagram} />}
      <button className="primary" onClick={() => { audio.current?.pause(); onGotIt(); }}>Got it</button>
    </main>
  );
}

function EndScreen({ summary, note, domain, onDone }: { summary: SessionSummary; note: string | null; domain: string; onDone: () => void }) {
  return (
    <div className="end">
      <p className="muted">Session complete · {domain}</p>
      <div className="big">{summary.percent}%</div>
      <p>{summary.correct} of {summary.answered} correct</p>
      <ul className="wins">
        {summary.mediumHardCorrect > 0 && <li>{summary.mediumHardCorrect} right at Medium or Hard</li>}
        {summary.followUpsCorrect > 0 && <li>{summary.followUpsCorrect} mistake{summary.followUpsCorrect > 1 ? 's' : ''} fixed on the follow-up</li>}
      </ul>
      <p className="coach">{note ?? '…'}</p>
      <button className="primary" onClick={onDone}>Done</button>
    </div>
  );
}
