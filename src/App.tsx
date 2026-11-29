import { useState } from 'react';
import { Session } from './components/Session';
import { Progress } from './components/Progress';
import { InstallButton } from './components/InstallButton';

// No sign-in: anyone who opens the app (link or installed) is Leyla's single profile.
export function App() {
  const [view, setView] = useState<'home' | 'session' | 'progress'>('home');

  if (view === 'session') return <Session onDone={() => setView('home')} />;
  if (view === 'progress') return <Progress onBack={() => setView('home')} />;

  return (
    <div className="home">
      <h1>Hi Lays</h1>
      <p className="muted">15 minutes, one area of the SAT. The clock starts with the first question.</p>
      <button className="primary big-btn" onClick={() => setView('session')}>Start today's session</button>
      <InstallButton />
      <button className="link" onClick={() => setView('progress')}>See Leyla's progress</button>
    </div>
  );
}
