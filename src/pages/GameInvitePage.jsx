import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle, Users } from 'lucide-react';
import { FaGoogle } from 'react-icons/fa';
import GameService from '../api/gameService';
import GroupService from '../api/groupService';
import InviteService from '../api/inviteService';
import getMyInviteStatus from '../utils/myInviteStatus';
import { withCurrentPlayerRanks } from '../utils/seasons';
import { canRespondAs } from '../utils/gameAttendance';
import useAuthStore from '../store/authStore';
import useLanguageStore from '../store/languageStore';
import SwipePlayer from '../components/SwipePlayer';
import GameCard from '../components/cards/GameCard';
import theme from '../theme';
import logo from '../assets/logo.png';
import fieldImage from '../assets/field.png';
import styles from './GameInvitePage.module.css';

function GameInvitePage() {
    const { gameId } = useParams();
    const [searchParams] = useSearchParams();
    const inviteCode = searchParams.get('invite');
    const navigate = useNavigate();
    const { t } = useLanguageStore();
    const { user, loginWithGoogle } = useAuthStore();
    const [game, setGame] = useState(null);
    const [group, setGroup] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    // Set when the viewer isn't in the game's group: { invite } holds the active
    // invite to join through, or null when the link carries no usable code.
    const [notMember, setNotMember] = useState(null);
    const [respondedStatus, setRespondedStatus] = useState(null);
    // Bumped to re-run the load (retry button / connection restored).
    const [reloadKey, setReloadKey] = useState(0);
    const [offline, setOffline] = useState(false);

    // When the connection comes back after an offline failure, reload automatically.
    useEffect(() => {
        if (!offline) return;
        const onOnline = () => setReloadKey(k => k + 1);
        window.addEventListener('online', onOnline);
        return () => window.removeEventListener('online', onOnline);
    }, [offline]);

    useEffect(() => {
        if (!user) return;
        let cancelled = false;

        // Firestore throws `unavailable` ("client is offline") when the device has
        // no connection yet — common on iOS right after the app resumes. Retry a
        // few times before giving up.
        async function withRetry(fn) {
            const delays = [500, 1500, 3000];
            for (let attempt = 0; ; attempt++) {
                try {
                    return await fn();
                } catch (err) {
                    if (err?.code !== 'unavailable' || attempt >= delays.length || cancelled) throw err;
                    await new Promise(r => setTimeout(r, delays[attempt]));
                }
            }
        }

        async function loadInvite() {
            const invite = inviteCode ? await InviteService.getInviteByCode(inviteCode).catch(() => null) : null;
            setNotMember({ invite: invite?.active ? invite : null });
        }

        async function load() {
            setLoading(true);
            setNotMember(null);
            setError(null);
            setOffline(false);
            try {
                const gameData = await withRetry(() => GameService.getGameById(gameId));
                if (cancelled) return;
                if (!gameData) {
                    setError(t('gameEndedOrGone'));
                    setLoading(false);
                    return;
                }
                const grp = gameData.groupId ? await withRetry(() => GroupService.getGroupById(gameData.groupId)) : null;
                if (cancelled) return;
                if (!grp?.players?.some(p => p.userId === user.uid)) {
                    await loadInvite();
                } else {
                    setGame(gameData);
                    setGroup(grp);
                }
            } catch (err) {
                if (cancelled) return;
                // Members-only rules deny non-members outright; treat that like "not in group".
                if (err?.code === 'permission-denied') {
                    await loadInvite();
                } else if (err?.code === 'unavailable') {
                    // Connectivity problem on the user's side, not an app bug —
                    // warn (not reported to Sentry) and offer a retry.
                    console.warn('Game invite load failed: client offline', err);
                    setOffline(true);
                    setError(t('failedToLoadGame'));
                } else {
                    console.error('Failed to load game invite:', err);
                    setError(t('failedToLoadGame'));
                }
            }
            if (!cancelled) setLoading(false);
        }
        load();
        return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gameId, user, inviteCode, reloadKey]);

    const handleJoinGroup = () => {
        // JoinPage sends the user back here once they're in the group.
        sessionStorage.setItem('afterJoin', `/game-invite/${gameId}`);
        navigate(`/join/${notMember.invite.code}`);
    };

    const linkedPlayerId = group?.players?.find(p => p.userId && p.userId === user?.uid)?.id || null;
    const isGroupAdmin = !!user?.uid && (group?.adminId === user.uid || !!group?.adminIds?.includes(user.uid));
    const mayRespondAs = (player) => canRespondAs(player, { isAdmin: isGroupAdmin, uid: user?.uid, linkedPlayerId });

    const handleResponse = async (player, status) => {
        if (!game || !mayRespondAs(player)) return;

        let updatedIn = [...(game.playersIn || [])];
        let updatedOut = [...(game.playersOut || [])];
        let updatedInvited = [...(game.playersInvited || [])];

        updatedIn = updatedIn.filter(p => p.id !== player.id);
        updatedOut = updatedOut.filter(p => p.id !== player.id);
        updatedInvited = updatedInvited.filter(p => p.id !== player.id);

        if (status === 'in') updatedIn.push(player);
        else updatedOut.push(player);

        const updates = {
            playersIn: updatedIn,
            playersOut: updatedOut,
            playersInvited: updatedInvited,
        };

        await GameService.updateGame(gameId, updates);
        setGame(prev => ({ ...prev, ...updates }));
        setRespondedStatus(status);
    };

    // --- Not authenticated — show auth gate ---
    if (!user) {
        return (
            <Shell>
                <AuthGate t={t} loginWithGoogle={loginWithGoogle} gameId={gameId} />
            </Shell>
        );
    }

    // --- Loading state ---
    if (loading) {
        return (
            <Shell>
                <div className={styles.spinner} />
                <p className={styles.loadingText}>{t('loadingGame')}</p>
            </Shell>
        );
    }

    // --- Error state ---
    if (error) {
        return (
            <Shell>
                <div className={styles.authGate}>
                    <div className={styles.errorIcon}>⚠️</div>
                    <p className={styles.heading} style={{ color: theme.danger }}>{t('oops')}</p>
                    <p className={styles.subtitle}>{error}</p>
                    {offline && (
                        <button onClick={() => setReloadKey(k => k + 1)} className={styles.googleBtn}>
                            {t('retry')}
                        </button>
                    )}
                </div>
            </Shell>
        );
    }

    // --- Not in the game's group — send them through the group invite first ---
    if (notMember) {
        return (
            <Shell>
                <div className={styles.authGate}>
                    <Users size={40} color={theme.primary} />
                    <p className={styles.heading}>
                        {notMember.invite
                            ? t('notInGroupTitle', { group: notMember.invite.groupName })
                            : t('notInGroupNoInviteTitle')}
                    </p>
                    <p className={styles.subtitle}>
                        {notMember.invite ? t('notInGroupMsg') : t('askAdminForInvite')}
                    </p>
                    {notMember.invite && (
                        <button onClick={handleJoinGroup} className={styles.googleBtn}>
                            {t('joinGroupToAnswer')}
                        </button>
                    )}
                </div>
            </Shell>
        );
    }

    // --- Just responded ---
    if (respondedStatus) {
        const isIn = respondedStatus === 'in';
        const accent = isIn ? theme.success : theme.danger;
        const accentLight = isIn ? theme.successLight : theme.dangerLight;
        const Icon = isIn ? CheckCircle2 : XCircle;
        return (
            <Shell>
                <InvitedEyebrow t={t} />
                <GameCardWrap game={game} group={group} t={t} />
                <div
                    className={styles.responseBanner}
                    style={{
                        background: `linear-gradient(180deg, ${accentLight} 0%, #ffffff 100%)`,
                        border: `1px solid ${accent}33`,
                    }}
                >
                    <div className={styles.responseIconCircle}>
                        <Icon size={36} color={accent} strokeWidth={2.2} />
                    </div>
                    <p className={styles.responseHeading} style={{ color: accent }}>
                        {isIn ? t('youreInGame') : t('youreOut')}
                    </p>
                </div>
            </Shell>
        );
    }

    // --- Main invite view: members answer for themselves; admins also for anyone still pending ---
    const roster = group.players;
    const myPlayer = roster.find(p => p.userId === user.uid);
    const myStatus = getMyInviteStatus({
        playersIn: game.playersIn || [],
        playersOut: game.playersOut || [],
        playersInvited: game.playersInvited || [],
    }, myPlayer.id);
    const othersPending = withCurrentPlayerRanks(game.playersInvited, roster)
        .filter(player => player.id !== myPlayer.id && mayRespondAs(player));

    return (
        <Shell>
            <InvitedEyebrow t={t} />
            <GameCardWrap game={game} group={group} t={t} />

            <div className={styles.section}>
                <p className={styles.swipeHint}>{t('swipeHint')}</p>
                <div className={styles.playerList}>
                    <SwipePlayer
                        player={myPlayer}
                        playerStatus={myStatus === 'in' ? 'IN' : myStatus === 'out' ? 'OUT' : '?'}
                        onLeft={() => handleResponse(myPlayer, 'out')}
                        onRight={() => handleResponse(myPlayer, 'in')}
                    />
                </div>
            </div>
            {othersPending.length > 0 && (
                <div className={styles.section}>
                    <p className={styles.sectionTitle}>{t('answerForOthers')}</p>
                    <div className={styles.playerList}>
                        {othersPending.map(player => (
                            <SwipePlayer
                                key={player.id}
                                player={player}
                                playerStatus="?"
                                onLeft={() => handleResponse(player, 'out')}
                                onRight={() => handleResponse(player, 'in')}
                            />
                        ))}
                    </div>
                </div>
            )}
        </Shell>
    );
}

/* ── Auth gate — shown when the visitor is not signed in ── */

function AuthGate({ t, loginWithGoogle, gameId }) {
    const navigate = useNavigate();
    const [googleLoading, setGoogleLoading] = useState(false);
    const [googleError, setGoogleError] = useState('');

    const handleGoogleSignIn = async () => {
        setGoogleLoading(true);
        setGoogleError('');
        await loginWithGoogle();
        // loginWithGoogle catches its own errors; if user is still null it failed
        const { user: currentUser } = useAuthStore.getState();
        if (!currentUser) {
            setGoogleError(t('googleSignInFailed'));
        }
        setGoogleLoading(false);
    };

    const goTo = (path) => {
        // Keep ?invite= so non-members can still join after signing in.
        sessionStorage.setItem('returnTo', `/game-invite/${gameId}${window.location.search}`);
        navigate(path);
    };

    return (
        <div className={styles.authGate}>
            <p className={styles.heading}>{t('signInToRespond')}</p>
            <p className={styles.subtitle}>{t('signInToRespondSubtitle')}</p>

            <button
                onClick={handleGoogleSignIn}
                disabled={googleLoading}
                className={styles.googleBtn}
            >
                <FaGoogle size={16} />
                <span>{googleLoading ? '…' : t('loginWithGoogle')}</span>
            </button>

            {googleError && <p className={styles.authError}>{googleError}</p>}

            <div className={styles.authDividerRow}>
                <span className={styles.authDividerLine} />
                <span className={styles.authDividerText}>{t('orDivider')}</span>
                <span className={styles.authDividerLine} />
            </div>

            <div className={styles.authLinksRow}>
                <button onClick={() => goTo('/signup')} className={styles.authLinkBtn}>
                    {t('createAccount')}
                </button>
                <button onClick={() => goTo('/login')} className={styles.authLinkBtn}>
                    {t('login')}
                </button>
            </div>

            <p className={styles.privacyNote}>
                {t('byJoiningYouAgree')}{' '}
                <a href="/privacy">{t('privacyPolicy')}</a>
                {' & '}
                <a href="/terms">{t('termsOfService')}</a>.
            </p>
        </div>
    );
}

/* ── Layout shell — gradient background + AppHeaderBar-style logo strip ── */

function Shell({ children }) {
    return (
        <div className={styles.page}>
            <header className={styles.appHeader}>
                <img src={logo} alt="SquadUp" className={`${styles.appHeaderLogo} logo-themed`} />
            </header>
            <div className={styles.pageBody}>
                {children}
            </div>
        </div>
    );
}

/* ── Sub-components ── */

function InvitedEyebrow({ t }) {
    return (
        <p className={styles.invitedEyebrow}>{t('youreInvited')}</p>
    );
}

function GameCardWrap({ game, group, t }) {
    // GameCard reads `game.groupName`; the invite page loads the group separately,
    // so merge the name in here.
    const merged = group?.name ? { ...game, groupName: group.name } : game;
    return (
        <div className={styles.gameCardWrap}>
            <GameCard game={merged} t={t} backgroundImage={fieldImage} />
        </div>
    );
}

AuthGate.propTypes = {
    t: PropTypes.func.isRequired,
    loginWithGoogle: PropTypes.func.isRequired,
    gameId: PropTypes.string.isRequired,
};

Shell.propTypes = {
    children: PropTypes.node,
};

InvitedEyebrow.propTypes = {
    t: PropTypes.func.isRequired,
};

GameCardWrap.propTypes = {
    game: PropTypes.object.isRequired,
    group: PropTypes.shape({
        name: PropTypes.string,
    }),
    t: PropTypes.func.isRequired,
};

export default GameInvitePage;
