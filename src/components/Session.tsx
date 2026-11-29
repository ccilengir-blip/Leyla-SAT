import { useCallback, useEffect, useRef, useState } from 'react';
import type { Question } from '../engine/schema';
import { isCorrect } from '../engine/schema';
import { DomainId, Tier, domainById, sectionLabel } from '../engine/taxonomy';
import { likelyUpcoming, nextTier, pickFollowUp, pickQuestion, startingTier } from '../engine/rules';
import {
  ClockState, SESSION_MS, canStartQuestion, deadlineOf, dismissExplanation, formatRemaining, remainingMs, startExplanation, tick, withAudio,
} from '../engine/clock';
import { audioUrlFor } from '../engine/voice';
import { Attempt, SessionSummary, fallbackNote, summarize } from '../engine/scoring';
import * as api from '../data/api';
import { Diagram, STEP_MS, revealMsFor } from '../diagrams/Diagram';
import { MathText } from './MathText';
import type { Plan } from './Home';
import { setInSession } from '../pwa';
import { CalcButton, CheckIcon, ClockIcon, ColA, ColB, DesmosPanel, LockIcon, SectionTag, TopBar } from './ui';

type Step =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'question'; q: Question; isFollowUp: boolean; followUpOf: Question | null; shownAt: number; number: number }
  | { kind: 'correct'; q: Question; response: string; number: number }
  | { kind: 'explanation'; q: Question; response: string; isFollowUp: boolean; number: number; shownAt: number }
  | { kind: 'nearly-up' }
  | { kind: 'frozen'; summary: SessionSummary; note: string | null };

export function Session({ plan, onDone }: { plan: Plan; onDone: () => void }) {
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [clock, setClock] = useState<ClockState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [calcOpen, setCalcOpen] = useState(false);
  const ctx = useRef({
    sessionId: '', domain: plan.domain as DomainId, pool: [] as Question[], tier: 'Easy' as Tier,
    results: [] as boolean[], attempts: [] as Attempt[], used: new Set<string>(),
    seen: [] as { questionId: string; at: number }[], offset: 0, finishing: false, number: 0,
  });
  const serverNow = useCallback(() => Date.now() + ctx.current.offset, []);
  const domain = domainById(plan.domain);
  const section = sectionLabel(domain.section);

  // Start: open the session on the server and serve the first question (Home already chose the domain).
  useEffect(() => {
    (async () => {
      try {
        const { hist } = plan;
        const pool = await api.loadPool(plan.domain);
        const easy = hist.easyByDomain[plan.domain] ?? { attempts: 0, correct: 0 };
        const c = ctx.current;
        Object.assign(c, { pool, tier: startingTier(easy.attempts, easy.correct), seen: hist.seen });
        const first = pickQuestion(pool, { domain: plan.domain, tier: c.tier, excludeIds: c.used, seen: c.seen, now: Date.now(), rand: Math.random() });
        if (!first) throw new Error('No questions ready yet for ' + domain.name);
        const s = await api.startSession(domain.section, plan.domain); // clock starts as the first question appears
        c.sessionId = s.id;
        c.offset = s.offset;
        c.used.add(first.id);
        c.number = 1;
        setClock({ startedAt: s.startedAt, phase: { kind: 'question', questionId: first.id } });
        setStep({ kind: 'question', q: first, isFollowUp: false, followUpOf: null, shownAt: serverNow(), number: 1 });
      } catch (e) {
        setStep({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
  }, [plan, domain.name, domain.section, serverNow]);

  // Hold app updates until the session is over.
  useEffect(() => { setInSession(true); return () => setInSession(false); }, []);

  // Tick 4 times a second; freeze when the clock says so.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const freeze = useCallback(async () => {
    const c = ctx.current;
    if (c.finishing) return;
    c.finishing = true;
    setCalcOpen(false);
    const summary = summarize(c.attempts);
    setStep({ kind: 'frozen', summary, note: null });
    const note = (await api.coachNote(summary, domain.name)) ?? fallbackNote(summary, domain.name);
    setStep({ kind: 'frozen', summary, note });
    await api.finishSession(c.sessionId, summary, note);
  }, [domain.name]);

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
    setCalcOpen(false);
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
      setClock({ ...clock, phase: { kind: 'waiting' } });
      setStep({ kind: 'nearly-up' });
      return;
    }
    c.used.add(q.id);
    if (!isFollowUp) c.number += 1;
    setClock({ ...clock, phase: { kind: 'question', questionId: q.id } });
    setStep({ kind: 'question', q, isFollowUp, followUpOf: isFollowUp ? afterFollowUpOf : null, shownAt: t, number: c.number });
  }, [clock, serverNow]);

  const answer = useCallback((response: string) => {
    if (step.kind !== 'question' || !clock || clock.phase.kind === 'frozen') return;
    const c = ctx.current;
    const { q, isFollowUp, followUpOf, shownAt, number } = step;
    const correct = isCorrect(q, response);
    const seconds = Math.round((serverNow() - shownAt) / 1000);
    c.attempts.push({ questionId: q.id, skill: q.skill, tier: q.difficulty as Tier, correct, seconds, isFollowUp });
    void api.recordAttempt({ sessionId: c.sessionId, questionId: q.id, response, correct, tier: q.difficulty as Tier, seconds, isFollowUp, followUpOf: followUpOf?.id ?? null });
    if (!isFollowUp) {
      c.results.push(correct);
      c.tier = nextTier(c.tier, c.results);
    }
    setCalcOpen(false);
    if (correct) {
      // Confirm at once; the next question (one tier harder, hidden from her) comes on "Next question".
      setClock({ ...clock, phase: { kind: 'waiting' } });
      setStep({ kind: 'correct', q, response, number });
    } else {
      setClock(startExplanation(clock, q.id, serverNow(), revealMsFor(q.diagram)));
      setStep({ kind: 'explanation', q, response, isFollowUp, number, shownAt: Date.now() });
    }
  }, [step, clock, serverNow]);

  // Julian's voice-over started or stopped. At 0:00 the clock waits for it to stop (60 s cap);
  // the regular tick does the freezing, so it also writes the summary.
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
  if (step.kind === 'error') return <div className="center"><p>{step.message}</p><button className="btn" onClick={onDone}>Back</button></div>;
  if (step.kind === 'frozen') {
    const next = likelyUpcoming({ ...plan.hist, available: plan.available }, plan.domain, 1)[0];
    return <EndScreen summary={step.summary} note={step.note} domain={domain.name} next={next ? domainById(next) : null} onDone={onDone} />;
  }

  const t = serverNow();
  const left = clock ? remainingMs(clock, t) : SESSION_MS;
  const pastZero = clock !== null && t >= deadlineOf(clock);
  const late = left <= 60000;
  const pct = clock ? (100 * (t - clock.startedAt)) / SESSION_MS : 0;
  const isMath = domain.section === 'MATH';
  const showCalc = isMath && step.kind === 'question';
  const detail = pastZero ? "Time's up"
    : step.kind === 'question' && step.isFollowUp ? 'Follow-up · same skill'
    : step.kind === 'question' || step.kind === 'correct' || step.kind === 'explanation' ? `${section} · Question ${step.number}`
    : section;
  const streak = (() => {
    let n = 0;
    for (const a of [...ctx.current.attempts].reverse()) { if (!a.correct) break; n++; }
    return n;
  })();

  return (
    <div className={`screen ${showCalc && calcOpen ? 'calcon' : ''}`}>
      <TopBar domain={domain.name} detail={detail} time={pastZero ? 'Finishing up' : formatRemaining(left)} pct={pastZero ? 100 : pct} late={late} />
      {step.kind === 'question' && (
        <QuestionView key={step.q.id} q={step.q} isFollowUp={step.isFollowUp} lastMinute={late}
          calc={isMath ? { open: calcOpen, toggle: () => setCalcOpen((o) => !o) } : null} onAnswer={answer} />
      )}
      {step.kind === 'correct' && <CorrectView q={step.q} response={step.response} streak={streak} onNext={() => serveNext(null)} />}
      {step.kind === 'explanation' && clock && (
        <ExplanationView key={step.q.id} q={step.q} response={step.response} onGotIt={gotIt}
          pastZero={pastZero} finishPct={clock.phase.kind === 'explanation' && pastZero
            ? (100 * (t - deadlineOf(clock))) / Math.max(1, (clock.phase.audioPlaying ? deadlineOf(clock) + 60000 : Math.min(clock.phase.revealEndsAt, deadlineOf(clock) + 60000)) - deadlineOf(clock)) : 0}
          shownAt={step.shownAt} now={now} onAudio={onAudio} />
      )}
      {step.kind === 'nearly-up' && (
        <main className="body">
          <ColA>
            <div className="ban am"><div className="ic"><ClockIcon /></div><div><strong>Almost time</strong><p>Not enough time for another question. Your summary appears at 0:00.</p></div></div>
          </ColA>
        </main>
      )}
      {showCalc && calcOpen && <DesmosPanel onClose={() => setCalcOpen(false)} />}
    </div>
  );
}

function Choices({ q, picked, onPick, state }: { q: Question; picked: string; onPick?: (id: string) => void; state: 'pk' | 'ok' }) {
  return (
    <div className="chs" role="radiogroup" aria-label="Answer choices">
      {q.choices.map((c) => (
        <button key={c.id} role="radio" aria-checked={picked === c.id} className={`ch ${picked === c.id ? state : ''}`}
          disabled={!onPick} onClick={() => onPick?.(c.id)}>
          <span>{c.id}</span><span><MathText text={c.text} /></span>
        </button>
      ))}
    </div>
  );
}

const Attribution = ({ q }: { q: Question }) => <div className="sm">Question © College Board, SAT Suite Question Bank ({q.sourceId})</div>;

function QuestionView({ q, isFollowUp, lastMinute, calc, onAnswer }: {
  q: Question; isFollowUp: boolean; lastMinute: boolean; calc: { open: boolean; toggle: () => void } | null; onAnswer: (r: string) => void;
}) {
  const [picked, setPicked] = useState<string>('');
  const calcBtn = calc && <CalcButton open={calc.open} onToggle={calc.toggle} />;
  return (
    <>
      <main className="body">
        <ColA>
          {isFollowUp ? <div className="row"><span className="tag">Try one more on this skill</span>{calcBtn}</div> : calcBtn}
          {lastMinute && (
            <div className="ban am"><div className="ic"><ClockIcon /></div><div><strong>Under a minute left</strong><p>Finish this one if you can. Anything still open at 0:00 won't count against you.</p></div></div>
          )}
          <div className="sm" style={{ fontSize: 13 }}>{q.skill}</div>
          <div className="q">
            {q.passage && <p className="passage"><MathText text={q.passage} /></p>}
            {q.figureUrl && <img className="figure" src={q.figureUrl} alt="Figure for this question" />}
            <p className="stem"><MathText text={q.stem} /></p>
          </div>
          <Attribution q={q} />
        </ColA>
        <ColB>
          {q.choices.length > 0
            ? <Choices q={q} picked={picked} onPick={setPicked} state="pk" />
            : <input className="gridin" inputMode="decimal" placeholder="Your answer" aria-label="Your answer" value={picked} onChange={(e) => setPicked(e.target.value)} />}
        </ColB>
      </main>
      <footer className="foot"><button className="btn" disabled={!picked} onClick={() => onAnswer(picked)}>Check</button></footer>
    </>
  );
}

function CorrectView({ q, response, streak, onNext }: { q: Question; response: string; streak: number; onNext: () => void }) {
  return (
    <>
      <main className="body">
        <ColA>
          <div className="ban good"><div className="ic"><CheckIcon /></div><div><strong>Correct!</strong><p>Nice work. Keep it going.</p></div></div>
          {streak >= 2 && <div className="card row" style={{ justifyContent: 'flex-start' }}><span className="sm" style={{ fontSize: 13 }}>Streak</span><b>{streak} in a row</b></div>}
        </ColA>
        <ColB>
          {q.choices.length > 0
            ? <Choices q={q} picked={response} state="ok" />
            : <div className="ch ok"><span>✓</span>{response}</div>}
        </ColB>
      </main>
      <footer className="foot"><button className="btn" autoFocus onClick={onNext}>Next question</button></footer>
    </>
  );
}

function ExplanationView({ q, response, onGotIt, pastZero, finishPct, shownAt, now, onAudio }: {
  q: Question; response: string; onGotIt: () => void; pastZero: boolean; finishPct: number; shownAt: number; now: number;
  onAudio: (playing: boolean) => void;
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
  const spec = q.diagram;
  const totalSteps = spec?.kind === 'steps' ? spec.steps.length : 0;
  const shownSteps = Math.min(totalSteps, 1 + Math.floor((now - shownAt) / STEP_MS));
  return (
    <>
      <main className="body">
        <ColA>
          {pastZero ? (
            <div className="ban am"><div className="ic"><ClockIcon /></div><div><strong>Time's up</strong><p>This explanation finishes, then your summary appears.</p></div></div>
          ) : (
            <div><span className="tag bad">Not quite. Here's the idea.</span></div>
          )}
          <div className="facts" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div style={{ background: 'var(--bad-soft)' }}>You chose <b style={{ display: 'inline', color: 'var(--bad)' }}>{response}</b></div>
            <div style={{ background: 'var(--good-soft)' }}>Correct answer <b style={{ display: 'inline', color: 'var(--good)' }}><MathText text={right} /></b></div>
          </div>
          {audioUrl && blocked && <button className="btn ghost listen" onClick={listen}>▶ Listen</button>}
          <p className="note"><MathText text={note ?? q.rationale} /></p>
          {pastZero && (
            <div>
              <div className="track late" style={{ height: 6, margin: 0 }}><i style={{ width: `${Math.min(100, finishPct)}%`, transition: 'width .25s linear' }} /></div>
              <div className="sm" style={{ marginTop: 6 }}>Summary in a few seconds</div>
            </div>
          )}
        </ColA>
        <ColB>
          {spec ? (
            <div className="dg">
              <div className="row">
                <span className="lbl">Instant diagram</span>
                {totalSteps > 1 && <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}>Step {shownSteps} of {totalSteps}</span>}
              </div>
              <Diagram spec={spec} />
            </div>
          ) : (
            <div className="card"><span className="lbl">From the official rationale</span><p><MathText text={q.rationale} /></p></div>
          )}
        </ColB>
      </main>
      <footer className="foot"><button className="btn" onClick={() => { audio.current?.pause(); onGotIt(); }}>{pastZero ? 'Show my summary' : 'Got it'}</button></footer>
    </>
  );
}

function EndScreen({ summary, note, domain, next, onDone }: {
  summary: SessionSummary; note: string | null; domain: string; next: ReturnType<typeof domainById> | null; onDone: () => void;
}) {
  const [shown, setShown] = useState(0);
  useEffect(() => { const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(summary.percent))); return () => cancelAnimationFrame(r); }, [summary.percent]);
  const C = 477.5;
  const wins: string[] = [];
  const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
  if (summary.hardCorrect > 0) wins.push(`Got a Hard question right ${times(summary.hardCorrect)}`);
  else if (summary.mediumHardCorrect > 0) wins.push(`${summary.mediumHardCorrect} right at Medium or Hard`);
  if (summary.followUpsCorrect > 0) wins.push(`Fixed ${summary.followUpsCorrect === 1 ? 'a miss' : `${summary.followUpsCorrect} misses`} with the follow-up question`);
  if (summary.answered > 0) wins.push(`Worked through ${summary.answered} question${summary.answered === 1 ? '' : 's'} in 15 minutes`);
  return (
    <div className="screen">
      <main className="body" style={{ gap: 16 }}>
        <ColA>
          <span className="lock"><LockIcon />Session closed at 15:00</span>
          <div className="ring">
            <svg viewBox="0 0 176 176" aria-hidden="true">
              <circle cx="88" cy="88" r="76" fill="none" stroke="var(--accent-soft)" strokeWidth="16" />
              <circle className="v" cx="88" cy="88" r="76" fill="none" stroke="var(--accent)" strokeWidth="16" strokeLinecap="round"
                strokeDasharray={C} strokeDashoffset={C * (1 - shown / 100)} />
            </svg>
            <div><strong>{summary.percent}%</strong><span className="sm" style={{ fontSize: 13 }}>{summary.correct} of {summary.answered} correct</span></div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-.02em' }}>Great work, Lays!</div>
            <div className="sm" style={{ fontSize: 14 }}>{domain} · 15 focused minutes</div>
          </div>
        </ColA>
        <ColB>
          {wins.length > 0 && <ul className="wins">{wins.map((w) => <li key={w}>{w}</li>)}</ul>}
          <div className="card"><span className="lbl">From your coach</span><p>{note ?? '…'}</p></div>
          {next && (
            <div className="box row">
              <div><span className="lbl">Next session</span><div style={{ fontWeight: 700 }}>{next.name}</div></div>
              <SectionTag section={next.section} />
            </div>
          )}
        </ColB>
      </main>
      <footer className="foot"><button className="btn" onClick={onDone}>Done</button></footer>
    </div>
  );
}
