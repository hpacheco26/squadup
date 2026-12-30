import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from './LoginPage';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(), login: vi.fn(), loginWithGoogle: vi.fn(), sendPasswordReset: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => mocks.navigate,
  Link: (props) => <a {...props} />,
}));
vi.mock('../components/BrandLogo', () => ({ default: () => null }));
vi.mock('../store/authStore', () => ({ default: () => mocks }));
vi.mock('../store/languageStore', () => ({ default: () => ({ lang: 'pt', t: (key) => key }) }));

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
});
afterEach(cleanup);

const click = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('LoginPage', () => {
  it('logs in with email and returns to the page that asked for it', async () => {
    sessionStorage.setItem('returnTo', '/join/abc');
    render(<LoginPage />);
    await click('continueWithEmail');
    type('email', 'ana@test.local');
    type('password', 'secret');
    await click('login');
    expect(mocks.login).toHaveBeenCalledWith('ana@test.local', 'secret');
    expect(mocks.navigate).toHaveBeenCalledWith('/join/abc');
    expect(sessionStorage.getItem('returnTo')).toBeNull();
  });

  it('shows an error for a wrong password and stays on the page', async () => {
    mocks.login.mockRejectedValue({ code: 'auth/invalid-credential' });
    render(<LoginPage />);
    await click('continueWithEmail');
    type('email', 'ana@test.local');
    type('password', 'wrong');
    await click('login');
    expect(screen.getByRole('alert')).toHaveTextContent('invalidCredentials');
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('says nothing when the Google window is closed, but reports a real failure', async () => {
    mocks.loginWithGoogle.mockRejectedValueOnce({ code: 'auth/popup-closed-by-user' });
    mocks.loginWithGoogle.mockRejectedValueOnce({ code: 'auth/network-request-failed' });
    render(<LoginPage />);
    await click('continueWithGoogle');
    expect(screen.queryByRole('alert')).toBeNull();
    await click('continueWithGoogle');
    expect(screen.getByRole('alert')).toHaveTextContent('googleSignInFailed');
  });

  it('sends a reset link to the email already typed, in the app language', async () => {
    render(<LoginPage />);
    await click('continueWithEmail');
    type('email', 'ana@test.local');
    await click('forgotPassword');
    await click('sendResetLink');
    expect(mocks.sendPasswordReset).toHaveBeenCalledWith('ana@test.local', 'pt');
    expect(screen.getByRole('status')).toHaveTextContent('resetLinkSent');
    await click('backToLogin');
    expect(screen.getByLabelText('password')).toBeInTheDocument();
  });

  it('reports a reset link that could not be sent', async () => {
    mocks.sendPasswordReset.mockRejectedValue({ code: 'auth/too-many-requests' });
    render(<LoginPage />);
    await click('continueWithEmail');
    type('email', 'ana@test.local');
    await click('forgotPassword');
    await click('sendResetLink');
    expect(screen.getByRole('alert')).toHaveTextContent('resetLinkFailed');
    expect(screen.queryByRole('status')).toBeNull();
  });
});
