import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button, Columns, Card } from 'react-bulma-components';
import PlayersList from '../components/lists/PlayersList';
import AnswerPill from '../components/AnswerPill';
import { useNavigate } from 'react-router-dom';
import useGameStore from '../store/gameStore';
import useGroupStore from '../store/groupStore';
import useAuthStore from '../store/authStore';
import useInviteStore from '../store/inviteStore';
import PlayerModal from '../components/modals/PlayerModal';
import { Share2, UserPlus, Link as LinkIcon, ClipboardList, MapPin, CalendarDays, CalendarCog, Send } from 'lucide-react';
import { logEvent } from '../config/firebase';
import AppHeaderBar from '../components/bars/AppHeaderBar';
import useLanguageStore from '../store/languageStore';
import InvitationBar from '../components/bars/InvitationBar';
import { BottomSheet } from '../components/modals/BottomSheet';
import theme from '../theme';
import { withCurrentPlayerRanks } from '../utils/seasons';
import { canManageGame, canSwipePlayer } from '../utils/gameAttendance';

const PreGamePage = () => {
    const { gameId } = useParams();
    const navigate = useNavigate();
    const { game, subscribeToGame, handlePlayerOut, handlePlayerIn, updateGame, loading } = useGameStore();
    const { group, subscribeToGroup } = useGroupStore();
    const { user } = useAuthStore();
    const { getShareCode } = useInviteStore();
    const { t } = useLanguageStore();
    const roster = group?.id === game?.groupId ? group?.players || [] : [];
    const isGameAdmin = canManageGame(game, group, user?.uid);
    const myPlayerId = roster.find(p => p.userId && p.userId === user?.uid)?.id || null;
    const canSwipe = (player) => canSwipePlayer(player, { isAdmin: isGameAdmin, uid: user?.uid, myPlayerId });
    const playersIn = withCurrentPlayerRanks(game?.playersIn, roster);
    const playersOut = withCurrentPlayerRanks(game?.playersOut, roster);
    const playersInvited = withCurrentPlayerRanks(game?.playersInvited, roster);
    const needsMyAnswer = Boolean(myPlayerId) && playersInvited.some(p => p.id === myPlayerId);
    const [answeredGameId, setAnsweredGameId] = useState(null);
    const highlightId = answeredGameId === gameId ? myPlayerId : null;
    const [isGuestModalOpen, setIsGuestModalOpen] = useState(false);
    const [isInviteSheetOpen, setIsInviteSheetOpen] = useState(false);
    const [shareCode, setShareCode] = useState(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        setReady(false);
        if (!gameId) { setReady(true); return; }
        const unsub = subscribeToGame(gameId);
        setReady(true);
        return () => { unsub(); setReady(false); };
    }, [gameId, subscribeToGame]);

    useEffect(() => {
        if (!ready || loading) return;
        if (!gameId) return; // Empty-state route, no redirect.
        if (!game) {
            const gId = group?.id;
            if (gId) navigate(`/groups/${gId}`, { replace: true });
            else navigate('/', { replace: true });
            return;
        }
        if (game.status && game.status !== 'open' && game.status !== 'confirmed') {
            navigate(`/groups/${game.groupId}`, { replace: true });
        }
    }, [game, gameId, loading, ready, group?.id, navigate]);

    // Ensure the correct group is loaded for the back button
    useEffect(() => {
        if (game?.groupId) {
            const unsub = subscribeToGroup(game.groupId);
            return unsub;
        }
    }, [game?.groupId, subscribeToGroup]);

    // Fetch the invite code up front so the share handlers stay synchronous
    // (window.open after an await gets popup-blocked on mobile Safari).
    useEffect(() => {
        if (!game?.groupId || group?.id !== game.groupId || !user?.uid) return;
        let cancelled = false;
        getShareCode(group, user.uid).then(code => { if (!cancelled) setShareCode(code); });
        return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [game?.groupId, group?.id, group?.inviteCode, user?.uid]);

    const gameInviteLink = `${window.location.origin}/game-invite/${gameId}${shareCode ? `?invite=${shareCode}` : ''}`;

    // Sync new group members into the game's invited list
    useEffect(() => {
        if (!game || !group || (game.status !== 'open' && game.status !== 'confirmed')) return;
        // Ensure the loaded group matches this game's group
        if (group.id !== game.groupId) return;
        const allGamePlayerIds = new Set([
            ...(game.playersInvited || []).map(p => p.id),
            ...(game.playersIn || []).map(p => p.id),
            ...(game.playersOut || []).map(p => p.id),
        ]);
        const newPlayers = (group.players || []).filter(p => !allGamePlayerIds.has(p.id));
        if (newPlayers.length > 0) {
            updateGame(gameId, {
                playersInvited: [...(game.playersInvited || []), ...newPlayers],
            });
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [game, group?.players?.length, gameId, updateGame]);

    const handleAddGuest = (guestPlayer) => {
        if (!game) return;
        const myPlayer = group?.players?.find(p => p.userId === user?.uid);
        const guest = { ...guestPlayer, guest: true, addedBy: myPlayer?.id || null };
        const updatedPlayersIn = [...(game.playersIn || []), guest];
        updateGame(gameId, { playersIn: updatedPlayersIn });
        logEvent('guest_added', { gameId, addedBy: myPlayer?.id || null });
    };

    const handleQuickGuest = (playerId) => {
        if (!game) return;
        const player = (game.playersIn || []).find(p => p.id === playerId);
        if (!player) return;
        const guestId = `guest-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const guestCount = (game.playersIn || []).filter(p => p.guest && p.addedBy === player.id).length + 1;
        const guest = {
            id: guestId,
            firstName: `${player.firstName}'s`,
            lastName: `Guest ${guestCount}`,
            userId: null,
            rank: 0,
            stats: { gamesPlayed: 0, gamesWon: 0 },
            guest: true,
            addedBy: player.id,
        };
        const updatedPlayersIn = [...(game.playersIn || []), guest];
        updateGame(gameId, { playersIn: updatedPlayersIn });
    };

    const buildGameSummary = () => {
        const inNames = (game.playersIn || []).map(p => p.firstName).join(', ');
        const outNames = (game.playersOut || []).map(p => p.firstName).join(', ');
        const pendingNames = (game.playersInvited || []).map(p => p.firstName).join(', ');
        const dateStr = game.date || '';
        const timeStr = game.time || '';
        const loc = game.location || '';
        const groupName = group?.name || '';

        let msg = `⚽ ${groupName} — Game Day!\n`;
        if (dateStr) msg += `📅 ${dateStr}${timeStr ? ` at ${timeStr}` : ''}\n`;
        if (loc) msg += `📍 ${loc}\n`;
        const mapsLink = game.locationUrl || (loc ? `https://www.google.com/maps/search/${encodeURIComponent(loc)}` : null);
        if (mapsLink) msg += `🗺️ ${mapsLink}\n`;
        msg += `\n`;
        msg += `✅ IN (${(game.playersIn || []).length}): ${inNames || 'none'}\n`;
        msg += `❌ OUT (${(game.playersOut || []).length}): ${outNames || 'none'}\n`;
        msg += `❓ PENDING (${(game.playersInvited || []).length}): ${pendingNames || 'none'}\n`;
        msg += `\nRespond here: ${gameInviteLink}`;
        return msg;
    };

    const handleShareWhatsApp = () => {
        const message = buildGameSummary();
        logEvent('invite_shared', { gameId, method: 'whatsapp' });
        window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
    };

    const handleCopyInviteLink = () => {
        logEvent('invite_shared', { gameId, method: 'copy_link' });
        navigator.clipboard.writeText(gameInviteLink);
    };

    if (!gameId) {
        const { selectedGroupId } = useAuthStore.getState();
        const targetGroupId = selectedGroupId || group?.id;
        return (
            <>
                <AppHeaderBar />
                <div style={{
                    flex: 1, display: 'flex', flexDirection: 'column',
                    alignItems: 'center', justifyContent: 'center',
                    padding: '32px 24px', textAlign: 'center', gap: 16,
                }}>
                    <ClipboardList size={48} color={theme.muted || 'var(--c-text-muted)'} />
                    <h2 style={{ margin: 0, fontSize: '1.15rem', color: theme.text, fontWeight: 600 }}>
                        {t('noActiveGameTitle') || 'No active game'}
                    </h2>
                    <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--c-text-secondary)', maxWidth: 320 }}>
                        {t('noActiveGameSubtitle') || 'Schedule a game to get your squad ready.'}
                    </p>
                    <button
                        type="button"
                        onClick={() => targetGroupId && navigate(`/groups/${targetGroupId}/games/new`)}
                        disabled={!targetGroupId}
                        style={{
                            marginTop: 8,
                            background: theme.primary,
                            color: 'var(--c-on-primary)', border: 'none',
                            padding: '12px 22px', borderRadius: 10,
                            fontSize: '0.95rem', fontWeight: 600,
                            cursor: targetGroupId ? 'pointer' : 'not-allowed',
                            opacity: targetGroupId ? 1 : 0.6,
                        }}
                    >
                        {t('scheduleGame') || 'Schedule Game'}
                    </button>
                </div>
            </>
        );
    }

    if (!game) return <div>{t('loading')}</div>;

    return (
        <>
            <AppHeaderBar rightIcon={CalendarCog} onRightClick={() => navigate(`/games/${gameId}/settings`)} />

            <div className="p-2" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto', gap: '12px' }}>
                {/* Action buttons */}
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', padding: '4px 0', flexWrap: 'wrap' }}>
                    <button
                        className="btn-primary"
                        onClick={() => setIsInviteSheetOpen(true)}
                        style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px', borderRadius: '8px', border: 'none', background: 'var(--c-primary)', color: 'var(--c-on-primary)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
                    >
                        <Send size={14} /> {t('inviteToGame')}
                    </button>

                </div>

                {/* Game info strip */}
                <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    padding: '0 4px',
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                            <MapPin size={14} color={theme.primary} style={{ flexShrink: 0 }} />
                            <span style={{
                                fontSize: '0.85rem', fontWeight: 600, color: theme.text,
                                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            }}>
                                {game?.location || 'TBD'}
                            </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <CalendarDays size={13} color={theme.textMuted} style={{ flexShrink: 0 }} />
                            <span style={{ fontSize: '0.78rem', color: theme.textSecondary, fontWeight: 600 }}>
                                {game?.date}
                            </span>
                            {game?.time && (
                                <>
                                    <span style={{ color: theme.border }}>•</span>
                                    <span style={{ fontSize: '0.78rem', color: theme.textSecondary, fontWeight: 600 }}>
                                        {game.time}
                                    </span>
                                </>
                            )}
                        </div>
                    </div>
                    <InvitationBar
                        inCount={playersIn.length}
                        outCount={playersOut.length}
                        invitedCount={playersInvited.length}
                        maxPlayers={game?.maxPlayers || 0}
                        t={t}
                        showHeader={false}
                    />
                </div>

                <div>
                    <PlayersList 
                        players={playersIn}
                        leftSwipe={(playerId) => handlePlayerOut(gameId, playerId)}
                        rightSwipe={handleQuickGuest}
                        statusLabel="IN"
                        canSwipe={canSwipe}
                        rightActionType="addGuest"
                        highlightId={highlightId}
                    />
                </div>

                <hr style={{ margin: '4px 0', border: 'none', borderTop: '1px solid var(--c-border)' }} />

                <div>
                    <PlayersList
                        players={playersOut}
                        rightSwipe={(playerId) => handlePlayerIn(gameId, playerId)}
                        statusLabel="OUT"
                        highlightId={highlightId}
                        canSwipe={canSwipe}
                    />
                </div>

                <div>
                    <PlayersList
                        players={playersInvited}
                        rightSwipe={(playerId) => handlePlayerIn(gameId, playerId)}
                        leftSwipe={(playerId) => handlePlayerOut(gameId, playerId)}
                        statusLabel="?"
                        canSwipe={canSwipe}
                        
                    />
                </div>

                {/* Lets the last row scroll clear of the floating answer pill */}
                {needsMyAnswer && <div aria-hidden="true" style={{ height: 76, flexShrink: 0 }} />}

                {/* Guest Player Modal */}
                <PlayerModal
                    isOpen={isGuestModalOpen}
                    setIsOpen={setIsGuestModalOpen}
                    onAddPlayer={handleAddGuest}
                    title={t('guestPlayer')}
                    buttonLabel={t('addGuest')}
                />
            </div>

            <AnswerPill
                key={gameId}
                pending={needsMyAnswer}
                onAnswer={(answer) => {
                    setAnsweredGameId(gameId);
                    (answer === 'in' ? handlePlayerIn : handlePlayerOut)(gameId, myPlayerId);
                }}
                t={t}
            />

            {/* Game Invite Sheet */}
            <BottomSheet
                open={isInviteSheetOpen}
                onClose={() => setIsInviteSheetOpen(false)}
                title={t('inviteToGame')}
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <button
                        type="button"
                        onClick={() => { handleShareWhatsApp(); setIsInviteSheetOpen(false); }}
                        style={{
                            display: 'flex', alignItems: 'center', gap: 12,
                            padding: '14px 16px', borderRadius: 12, border: 'none',
                            background: '#25d366', color: '#fff', cursor: 'pointer',
                            fontSize: '0.95rem', fontWeight: 600, fontFamily: 'inherit',
                        }}
                    >
                        <Share2 size={18} /> {t('shareViaWhatsApp')}
                    </button>
                    <button
                        type="button"
                        onClick={() => { handleCopyInviteLink(); setIsInviteSheetOpen(false); }}
                        style={{
                            display: 'flex', alignItems: 'center', gap: 12,
                            padding: '14px 16px', borderRadius: 12,
                            border: '1px solid var(--c-border)', background: 'var(--c-surface-alt)',
                            color: 'var(--c-text)', cursor: 'pointer',
                            fontSize: '0.95rem', fontWeight: 600, fontFamily: 'inherit',
                        }}
                    >
                        <LinkIcon size={18} /> {t('copyLink')}
                    </button>
                </div>
            </BottomSheet>
        </>
    );
};

export default PreGamePage;
