import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { FcGoogle } from 'react-icons/fc';
import BrandLogo from '../components/BrandLogo';
import useAuthStore from '../store/authStore';
import useLanguageStore from '../store/languageStore';
import styles from './LoginPage.module.css';

// Closing Google's window is a choice, not a failure.
const CANCELLED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'];

const LoginPage = () => {
    const { login, loginWithGoogle, sendPasswordReset } = useAuthStore();
    const { t, lang } = useLanguageStore();
    const navigate = useNavigate();
    const [step, setStep] = useState('start'); // start | email | reset
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [linkSent, setLinkSent] = useState(false);

    const goTo = (next) => {
        setError('');
        setLinkSent(false);
        setStep(next);
    };

    const run = async (action, messageFor) => {
        setLoading(true);
        setError('');
        try {
            await action();
        } catch (err) {
            setError(messageFor(err?.code));
        } finally {
            setLoading(false);
        }
    };

    const enterApp = () => {
        const returnTo = sessionStorage.getItem('returnTo');
        sessionStorage.removeItem('returnTo');
        navigate(returnTo || '/');
    };

    const handleGoogle = () => run(
        async () => { await loginWithGoogle(); enterApp(); },
        (code) => (CANCELLED.includes(code) ? '' : t('googleSignInFailed')),
    );

    const handleLogin = (e) => {
        e.preventDefault();
        run(async () => { await login(email, password); enterApp(); }, () => t('invalidCredentials'));
    };

    const handleReset = (e) => {
        e.preventDefault();
        run(
            async () => { await sendPasswordReset(email, lang); setLinkSent(true); },
            (code) => t(code === 'auth/invalid-email' ? 'invalidEmail' : 'resetLinkFailed'),
        );
    };

    const errorMessage = error && <p role="alert" className={styles.error}>{error}</p>;

    const emailField = (
        <div>
            <label className={styles.label} htmlFor="login-email">{t('email')}</label>
            <div className={styles.field}>
                <Mail size={18} aria-hidden="true" />
                <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                />
            </div>
        </div>
    );

    const signUp = (
        <p className={styles.signUp}>
            {t('noAccount')} <Link to="/signup">{t('signUpLink')}</Link>
        </p>
    );

    if (step === 'start') {
        return (
            <main className={styles.page}>
                <div className={styles.hero}>
                    <BrandLogo variant="mark" height={162} />
                    <h1><BrandLogo height={42} /></h1>
                </div>
                <div className={styles.stack}>
                    {errorMessage}
                    <button type="button" className={styles.primary} onClick={handleGoogle} disabled={loading}>
                        <span className={styles.google}><FcGoogle size={20} aria-hidden="true" /></span>
                        {t('continueWithGoogle')}
                    </button>
                    <button type="button" className={styles.secondary} onClick={() => goTo('email')} disabled={loading}>
                        <Mail size={18} aria-hidden="true" />
                        {t('continueWithEmail')}
                    </button>
                </div>
                {signUp}
            </main>
        );
    }

    const isReset = step === 'reset';

    return (
        <main className={styles.page}>
            <div className={styles.topBar}>
                <button type="button" className={styles.back} onClick={() => goTo(isReset ? 'email' : 'start')} aria-label={t('goBack')}>
                    <ChevronLeft size={26} aria-hidden="true" />
                </button>
                <BrandLogo height={24} />
            </div>
            <h1 className={styles.title}>{t(isReset ? 'resetPasswordTitle' : 'loginWithEmail')}</h1>

            {isReset && linkSent && (
                <div className={styles.stack}>
                    <p role="status" className={styles.hint}>{t('resetLinkSent', { email })}</p>
                    <button type="button" className={styles.primary} onClick={() => goTo('email')}>{t('backToLogin')}</button>
                </div>
            )}

            {isReset && !linkSent && (
                <form className={styles.stack} onSubmit={handleReset}>
                    <p className={styles.hint}>{t('resetPasswordHint')}</p>
                    {errorMessage}
                    {emailField}
                    <button type="submit" className={styles.primary} disabled={loading}>{t('sendResetLink')}</button>
                </form>
            )}

            {!isReset && (
                <form className={styles.stack} onSubmit={handleLogin}>
                    {errorMessage}
                    {emailField}
                    <div>
                        <label className={styles.label} htmlFor="login-password">{t('password')}</label>
                        <div className={styles.field}>
                            <Lock size={18} aria-hidden="true" />
                            <input
                                id="login-password"
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="current-password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                            />
                            <button
                                type="button"
                                className={styles.toggle}
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={t(showPassword ? 'hidePassword' : 'showPassword')}
                            >
                                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                            </button>
                        </div>
                        <button type="button" className={styles.forgot} onClick={() => goTo('reset')}>{t('forgotPassword')}</button>
                    </div>
                    <button type="submit" className={styles.primary} disabled={loading}>{t('login')}</button>
                </form>
            )}
            {!isReset && signUp}
        </main>
    );
};

export default LoginPage;
