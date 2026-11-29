import { useState } from 'react';
import { Session } from './components/Session';
import { Progress } from './components/Progress';
import { Home, Plan } from './components/Home';

// No sign-in: anyone who opens the app (link or installed) is Leyla's single profile.
export function App() {
  const [view, setView] = useState<{ kind: 'home' } | { kind: 'session'; plan: Plan } | { kind: 'progress' }>({ kind: 'home' });
  const [homeKey, setHomeKey] = useState(0);
  const home = () => { setHomeKey((k) => k + 1); setView({ kind: 'home' }); };

  if (view.kind === 'session') return <Session plan={view.plan} onDone={home} />;
  if (view.kind === 'progress') return <Progress onBack={home} />;
  return <Home key={homeKey} onStart={(plan) => setView({ kind: 'session', plan })} onParent={() => setView({ kind: 'progress' })} />;
}
