import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, messageFor } from '../api';
import { useApp } from '../context/AppContext';
import { AddressFields, addressValues, formValues, Input, Select } from '../components/UI';

export function PasswordField({ label, name, autoComplete = 'new-password', minLength = 8 }) {
  const [show, setShow] = useState(false);
  return <label>{label}<span className="password-field"><input name={name} type={show ? 'text' : 'password'} autoComplete={autoComplete} minLength={minLength} maxLength={72} required /><button className="icon-button" type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></label>;
}

export function AuthPage({ register = false }) {
  const { user, login } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (user) return <Navigate to={'/app/' + user.role} replace />;

  async function submit(event) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    if (register && values.password !== values.confirmPassword) { setError('Passwords must match.'); return; }
    setError('');
    setBusy(true);
    try {
      if (register) {
        await api.post('/auth/register', { ...values, address: addressValues(values) });
        toast.success('Account created. You can now sign in.');
        navigate('/login', { state: { email: values.email }, replace: true });
      } else {
        const signedIn = await login(values);
        const base = '/app/' + signedIn.role;
        const from = location.state?.from;
        navigate(from === base || from?.startsWith(base + '/') ? from : base, { replace: true });
      }
    } catch (requestError) { setError(messageFor(requestError)); }
    finally { setBusy(false); }
  }

  return <main className="auth-stage">
    <div className={'auth-card surface ' + (register ? 'auth-wide' : '')}>
      <Link to="/" className="text-link"><ArrowLeft size={15} /> Back to EcoBridge</Link>
      <h1>{register ? 'Create your EcoBridge account' : 'Welcome back'}</h1>
      <p>{register ? 'Register as a customer, collector or recycler.' : 'Sign in to manage your pickups, recycling and rewards.'}</p>
      <form className="auth-form" onSubmit={submit}>
        {register && <div className="form-grid"><Input name="name" label="Full name" autoComplete="name" maxLength={100} required /><Select name="role" label="Account type" options={[{ value: 'customer', label: 'Customer' }, { value: 'collector', label: 'Collector' }, { value: 'recycler', label: 'Recycler' }]} /></div>}
        <div className={register ? 'form-grid' : ''}>
          <Input name="email" label="Email address" type="email" autoComplete="email" defaultValue={location.state?.email} required />
          {register && <Input name="mobile" label="Mobile number" type="tel" autoComplete="tel" pattern="\+?[1-9][0-9]{9,14}" required />}
        </div>
        {register && <AddressFields />}
        <div className={register ? 'form-grid' : ''}><PasswordField label="Password" name="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 8 : undefined} />{register && <PasswordField label="Confirm password" name="confirmPassword" />}</div>
        {error && <p role="alert" className="error-box">{error}</p>}
        <button disabled={busy} className="button button-primary">{busy ? 'Please wait…' : register ? 'Create account' : 'Log in'} <ArrowRight size={17} /></button>
      </form>
      <p>{register ? 'Already have an account?' : 'New to EcoBridge?'} <Link to={register ? '/login' : '/register'} className="text-link">{register ? 'Log in' : 'Create an account'}</Link></p>
      {register && <p className="auth-terms">By registering you agree to the <Link to="/terms">terms</Link> and <Link to="/privacy">privacy policy</Link>.</p>}
    </div>
  </main>;
}
