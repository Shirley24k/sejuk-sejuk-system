import { useState } from 'react';
import type { FormEvent } from 'react';
import { AirVent, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import { signIn } from '../lib/authService';

export default function Login({ onSignedIn }: { onSignedIn: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signIn(email.trim(), password);
      onSignedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="auth-brand"><div className="brand-mark"><AirVent size={23}/></div><div><strong>sejuk sejuk</strong><span>service operations</span></div></div>
        <div className="auth-intro"><span className="eyebrow">WELCOME BACK</span><h1>Sign in to your workspace</h1><p>Access service orders, technician workflows and operational insights.</p></div>
        <form className="auth-form" onSubmit={handleSubmit}>
          <label>Email address<div className="auth-input"><Mail size={17}/><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" autoComplete="username" required/></div></label>
          <label>Password<div className="auth-input"><LockKeyhole size={17}/><input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" autoComplete="current-password" required/><button type="button" className="password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>
          {error && <div className="auth-error" role="alert">{error}</div>}
          <button className="primary-btn auth-submit" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p className="auth-footnote">Accounts are provisioned by your system administrator.</p>
      </section>
      <span className="auth-copyright">© {new Date().getFullYear()} Sejuk Sejuk Service Sdn Bhd</span>
    </main>
  );
}
