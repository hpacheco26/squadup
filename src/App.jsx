import { useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import NavBar from './components/bars/NavBar.jsx';
import HomePage from './pages/HomePage.jsx';

import GroupPage from './pages/GroupPage';
import SquadSettingsPage from './pages/SquadSettingsPage';
import GameSettingsPage from './pages/GameSettingsPage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import PregamePage from './pages/PreGamePage';
import GamePage from './pages/GamePage';
import TeamsPage from './pages/TeamsPage';
import RankPage from './pages/RankPage.jsx';
import AppSettingsPage from './pages/AppSettingsPage.jsx';
import JoinPage from './pages/JoinPage.jsx';
import GameInvitePage from './pages/GameInvitePage.jsx';
import PaymentsPage from './pages/PaymentsPage.jsx';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage.jsx';
import TermsOfServicePage from './pages/TermsOfServicePage.jsx';
import LicensesPage from './pages/LicensesPage.jsx';
import ProtectedRoute from './components/ProtectedRoute';
import useAuthStore from './store/authStore';
import useGroupStore from './store/groupStore';
import useNotificationStore from './store/notificationStore';
import useThemeStore from './store/themeStore';
import RankChangeGate from './components/modals/RankChangeGate';
import SeasonRecap from './components/modals/SeasonRecap';
import useLanguageStore from './store/languageStore';
import GeometricSpinner from './components/GeometricSpinner';


function App() {

  const user = useAuthStore((s) => s.user);
  const { startListening, stopListening } = useNotificationStore();
  const navigate = useNavigate();
  const pendingRankChanges = useGroupStore((s) => s.pendingRankChanges);
  const acknowledgeRankChange = useGroupStore((s) => s.acknowledgeRankChange);
  const pendingSeasonRecap = useGroupStore((s) => s.pendingSeasonRecaps[0] ?? null);
  const seasonRecapError = useGroupStore((s) => s.seasonRecapError);
  const recapLoading = useGroupStore((s) => s.recapPendingKeys.length > 0);
  const retrySeasonRecaps = useGroupStore((s) => s.retrySeasonRecaps);
  const subscribeToGroupsByUser = useGroupStore((s) => s.subscribeToGroupsByUser);
  const clearPlayerNotifications = useGroupStore((s) => s.clearPlayerNotifications);
  const playerId = useAuthStore((s) => s.playerData?.id);
  const { t } = useLanguageStore();
  const acknowledgeSeasonRecap = useGroupStore((s) => s.acknowledgeSeasonRecap);
  const firstChange = pendingRankChanges[0] ?? null;
  const darkMode = useThemeStore((s) => s.darkMode);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    clearPlayerNotifications();
    if (!user?.uid) return;
    return subscribeToGroupsByUser(user.uid);
  }, [user?.uid, playerId, subscribeToGroupsByUser, clearPlayerNotifications]);

  // Mobile push: register this device and open the game when a push is tapped.
  useEffect(() => {
    if (!user?.uid) return;
    startListening(user.uid, { onOpen: (route) => navigate(route) });
    return () => { stopListening(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);


  const appStyles = {
    height: '100dvh',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    paddingTop: 'var(--sat)',
    paddingBottom: 'var(--sab)',
    paddingLeft: 'var(--sal)',
    paddingRight: 'var(--sar)',
  };

  return (
    <div style={appStyles}>
      {user && pendingSeasonRecap && (
        <SeasonRecap
          recap={pendingSeasonRecap}
          onAcknowledge={acknowledgeSeasonRecap}
        />
      )}
      {user && seasonRecapError && !pendingSeasonRecap && (
        <div role="alert" style={recapErrorStyle}>
          <p>{t('seasonRecapLoadFailed')}</p>
          <button className="btn-primary" onClick={retrySeasonRecaps}>{t('retry')}</button>
        </div>
      )}
      {user && recapLoading && !pendingSeasonRecap && !seasonRecapError && (
        <div style={recapErrorStyle}><GeometricSpinner size={40} /></div>
      )}
      {user && !pendingSeasonRecap && !seasonRecapError && !recapLoading && firstChange && (
        <RankChangeGate
          change={firstChange}
          onAcknowledge={() => acknowledgeRankChange(firstChange.groupId)}
        />
      )}
      <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <Routes>
        {/* Public Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />

        {/* Protected Routes */}
        <Route path="/" element={<ProtectedRoute><HomePage /></ProtectedRoute>} />

        <Route path="/groups/:id" element={<ProtectedRoute><GroupPage /></ProtectedRoute>} />
        <Route path="/groups/:id/settings" element={<ProtectedRoute><SquadSettingsPage /></ProtectedRoute>} />
        <Route path="/groups/:groupId/games/new" element={<ProtectedRoute><GameSettingsPage /></ProtectedRoute>} />
        <Route path="/games/:gameId/settings" element={<ProtectedRoute><GameSettingsPage /></ProtectedRoute>} />

        <Route path="/pregame" element={<ProtectedRoute><PregamePage /></ProtectedRoute>} />
        <Route path="/pregame/:gameId" element={<ProtectedRoute><PregamePage /></ProtectedRoute>} />
        <Route path="/teams" element={<ProtectedRoute><PregamePage /></ProtectedRoute>} />
        <Route path="/teams/:gameId" element={<ProtectedRoute><TeamsPage /></ProtectedRoute>} />
        <Route path="/payments/:groupId" element={<ProtectedRoute><PaymentsPage /></ProtectedRoute>} />
        <Route path="/game" element={<ProtectedRoute><PregamePage /></ProtectedRoute>} />
        <Route path="/game/:gameId" element={<ProtectedRoute><GamePage /></ProtectedRoute>} />
        <Route path="/rank" element={<ProtectedRoute><RankPage /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><AppSettingsPage /></ProtectedRoute>} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/terms" element={<TermsOfServicePage />} />
        <Route path="/licenses" element={<LicensesPage />} />
        <Route path="/join/:code" element={<ProtectedRoute><JoinPage /></ProtectedRoute>} />
        <Route path="/game-invite/:gameId" element={<GameInvitePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </div>
      <NavBar />
    </div>
  );
}

const recapErrorStyle = {
  position: 'fixed', inset: 0, zIndex: 10000,
  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
  padding: '24px', background: 'var(--c-bg)', color: 'var(--c-text)', textAlign: 'center', gap: '16px',
};

export default App;
