import { useEffect, useState } from 'react';
import { supabase, getMember, Member } from './data/api';
import { Session } from './components/Session';
import { Progress } from './components/Progress';
import { InstallButton } from './components/InstallButton';

export function App() {
  const [member, setMember] = useState<Member | null | 'loading'>('loading');
  const [view, setView] = useState<'home' | 'session' | 'progress'>('home');

  useEffect(() => {
    const load = () => getMember().then(setMember);
    load();
    const { data } = supabase.auth.onAuthStateChange(() => load());
    return () => data.subscription.unsubscribe();
  }, []);

  if (member === 'loading') return <div className="center muted">…</div>;
  if (!member) return <SignIn />;
  if (view === 'session') return <Session onDone={() => setView('home')} />;
  if (view === 'progress') return <Progress onBack={() => setView('home')} />;

  return (
    <div className="home">
      <h1>Hi {member.display_name}</h1>
      {member.role === 'student' ? (
        <>
          <p className="muted">15 minutes, one area of the SAT. The clock starts with the first question.</p>
          <button className="primary big-btn" onClick={() => setView('session')}>Start today's session</button>
        </>
      ) : (
        <button className="primary" onClick={() => setView('progress')}>See Leyla's progress</button>
      )}
      <InstallButton />
      <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </div>
  );
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <div className="home">
      <h1>SAT practice</h1>
      {sent ? <p>Check your email for a sign-in link.</p> : (
        <form onSubmit={async (e) => {
          e.preventDefault();
          const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } });
          if (!error) setSent(true);
        }}>
          <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="primary" type="submit">Email me a sign-in link</button>
        </form>
      )}
      <InstallButton />
    </div>
  );
}
