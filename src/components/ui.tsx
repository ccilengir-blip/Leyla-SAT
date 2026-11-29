import type { ReactNode } from 'react';
import type { Section } from '../engine/taxonomy';
import { sectionLabel } from '../engine/taxonomy';

/** Section tag: blue for Math, orange for Reading & Writing. */
export function SectionTag({ section }: { section: Section }) {
  return <span className={`tag ${section === 'RW' ? 'rw' : ''}`}>{sectionLabel(section)}</span>;
}

/** Top bar of a session screen: domain, detail line, timer chip and the 15-minute track. */
export function TopBar({ domain, detail, time, pct, late }: { domain: string; detail: string; time: string; pct: number; late: boolean }) {
  return (
    <header className="tb">
      <div className="tbrow">
        <div><div className="dom">{domain}</div><div className="det">{detail}</div></div>
        <div className={`chip ${late ? 'late' : ''}`} role="timer" aria-live="off">{time}</div>
      </div>
      <div className={`track ${late ? 'late' : ''}`}><i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>
    </header>
  );
}

export const ColA = ({ children }: { children: ReactNode }) => <div className="ca">{children}</div>;
export const ColB = ({ children }: { children: ReactNode }) => <div className="cb">{children}</div>;

export const ClockIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="#fff" strokeWidth="2.2" /><path d="M12 7v5l3 2" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" /></svg>
);
export const CheckIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export const LockIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" style={{ verticalAlign: -1, marginRight: 4 }} aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" /><path d="M8 11V8a4 4 0 018 0v3" stroke="currentColor" strokeWidth="2.4" fill="none" /></svg>
);
export const CalcIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="2.5" width="16" height="19" rx="3" stroke="currentColor" strokeWidth="2" /><rect x="7.5" y="6" width="9" height="4" rx="1" fill="currentColor" /><circle cx="8.5" cy="14" r="1.3" fill="currentColor" /><circle cx="12" cy="14" r="1.3" fill="currentColor" /><circle cx="15.5" cy="14" r="1.3" fill="currentColor" /><circle cx="8.5" cy="18" r="1.3" fill="currentColor" /><circle cx="12" cy="18" r="1.3" fill="currentColor" /><circle cx="15.5" cy="18" r="1.3" fill="currentColor" /></svg>
);

export function CalcButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return <button className="calc" aria-pressed={open} onClick={onToggle}><CalcIcon />Calculator</button>;
}

export const DESMOS_URL = 'https://www.desmos.com/calculator';

/** Desmos graphing calculator: side panel on desktop, bottom sheet on phone, plus a new-tab link. */
export function DesmosPanel({ onClose }: { onClose: () => void }) {
  return (
    <>
      <div className="dz" onClick={onClose} />
      <div className="dm" role="dialog" aria-label="Desmos graphing calculator">
        <div className="grab" />
        <div className="dmp">
          <div className="dmh">
            <span>Desmos graphing calculator</span>
            <span style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <a href={DESMOS_URL} target="_blank" rel="noopener noreferrer">Open in new tab ↗</a>
              <button onClick={onClose} aria-label="Close calculator">✕</button>
            </span>
          </div>
          <iframe src={DESMOS_URL} title="Desmos graphing calculator" allow="clipboard-write" />
          <div className="dmn">The clock keeps running while the calculator is open.</div>
        </div>
      </div>
    </>
  );
}
