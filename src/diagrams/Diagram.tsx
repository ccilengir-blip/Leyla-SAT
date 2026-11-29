import { useEffect, useState } from 'react';
import type { DiagramSpec } from '../engine/schema';
import { MathText } from '../components/MathText';

/** Step reveal timing: 4 s a step, never over 20 s in total (the clock keeps running). */
export const STEP_MS = 4000;
export function revealMsFor(spec: DiagramSpec | null): number {
  if (!spec) return 0;
  if (spec.kind === 'steps') return Math.min(spec.steps.length * STEP_MS, 20000);
  return 0; // static diagrams appear at once
}

export function Diagram({ spec }: { spec: DiagramSpec }) {
  switch (spec.kind) {
    case 'graph': return <Graph spec={spec} />;
    case 'number-line': return <NumberLine spec={spec} />;
    case 'passage-highlight': return <PassageHighlight spec={spec} />;
    case 'steps': return <Steps spec={spec} />;
  }
}

function Graph({ spec }: { spec: Extract<DiagramSpec, { kind: 'graph' }> }) {
  const W = 320, H = 240, [x0, x1] = spec.xRange, [y0, y1] = spec.yRange;
  const X = (x: number) => ((x - x0) / (x1 - x0)) * W;
  const Y = (y: number) => H - ((y - y0) / (y1 - y0)) * H;
  const colors = ['var(--accent)', 'var(--accent-2)', 'var(--accent-3)'];
  const path = (f: (x: number) => number) => {
    const pts: string[] = [];
    for (let i = 0; i <= 120; i++) {
      const x = x0 + ((x1 - x0) * i) / 120;
      pts.push(`${i === 0 ? 'M' : 'L'}${X(x).toFixed(1)},${Y(f(x)).toFixed(1)}`);
    }
    return pts.join('');
  };
  return (
    <svg viewBox={`-8 -8 ${W + 16} ${H + 16}`} className="diagram" role="img" aria-label="Graph">
      <defs><clipPath id="plot"><rect x="0" y="0" width={W} height={H} /></clipPath></defs>
      <rect x="0" y="0" width={W} height={H} fill="none" stroke="var(--line)" />
      {x0 < 0 && x1 > 0 && <line x1={X(0)} x2={X(0)} y1="0" y2={H} stroke="var(--muted)" />}
      {y0 < 0 && y1 > 0 && <line y1={Y(0)} y2={Y(0)} x1="0" x2={W} stroke="var(--muted)" />}
      <g clipPath="url(#plot)" fill="none" strokeWidth="2.5">
        {spec.curves.map((c, i) => (
          <path key={i} stroke={colors[i]} d={c.type === 'line' ? path((x) => c.m * x + c.b) : path((x) => c.a * (x - c.h) ** 2 + c.k)} />
        ))}
      </g>
      {spec.points.map((p, i) => (
        <g key={i}>
          <circle cx={X(p.x)} cy={Y(p.y)} r="5" fill="var(--ink)" />
          <text x={X(p.x) + 8} y={Y(p.y) - 8} fontSize="13" fill="var(--ink)">{p.label ?? `(${p.x}, ${p.y})`}</text>
        </g>
      ))}
      {spec.curves.map((c, i) => c.label && (
        <text key={`l${i}`} x="6" y={18 + i * 18} fontSize="13" fill={colors[i]}>{c.label}</text>
      ))}
    </svg>
  );
}

function NumberLine({ spec }: { spec: Extract<DiagramSpec, { kind: 'number-line' }> }) {
  const W = 320, y = 40, X = (v: number) => 16 + ((v - spec.min) / (spec.max - spec.min)) * (W - 32);
  const a = spec.from ?? spec.min, b = spec.to ?? spec.max;
  const ticks = [];
  const step = Math.max(1, Math.round((spec.max - spec.min) / 10));
  for (let v = spec.min; v <= spec.max; v += step) ticks.push(v);
  return (
    <svg viewBox={`0 0 ${W} 80`} className="diagram" role="img" aria-label="Number line">
      <line x1="8" x2={W - 8} y1={y} y2={y} stroke="var(--muted)" strokeWidth="1.5" />
      {ticks.map((v) => (
        <g key={v}><line x1={X(v)} x2={X(v)} y1={y - 5} y2={y + 5} stroke="var(--muted)" />
          <text x={X(v)} y={y + 22} fontSize="12" textAnchor="middle" fill="var(--ink)">{v}</text></g>
      ))}
      <line x1={X(a)} x2={X(b)} y1={y} y2={y} stroke="var(--accent)" strokeWidth="5" />
      {spec.from !== null && <circle cx={X(spec.from)} cy={y} r="6" fill={spec.fromClosed ? 'var(--accent)' : 'var(--bg)'} stroke="var(--accent)" strokeWidth="2.5" />}
      {spec.to !== null && <circle cx={X(spec.to)} cy={y} r="6" fill={spec.toClosed ? 'var(--accent)' : 'var(--bg)'} stroke="var(--accent)" strokeWidth="2.5" />}
      {spec.label && <text x={W / 2} y="16" fontSize="13" textAnchor="middle" fill="var(--ink)">{spec.label}</text>}
    </svg>
  );
}

function PassageHighlight({ spec }: { spec: Extract<DiagramSpec, { kind: 'passage-highlight' }> }) {
  return (
    <div className="passage-hl">
      <p>{spec.sentences.map((s, i) => (
        <span key={i} className={spec.highlight.includes(i) ? 'hl' : undefined}>{s} </span>
      ))}</p>
      <p className="callout">{spec.callout}</p>
    </div>
  );
}

function Steps({ spec }: { spec: Extract<DiagramSpec, { kind: 'steps' }> }) {
  const [shown, setShown] = useState(1);
  useEffect(() => {
    if (shown >= spec.steps.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [shown, spec.steps.length]);
  return (
    <ol className="steps">
      {spec.steps.slice(0, shown).map((s, i) => <li key={i} className="step-in"><MathText text={s} /></li>)}
    </ol>
  );
}
