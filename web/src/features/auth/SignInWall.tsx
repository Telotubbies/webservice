// Sign-in wall — Swiss Precision Instrument v2 auth surface: cool alabaster
// (or dark) architectural ground, pure-white/panel card with 1px hairline
// border, Vissointan bird mark + LINE CONSOLE wordmark, Cobalt-Steel primary
// CTA, OIDC/SSO rows, dev-token form & .dev-demo role cards. Handles the
// FR-28 no-access state as well as plain sign-in.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { refreshSession, signIn, signOut } from '../../app/session';
import { api, setSessionToken } from '../../lib/api';
import { setLang } from '../../lib/i18n';
import { authConfig, signInWithGoogle, signInWithMicrosoft, signInWithSSO } from './oidc';
import { Box, Cpu, ShieldCheck } from 'lucide-react';
import { Icon } from '../../shared/ui/Icon';
import './auth.css';

// ── Provider marks ───────────────────────────────────────────────────────────

/** Official multicolor Google "G" — the sign-in button must use the real
 *  brand mark, not a recoloured icon. */
function GoogleG() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** Microsoft four-square mark — same rule: the real brand mark. */
function MsMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 23 23" aria-hidden="true">
      <path fill="#f35325" d="M1 1h10v10H1z" />
      <path fill="#81bc06" d="M12 1h10v10H12z" />
      <path fill="#05a6f0" d="M1 12h10v10H1z" />
      <path fill="#ffba08" d="M12 12h10v10H12z" />
    </svg>
  );
}

export function SignInWall({ denied = false }: { denied?: boolean }) {
  const { t, i18n } = useTranslation();
  const cfg = authConfig();
  // Provider rows follow the backend's /api/auth/config `idps` list — a row
  // only appears once its IdP is provisioned in Keycloak (`make idp`).
  const idps = cfg?.idps ?? [];
  const google = !!cfg?.oidc && idps.includes('google');
  const microsoft = !!cfg?.oidc && idps.includes('microsoft');
  const [token, setToken] = useState('');
  const [user, setUser] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // FR-28 no-access state: who is signed in, and a way out / a re-check
  const [who, setWho] = useState('');
  const [checking, setChecking] = useState(false);
  const [stillDenied, setStillDenied] = useState(false);

  useEffect(() => {
    if (!denied) return;
    let live = true;
    void api.me().then((m) => { if (live) setWho(m.user.display_name || m.user.sub); }).catch(() => {});
    return () => { live = false; };
  }, [denied]);

  const recheck = async () => {
    if (checking) return;
    setChecking(true);
    setStillDenied(false);
    const role = await refreshSession();
    // A granted role re-renders App into the shell; only "still none" stays here.
    if (role === 'none') { setChecking(false); setStillDenied(true); }
  };

  /** Validate the token against /api/me before the real signIn — a bad token
   *  used to fail silently (signIn → refreshSession cleared it and the wall
   *  remounted blank). Staging the token without bumping authRev keeps this
   *  component mounted so the error can render. */
  const submit = async () => {
    const tok = token.trim();
    if (!tok || busy) return;
    setBusy(true);
    setSessionToken(tok);
    try {
      await api.me();
      signIn(tok);
    } catch {
      setSessionToken('');
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="signin-wall">
      <div className="signin-grid" aria-hidden />

      <header className="signin-header">
        <Link to="/" className="signin-brand">
          <span className="signin-brand-mark"><img src="/logo-192.png" alt="" /></span>
          <span className="signin-brand-text">
            <b>vissointan</b>
            <span className="signin-brand-sub">{t('shell.product')}</span>
          </span>
        </Link>
        <span className="signin-lang" role="group" aria-label={t('shell.language')}>
          <button type="button" lang="en" aria-pressed={i18n.language === 'en'} onClick={() => setLang('en')}>EN</button>
          <button type="button" lang="th" aria-pressed={i18n.language === 'th'} onClick={() => setLang('th')}>TH</button>
        </span>
      </header>

      <div className="signin-stage">
        <div className="signin-shell">
          <aside className="signin-showcase" aria-label={t('shell.product')}>
            <div className="signin-showcase-top">
              <Link to="/" className="signin-brand signin-brand-inv">
                <span className="signin-brand-mark"><img src="/logo-192.png" alt="" /></span>
                <span className="signin-brand-text">
                  <b>vissointan</b>
                  <span className="signin-brand-sub">{t('shell.product')}</span>
                </span>
              </Link>
              <span className="signin-std-tag">ISA-101 · IEC 62443</span>
            </div>

            <div className="signin-preview">
              <img src="/studio/twin-cad-studio.jpg" alt="" />
            </div>

            <div className="signin-showcase-copy">
              <p className="signin-showcase-headline">{t('auth.wallTitle')}</p>
              <p className="signin-showcase-sub">{t('landing.sub')}</p>
            </div>

            <ul className="signin-caps" aria-label={t('landing.capsTitle')}>
              <li className="signin-cap">
                <span className="signin-cap-ico" aria-hidden="true"><Cpu size={16} /></span>
                <div className="signin-cap-body">
                  <span className="signin-cap-title">{t('landing.s3')}</span>
                  <span className="signin-cap-meta">{t('landing.f6Title')}</span>
                </div>
              </li>
              <li className="signin-cap">
                <span className="signin-cap-ico" aria-hidden="true"><Box size={16} /></span>
                <div className="signin-cap-body">
                  <span className="signin-cap-title">{t('nav.plantTwin')}</span>
                  <span className="signin-cap-meta">{t('landing.f1Title')}</span>
                </div>
              </li>
              <li className="signin-cap">
                <span className="signin-cap-ico" aria-hidden="true"><ShieldCheck size={16} /></span>
                <div className="signin-cap-body">
                  <span className="signin-cap-title">{t('landing.f2Title')}</span>
                  <span className="signin-cap-meta">{t('landing.s1')}</span>
                </div>
              </li>
            </ul>
          </aside>

          <main className="signin-card">
            <div className="signin-card-head">
              <h1 className="signin-title">{denied ? t('access.deniedTitle') : t('auth.title')}</h1>
              {!denied && <p className="signin-subtitle">{t('auth.signInSub')}</p>}
            </div>
        {denied ? (
          <>
            {/* account state, not an alarm — neutral callout, role=alert so the
                denial is announced when the wall mounts */}
            <div className="signin-denied signin-denied-box" role="alert">
              <Icon name="lock" size={16} />
              <div>
                <p>{t('access.deniedBody')}</p>
                {who && (
                  <p className="signin-who">
                    {t('access.deniedAs')} <strong translate="no">{who}</strong>
                  </p>
                )}
                <p>{t('access.deniedNext')}</p>
              </div>
            </div>
            <div className="signin-actions">
              <button type="button" className="signin-choice signin-primary" onClick={() => void recheck()} aria-disabled={checking || undefined}>
                <Icon name="refresh" size={15} />
                {checking ? t('access.deniedChecking') : t('access.deniedRetry')}
              </button>
              <button type="button" className="signin-choice" onClick={signOut}>
                <Icon name="logout" size={15} />
                {t('access.deniedSwitch')}
              </button>
            </div>
            <p className="signin-still" role="status">{stillDenied ? t('access.deniedStill') : ''}</p>
          </>
        ) : (
          <>
            {cfg?.oidc && (
              <>
                {/* social first: Google is always shown so people know it is
                    supported; until an admin provisions the IdP it is disabled
                    with the reason, never a dead click */}
                <div className="signin-actions">
                  <button
                    type="button" className="signin-choice signin-google"
                    onClick={google ? () => void signInWithGoogle() : undefined}
                    aria-disabled={!google || undefined}
                    aria-describedby={google ? undefined : 'signin-google-off'}
                  >
                    <GoogleG />
                    {t('auth.google')}
                  </button>
                  {!google && <p className="signin-note" id="signin-google-off">{t('auth.googleOff')}</p>}
                  {microsoft && (
                    <button type="button" className="signin-choice" onClick={() => void signInWithMicrosoft()}>
                      <MsMark />
                      {t('auth.microsoft')}
                    </button>
                  )}
                </div>

                <div className="signin-or" role="separator"><span>{t('auth.orAccount')}</span></div>

                {/* regular account: username/email here, password on the
                    Keycloak form (login_hint) — the SPA never handles passwords */}
                <form className="dev-signin" onSubmit={(e) => { e.preventDefault(); void signInWithSSO(user.trim() || undefined); }}>
                  <label className="dev-signin-label" htmlFor="signin-user">{t('auth.userLabel')}</label>
                  <input
                    id="signin-user" className="dev-input" value={user}
                    onChange={(e) => setUser(e.target.value)}
                    placeholder={t('auth.userPh')}
                    autoComplete="username" spellCheck={false} autoCapitalize="none"
                  />
                  <button type="submit" className="signin-choice signin-primary">
                    <Icon name="lock" size={15} />
                    {t('auth.password')}
                  </button>
                  <button type="button" className="signin-link" onClick={() => void signInWithSSO()}>
                    <Icon name="shield" size={13} />
                    {t('auth.company')}
                  </button>
                </form>
              </>
            )}

            {cfg?.dev_tokens && (
              <>
                {cfg.oidc && <div className="signin-or" role="separator"><span>{t('auth.or')}</span></div>}
                <form className="dev-signin" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
                  <label className="dev-signin-label" htmlFor="signin-token">{t('auth.tokenLabel')}</label>
                  <input
                    id="signin-token" className="dev-input" value={token}
                    onChange={(e) => { setToken(e.target.value); setFailed(false); }}
                    placeholder="demo-operator"
                    aria-invalid={failed} aria-describedby={failed ? 'signin-bad-token' : undefined}
                    autoComplete="off" spellCheck={false}
                  />
                  <button type="submit" className={`signin-choice ${cfg.oidc ? '' : 'signin-primary'}`} disabled={!token.trim() || busy}>
                    {busy ? t('auth.signingIn') : t('auth.submit')}
                  </button>
                  {failed && (
                    <p className="signin-denied" role="alert" id="signin-bad-token">
                      <Icon name="warn" size={14} />
                      <span>{t('auth.badToken')}</span>
                    </p>
                  )}
                  <div className="dev-signin-demos" role="group" aria-label={t('auth.devTitle')}>
                    <button type="button" className="dev-demo" translate="no" onClick={() => signIn('demo-operator')}>
                      {t('auth.devOperator')}
                    </button>
                    <button type="button" className="dev-demo" translate="no" onClick={() => signIn('demo-viewer')}>
                      {t('auth.devViewer')}
                    </button>
                    <button type="button" className="dev-demo" translate="no" onClick={() => signIn('demo-admin')}>
                      {t('auth.devAdmin')}
                    </button>
                  </div>
                  <span className="hint">{t('auth.demoHint')}</span>
                </form>
              </>
            )}
          </>
        )}
        </main>
        </div>
      </div>

      {/* F21: realm self-registration is closed; accounts are created by invitation, so no sign-up entry */}

      <footer className="signin-terms">
        {t('auth.termsPre')} <Link to="/">{t('auth.termsT')}</Link> {t('auth.termsAnd')}{' '}
        <Link to="/">{t('auth.termsP')}</Link>
      </footer>
    </div>
  );
}
