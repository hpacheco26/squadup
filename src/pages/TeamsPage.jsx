import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { balanceTeams, getCaptain } from '../utils/teamBalancer';
import PlayerCardMini from '../components/cards/PlayerCardMini';
import SwipeTeamPlayer from '../components/SwipeTeamPlayer';
import RankIcon from '../components/RankIcon';
import RankTierList from '../components/RankTierList';
import TeamPowerCard from '../components/TeamPowerCard';
import useGameStore from '../store/gameStore';
import useGroupStore from '../store/groupStore';
import { ShieldBan, Shuffle, Swords, CalendarCog } from 'lucide-react';
import { logEvent } from '../config/firebase';
import useLanguageStore from '../store/languageStore';
import AppHeaderBar from '../components/bars/AppHeaderBar';
import { withCurrentPlayerRanks } from '../utils/seasons';

const getPlayerRoleLabelKey = (index, playersPerTeam = 5) => {
    const fieldCount = Math.max(1, playersPerTeam - 1);
    if (index < fieldCount) return 'roleField';
    if (index === fieldCount) return 'roleKeeper';
    return 'roleBench';
};

const TeamsPage = () => {
    const { gameId } = useParams();
    const navigate = useNavigate();
    const { game: storedGame, subscribeToGame, updateGame, loading } = useGameStore();
    const { group, subscribeToGroup } = useGroupStore();
    const game = useMemo(() => {
        if (!storedGame || group?.id !== storedGame.groupId) return storedGame;
        return {
            ...storedGame,
            playersIn: withCurrentPlayerRanks(storedGame.playersIn, group.players),
            team1: withCurrentPlayerRanks(storedGame.team1, group.players),
            team2: withCurrentPlayerRanks(storedGame.team2, group.players),
            injured: withCurrentPlayerRanks(storedGame.injured, group.players),
        };
    }, [storedGame, group?.id, group?.players]);
    const { t } = useLanguageStore();
    const [pressed, setPressed] = useState(false);
    const [shuffling, setShuffling] = useState(false);
    const [animateIn, setAnimateIn] = useState(false);
    const [ready, setReady] = useState(false);
    const [draggingId, setDraggingId] = useState(null);
    const [pressingId, setPressingId] = useState(null);
    const [dragTargetIdx, setDragTargetIdx] = useState(null);
    const [dragTeamKey, setDragTeamKey] = useState(null);
    const cardRefs = useRef({});
    const dragRef = useRef({
        active: false,
        teamKey: null,
        playerId: null,
        fromIndex: null,
        startX: 0,
        startY: 0,
        pointerId: null,
        longPressTimer: null,
        draggedHeight: 0,
        lastTargetIdx: null,
        snapshot: [],
        originalMidpoints: {},
    });
    const displayTeam1Ref = useRef([]);
    const displayTeam2Ref = useRef([]);

    useEffect(() => {
        setReady(false);
        if (gameId) {
            const unsub = subscribeToGame(gameId);
            setReady(true);
            return () => { unsub(); setReady(false); };
        }
    }, [gameId, subscribeToGame]);

    useEffect(() => {
        if (!ready || loading) return;
        if (!game) {
            const gId = group?.id;
            if (gId) navigate(`/groups/${gId}`, { replace: true });
            else navigate('/', { replace: true });
            return;
        }
        if (game.status && game.status !== 'open' && game.status !== 'confirmed') {
            navigate(`/groups/${game.groupId}`, { replace: true });
        }
    }, [game, loading, ready, group?.id, navigate]);

    useEffect(() => {
        if (game?.groupId) {
            const unsub = subscribeToGroup(game.groupId);
            return unsub;
        }
    }, [game?.groupId, subscribeToGroup]);

    const handleSquadUp = async () => {
        if (game?.playersIn?.length > 0) {
            setShuffling(true);
            setAnimateIn(false);
            await new Promise(r => setTimeout(r, 700));
            const { team1, team2 } = balanceTeams(game.playersIn, game.playersPerTeam || 5);
            await updateGame(gameId, { team1, team2, team1Positions: [], team2Positions: [] });
            logEvent('squad_up', { gameId, playerCount: game.playersIn.length });
            setShuffling(false);
            setAnimateIn(true);
            setTimeout(() => setAnimateIn(false), 800);
        }
    };

    const hurricaneStyle = (i, total) => {
        const startAngle = (360 / total) * i;
        return {
            ['--hurricane-start']: `${startAngle}deg`,
            animation: shuffling
                ? 'hurricane-swirl 0.7s cubic-bezier(0.55, 0, 0.65, 1) both'
                : 'none',
            animationDelay: shuffling ? `${i * 0.035}s` : '0s',
            transformOrigin: 'center center',
            willChange: 'transform, opacity, filter',
        };
    };

    const settleStyle = (index, direction) => {
        const delay = index * 0.06;
        return {
            transition: `transform ${0.4 + delay}s cubic-bezier(0.34, 1.56, 0.64, 1), opacity ${0.3 + delay}s ease`,
            transform: animateIn
                ? 'translateY(0) rotate(0deg) scale(1)'
                : (shuffling ? `translateY(${direction * 50}px) rotate(${direction * 180}deg) scale(0.5)` : 'translateY(0) rotate(0deg) scale(1)'),
            opacity: shuffling ? 0 : 1,
        };
    };

    const handleDragPointerDown = useCallback((e, player, index, teamKey) => {
        const d = dragRef.current;
        d.startX = e.clientX;
        d.startY = e.clientY;
        d.pointerId = e.pointerId;
        setPressingId(player.id);
        d.longPressTimer = setTimeout(() => {
            const el = cardRefs.current[player.id];
            if (!el) return;
            try { el.setPointerCapture(d.pointerId); } catch (_) { /* noop */ }
            const order = teamKey === 'team1' ? displayTeam1Ref.current : displayTeam2Ref.current;
            const snapshot = [...order];
            const originalMidpoints = {};
            snapshot.forEach(p => {
                const pEl = cardRefs.current[p.id];
                if (pEl) {
                    const r = pEl.getBoundingClientRect();
                    originalMidpoints[p.id] = r.top + r.height / 2;
                }
            });
            d.active = true;
            d.teamKey = teamKey;
            d.playerId = player.id;
            d.fromIndex = index;
            d.lastTargetIdx = index;
            d.snapshot = snapshot;
            d.originalMidpoints = originalMidpoints;
            d.draggedHeight = el.getBoundingClientRect().height + 2;
            d.longPressTimer = null;
            setPressingId(null);
            setDraggingId(player.id);
            setDragTeamKey(teamKey);
            setDragTargetIdx(index);
        }, 300);
    }, []);

    const handleDragPointerMove = useCallback((e) => {
        const d = dragRef.current;
        if (!d.active) {
            if (d.longPressTimer !== null) {
                const dx = Math.abs(e.clientX - d.startX);
                const dy = Math.abs(e.clientY - d.startY);
                if (dx > 6 || dy > 6) {
                    clearTimeout(d.longPressTimer);
                    d.longPressTimer = null;
                    setPressingId(null);
                }
            }
            return;
        }
        if (e.cancelable) e.preventDefault();
        const el = cardRefs.current[d.playerId];
        if (el) el.style.transform = `translateY(${e.clientY - d.startY}px)`;
        const order = d.snapshot;
        let newTargetIdx = order.length;
        for (let i = 0; i < order.length; i++) {
            if (order[i].id === d.playerId) continue;
            const midY = d.originalMidpoints[order[i].id];
            if (midY !== undefined && e.clientY < midY) {
                newTargetIdx = i;
                break;
            }
        }
        if (newTargetIdx !== d.lastTargetIdx) {
            d.lastTargetIdx = newTargetIdx;
            setDragTargetIdx(newTargetIdx);
        }
    }, []);

    const handleDragPointerUp = useCallback(async () => {
        const d = dragRef.current;
        if (d.longPressTimer !== null) {
            clearTimeout(d.longPressTimer);
            d.longPressTimer = null;
        }
        setPressingId(null);
        if (!d.active) return;
        const el = cardRefs.current[d.playerId];
        if (el) el.style.transform = '';
        const { teamKey, fromIndex, lastTargetIdx, snapshot } = d;
        d.active = false;
        d.playerId = null;
        setDraggingId(null);
        setDragTargetIdx(null);
        setDragTeamKey(null);
        const adjustedIdx = lastTargetIdx > fromIndex ? lastTargetIdx - 1 : lastTargetIdx;
        if (adjustedIdx === fromIndex) return;
        const newOrder = [...snapshot];
        const [moved] = newOrder.splice(fromIndex, 1);
        newOrder.splice(Math.min(adjustedIdx, newOrder.length), 0, moved);
        await updateGame(gameId, { [`${teamKey}Positions`]: newOrder.map(p => p.id) });
    }, [updateGame, gameId]);

    if (!game) return <p>{t('loadingTeams')}</p>;

    const playersIn = game.playersIn || [];
    const hasTeams = game.team1?.length > 0 || game.team2?.length > 0;
    const captain1 = getCaptain(game.team1);
    const captain2 = getCaptain(game.team2);
    const team1Name = `${captain1?.firstName || 'Team'}'s Squad`;
    const team2Name = `${captain2?.firstName || 'Team'}'s Squad`;
    const canSquadUp = playersIn.length > 1 && !shuffling;

    const assignedIds = new Set([
        ...(game.team1 || []).map(p => p.id),
        ...(game.team2 || []).map(p => p.id),
        ...(game.injured || []).map(p => p.id),
    ]);
    const unassigned = hasTeams ? playersIn.filter(p => !assignedIds.has(p.id)) : [];

    const sortTeamPlayers = (players = [], captainId) => {
        return [...players].sort((a, b) => {
            if (a.id === captainId) return -1;
            if (b.id === captainId) return 1;

            const rankA = Number.isFinite(a?.rank) ? a.rank : Number(a?.rank) || 0;
            const rankB = Number.isFinite(b?.rank) ? b.rank : Number(b?.rank) || 0;

            if (rankB !== rankA) return rankB - rankA;

            const nameA = `${a?.firstName || ''} ${a?.lastName || ''}`.trim();
            const nameB = `${b?.firstName || ''} ${b?.lastName || ''}`.trim();
            return nameA.localeCompare(nameB);
        });
    };

    const sortedTeam1 = sortTeamPlayers(game.team1 || [], captain1?.id);
    const sortedTeam2 = sortTeamPlayers(game.team2 || [], captain2?.id);

    const getDisplayOrder = (sorted, positionIds) => {
        if (!positionIds || positionIds.length === 0) return sorted;
        const playerMap = Object.fromEntries(sorted.map(p => [p.id, p]));
        const ordered = positionIds.map(id => playerMap[id]).filter(Boolean);
        const orderedIdSet = new Set(positionIds);
        const extra = sorted.filter(p => !orderedIdSet.has(p.id));
        return [...ordered, ...extra];
    };
    const displayTeam1 = getDisplayOrder(sortedTeam1, game.team1Positions);
    const displayTeam2 = getDisplayOrder(sortedTeam2, game.team2Positions);
    displayTeam1Ref.current = displayTeam1;
    displayTeam2Ref.current = displayTeam2;

    const handleSwitchTeam = async (player, fromTeamKey) => {
        const team1 = [...(game.team1 || [])];
        const team2 = [...(game.team2 || [])];

        if (fromTeamKey === 'team1') {
            await updateGame(gameId, {
                team1: team1.filter(p => p.id !== player.id),
                team2: [...team2, player],
            });
            return;
        }

        await updateGame(gameId, {
            team1: [...team1, player],
            team2: team2.filter(p => p.id !== player.id),
        });
    };

    const handleInjurePlayer = async (player, fromTeamKey) => {
        const team1 = [...(game.team1 || [])];
        const team2 = [...(game.team2 || [])];
        const injured = [...(game.injured || [])];
        const injuredPlayer = { ...player, fromTeam: fromTeamKey };

        if (fromTeamKey === 'team1') {
            await updateGame(gameId, {
                team1: team1.filter(p => p.id !== player.id),
                injured: [...injured, injuredPlayer],
            });
            return;
        }

        await updateGame(gameId, {
            team2: team2.filter(p => p.id !== player.id),
            injured: [...injured, injuredPlayer],
        });
    };

    const handleRecoverPlayer = async (player) => {
        const fromTeamKey = player?.fromTeam === 'team2' ? 'team2' : 'team1';
        const team1 = [...(game.team1 || [])];
        const team2 = [...(game.team2 || [])];
        const injured = [...(game.injured || [])];
        const recoveredPlayer = { ...player };
        delete recoveredPlayer.fromTeam;

        if (fromTeamKey === 'team1') {
            await updateGame(gameId, {
                team1: [...team1, recoveredPlayer],
                injured: injured.filter(p => p.id !== player.id),
            });
            return;
        }

        await updateGame(gameId, {
            team2: [...team2, recoveredPlayer],
            injured: injured.filter(p => p.id !== player.id),
        });
    };

    const handleAddToTeam = async (player, teamKey) => {
        const team1 = [...(game.team1 || [])];
        const team2 = [...(game.team2 || [])];
        if (teamKey === 'team1') {
            await updateGame(gameId, { team1: [...team1, player] });
        } else {
            await updateGame(gameId, { team2: [...team2, player] });
        }
    };

    const getDragShiftStyle = (index, teamKey) => {
        if (!draggingId || dragTeamKey !== teamKey || dragTargetIdx === null) return {};
        const fromIdx = dragRef.current.fromIndex;
        if (index === fromIdx) return {};
        const h = dragRef.current.draggedHeight || 46;
        const toIdx = dragTargetIdx;
        let shiftY = 0;
        if (toIdx > fromIdx && index > fromIdx && index < toIdx) shiftY = -h;
        else if (toIdx < fromIdx && index >= toIdx && index < fromIdx) shiftY = h;
        return {
            transition: 'transform 0.15s ease',
            ...(shiftY !== 0 ? { transform: `translateY(${shiftY}px)` } : {}),
        };
    };

    const renderTeamPlayerCard = (player, index, teamKey, captainId, injured = false) => {
        const roleKey = injured ? 'injured' : getPlayerRoleLabelKey(index, game?.playersPerTeam || 5);
        const roleLabel = t(roleKey);
        const isCaptain = captainId === player.id;
        const teamAccent = teamKey === 'team2' ? 'rgba(225, 29, 72, 0.4)' : 'rgba(13, 148, 136, 0.4)';

        return (
            <SwipeTeamPlayer
                player={player}
                roleLabel={roleLabel}
                team={teamKey}
                isCaptain={isCaptain}
                compactName
                mode={injured ? 'injured' : 'team'}
                onSwipe={injured ? undefined : () => handleSwitchTeam(player, teamKey)}
                onInjury={injured ? undefined : () => handleInjurePlayer(player, teamKey)}
                onRecover={injured ? () => handleRecoverPlayer(player) : undefined}
                accentColor={teamAccent}
            />
        );
    };

    return (
        <>
            <style>{`
                @keyframes card-charge {
                    0%   { box-shadow: 0 0 0 0 rgba(9,24,34,0);    transform: scale(1);    }
                    50%  { box-shadow: 0 2px 10px rgba(9,24,34,0.28); transform: scale(1.02); }
                    100% { box-shadow: 0 4px 18px rgba(9,24,34,0.52); transform: scale(1.04); }
                }
                @keyframes hurricane-swirl {
                    0% {
                        transform: rotate(var(--hurricane-start, 0deg)) translateX(0px) rotate(calc(-1 * var(--hurricane-start, 0deg))) scale(1);
                        opacity: 1;
                        filter: blur(0);
                    }
                    25% {
                        transform: rotate(calc(var(--hurricane-start, 0deg) + 360deg)) translateX(90px) rotate(calc(-1 * (var(--hurricane-start, 0deg) + 360deg))) scale(0.9);
                        opacity: 0.95;
                        filter: blur(0.5px);
                    }
                    65% {
                        transform: rotate(calc(var(--hurricane-start, 0deg) + 1080deg)) translateX(45px) rotate(calc(-1 * (var(--hurricane-start, 0deg) + 1080deg))) scale(0.55);
                        opacity: 0.6;
                        filter: blur(1.5px);
                    }
                    100% {
                        transform: rotate(calc(var(--hurricane-start, 0deg) + 1800deg)) translateX(0px) scale(0.1);
                        opacity: 0;
                        filter: blur(3px);
                    }
                }
            `}</style>
            <AppHeaderBar rightIcon={CalendarCog} onRightClick={() => navigate(`/games/${gameId}/settings`)} />
            <div className="p-4" style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1, overflow: 'hidden' }}>
                {/* Rank Tier List — Always visible */}
                <RankTierList />

                {/* Game Power Card — Show only when teams are balanced */}
                {hasTeams && (
                    <TeamPowerCard
                        leftTeamName={team1Name}
                        rightTeamName={team2Name}
                        leftPlayers={game.team1 || []}
                        rightPlayers={game.team2 || []}
                    />
                )}

                {/* Main Content */}
                <div style={{ flex: 1, overflowY: shuffling ? 'hidden' : 'auto', WebkitOverflowScrolling: 'touch', display: 'flex', flexDirection: 'column', gap: '12px', paddingBottom: '2px' }}>
                    {!hasTeams ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {playersIn.map((player, i) => (
                                <div
                                    key={player.id}
                                    style={hurricaneStyle(i, playersIn.length)}
                                >
                                    <PlayerCardMini player={player} />
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', flex: 1 }}>
                            <div style={{
                                position: 'absolute',
                                top: '8px',
                                bottom: '8px',
                                left: '50%',
                                width: '1px',
                                transform: 'translateX(-0.5px)',
                                background: 'linear-gradient(to bottom, transparent 0%, var(--c-border) 12%, var(--c-border-strong) 50%, var(--c-border) 88%, transparent 100%)',
                                pointerEvents: 'none',
                                zIndex: 0,
                            }} />
                            {/* Team 1 */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', overflowY: 'auto', WebkitOverflowScrolling: 'touch', borderRadius: '12px' }}>
                                {displayTeam1.map((player, index) => (
                                    <div key={player.id} style={settleStyle(index, -1)}>
                                        <div
                                            ref={el => { if (el) cardRefs.current[player.id] = el; }}
                                            onPointerDown={(e) => handleDragPointerDown(e, player, index, 'team1')}
                                            onPointerMove={handleDragPointerMove}
                                            onPointerUp={handleDragPointerUp}
                                            onPointerCancel={handleDragPointerUp}
                                            style={{
                                                position: 'relative',
                                                borderRadius: '6px',
                                                ...(pressingId === player.id ? {
                                                    animation: 'card-charge 280ms ease-out forwards',
                                                } : {}),
                                                ...(draggingId === player.id ? {
                                                    animation: 'none',
                                                    zIndex: 100,
                                                    opacity: 0.88,
                                                    touchAction: 'none',
                                                    boxShadow: '0 6px 20px rgba(9,24,34,0.45)',
                                                    transform: 'scale(1.04)',
                                                } : getDragShiftStyle(index, 'team1')),
                                            }}
                                        >
                                            {renderTeamPlayerCard(player, index, 'team1', captain1?.id)}
                                        </div>
                                    </div>
                                ))}
                                {draggingId && dragTeamKey === 'team1' && dragTargetIdx >= displayTeam1.length && (
                                    <div style={{ height: '2px', background: 'var(--c-primary)', borderRadius: '1px', margin: '2px 8px 0' }} />
                                )}
                                {displayTeam1.length === 0 && (
                                    <p style={{ fontSize: '0.72rem', color: 'var(--c-text-muted)', textAlign: 'center', margin: '8px 0 6px' }}>
                                        {t('noPlayersYet')}
                                    </p>
                                )}
                            </div>

                            {/* Team 2 */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', overflowY: 'auto', WebkitOverflowScrolling: 'touch', borderRadius: '12px' }}>
                                {displayTeam2.map((player, index) => (
                                    <div key={player.id} style={settleStyle(index, 1)}>
                                        <div
                                            ref={el => { if (el) cardRefs.current[player.id] = el; }}
                                            onPointerDown={(e) => handleDragPointerDown(e, player, index, 'team2')}
                                            onPointerMove={handleDragPointerMove}
                                            onPointerUp={handleDragPointerUp}
                                            onPointerCancel={handleDragPointerUp}
                                            style={{
                                                position: 'relative',
                                                borderRadius: '6px',
                                                ...(pressingId === player.id ? {
                                                    animation: 'card-charge 280ms ease-out forwards',
                                                } : {}),
                                                ...(draggingId === player.id ? {
                                                    animation: 'none',
                                                    zIndex: 100,
                                                    opacity: 0.88,
                                                    touchAction: 'none',
                                                    boxShadow: '0 6px 20px rgba(9,24,34,0.45)',
                                                    transform: 'scale(1.04)',
                                                } : getDragShiftStyle(index, 'team2')),
                                            }}
                                        >
                                            {renderTeamPlayerCard(player, index, 'team2', captain2?.id)}
                                        </div>
                                    </div>
                                ))}
                                {draggingId && dragTeamKey === 'team2' && dragTargetIdx >= displayTeam2.length && (
                                    <div style={{ height: '2px', background: 'var(--c-primary)', borderRadius: '1px', margin: '2px 8px 0' }} />
                                )}
                                {displayTeam2.length === 0 && (
                                    <p style={{ fontSize: '0.72rem', color: 'var(--c-text-muted)', textAlign: 'center', margin: '8px 0 6px' }}>
                                        {t('noPlayersYet')}
                                    </p>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Injured section — full width below */}
                    {(game.injured?.length > 0) && (
                        <div style={{ gridColumn: '1 / -1' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '8px 0' }}>
                                <div style={{ flex: 1, height: '2px', background: 'linear-gradient(to right, #f59e0b, transparent)' }} />
                                <ShieldBan size={12} color="#f59e0b" strokeWidth={2.5} />
                                <span style={{ fontSize: '0.7rem', color: '#f59e0b', fontWeight: '600', letterSpacing: '0.5px' }}>{t('injured')}</span>
                                <ShieldBan size={12} color="#f59e0b" strokeWidth={2.5} />
                                <div style={{ flex: 1, height: '2px', background: 'linear-gradient(to left, #f59e0b, transparent)' }} />
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                {game.injured.map((player, index) => (
                                    <div key={player.id} style={{ flex: '1 1 calc(50% - 4px)' }}>
                                        {renderTeamPlayerCard(player, index, player.fromTeam || 'team1', undefined, true)}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Unassigned section — players confirmed after teams were created */}
                    {unassigned.length > 0 && (
                        <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '8px 0' }}>
                                <div style={{ flex: 1, height: '2px', background: 'linear-gradient(to right, var(--c-primary), transparent)' }} />
                                <span style={{ fontSize: '0.7rem', color: 'var(--c-primary)', fontWeight: '600', letterSpacing: '0.5px' }}>{t('unassigned')}</span>
                                <div style={{ flex: 1, height: '2px', background: 'linear-gradient(to left, var(--c-primary), transparent)' }} />
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                {unassigned.map(player => (
                                    <div key={player.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', borderRadius: '8px', background: 'var(--c-surface)', border: '1px solid var(--c-border)' }}>
                                        <span style={{ flex: 1, fontSize: '0.9rem', fontWeight: 600, color: 'var(--c-text)' }}>
                                            {player.firstName} {player.lastName}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => handleAddToTeam(player, 'team1')}
                                            style={{ padding: '5px 10px', borderRadius: 6, border: 'none', background: 'rgba(13,148,136,0.15)', color: '#0d9488', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
                                        >
                                            {team1Name.split("'")[0]}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleAddToTeam(player, 'team2')}
                                            style={{ padding: '5px 10px', borderRadius: 6, border: 'none', background: 'rgba(225,29,72,0.12)', color: '#e11d48', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
                                        >
                                            {team2Name.split("'")[0]}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {!hasTeams && (
                    <button
                        onClick={handleSquadUp}
                        disabled={!canSquadUp}
                        onPointerDown={() => setPressed(true)}
                        onPointerUp={() => setPressed(false)}
                        onPointerLeave={() => setPressed(false)}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '10px',
                            padding: '14px 24px',
                            fontSize: '1rem',
                            fontWeight: '700',
                            color: canSquadUp ? 'var(--c-on-primary)' : 'var(--c-text-muted)',
                            background: !canSquadUp
                                ? 'var(--c-surface-hover)'
                                : pressed
                                ? 'var(--c-primary-dark)'
                                : 'linear-gradient(135deg, var(--c-primary), var(--c-primary-dark))',
                            border: 'none',
                            borderRadius: '12px',
                            cursor: canSquadUp ? 'pointer' : 'not-allowed',
                            flexShrink: 0,
                            boxShadow: !canSquadUp
                                ? 'none'
                                : pressed
                                ? '0 1px 3px rgba(9,24,34,0.3)'
                                : '0 4px 12px rgba(9,24,34,0.35)',
                            textTransform: 'uppercase',
                            letterSpacing: '1.5px',
                            transform: pressed && canSquadUp ? 'scale(0.97)' : 'scale(1)',
                            transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                            opacity: canSquadUp ? 1 : 0.9,
                        }}
                    >
                        <Shuffle size={18} strokeWidth={2.5} />
                        {t('squadUp')}
                    </button>
                )}
            </div>
        </>
    );
};

export default TeamsPage;
