import React, { useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import useGroupStore from '../store/groupStore';
import useGameStore from '../store/gameStore';
import useAuthStore from '../store/authStore';
import useLanguageStore from '../store/languageStore';
import { Loader, Button } from 'react-bulma-components';
import AppHeaderBar from '../components/bars/AppHeaderBar';
import { FiSettings } from 'react-icons/fi';
import RankIcon from '../components/RankIcon';
import RankTierList from '../components/RankTierList';
import SeasonBanner from '../components/SeasonBanner';
import StatHighlights from '../components/cards/StatHighlights';
import theme from '../theme';
import { buildLeaderboard } from '../utils/seasons';

import { Trophy, Swords, Minus } from 'lucide-react';

const positionColors = ['#d4a817', '#a0a0a0', '#cd7f32'];

function GroupPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { group, subscribeToGroup } = useGroupStore();
    const { games, subscribeToGamesByGroup } = useGameStore();
    const { user } = useAuthStore();
    const { t } = useLanguageStore();

    const isAdmin = group && user && (group.adminIds?.includes(user.uid) || group.adminId === user.uid);

    useEffect(() => {
        console.log('[GroupPage] useEffect subscribe, id:', id);
        const unsubGroup = subscribeToGroup(id);
        subscribeToGamesByGroup(id);
        return () => { unsubGroup(); };
    }, [id, subscribeToGroup, subscribeToGamesByGroup]);

    console.log('[GroupPage] render, games:', games.map(g => ({ id: g.id, status: g.status })));

    // Players with at least one game this season, best first
    const sortedPlayers = buildLeaderboard(group?.players);

    if (!group || group.id !== id) return <Loader />;

    return (
        <>
            <AppHeaderBar rightIcon={FiSettings} onRightClick={() => navigate(`/groups/${group.id}/settings`)} />
            <div style={{
                maxHeight: "100vh",
                overflowY: "auto",
                padding: "20px 16px 32px",
                maxWidth: "720px",
                margin: "0 auto",
                width: "100%",
            }}>
                {/* Rank Tier List */}
                <div style={{ marginBottom: '16px' }}>
                    <RankTierList />
                </div>

                {/* Season line + history */}
                <SeasonBanner group={group} />

                {/* Stat highlights */}
                <StatHighlights players={group?.players || []} t={t} />

                {/* Player Leaderboard */}
                {(group?.players || []).length > 0 && (
                    <div style={{ marginBottom: '24px' }}>
                        <p style={{ fontSize: '0.8rem', color: 'var(--c-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: '600', textAlign: 'center', marginBottom: '16px' }}>
                            {t('leaderboard')}
                        </p>

                        {sortedPlayers.length === 0 ? (
                            <p style={leaderboardEmptyStyle}>{t('leaderboardEmpty')}</p>
                        ) : (<>

                        {/* Header row */}
                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: '28px 1fr 28px repeat(3, 32px) 44px',
                            alignItems: 'center',
                            padding: '0 12px 8px',
                            fontSize: '0.6rem',
                            color: 'var(--c-text-muted)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.5px',
                            fontWeight: '600',
                        }}>
                            <span>#</span>
                            <span>{t('player')}</span>
                            <span></span>
                            <span style={{ textAlign: 'center' }}><Trophy size={10} color="#16a34a" /></span>
                            <span style={{ textAlign: 'center' }}><Minus size={10} color="var(--c-text-muted)" /></span>
                            <span style={{ textAlign: 'center' }}><Swords size={10} color="#ef4444" /></span>
                            <span style={{ textAlign: 'center', fontSize: '0.55rem' }}>Win%</span>
                        </div>

                        {/* Player rows */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {sortedPlayers.map((player, index) => {
                                const isTop3 = index < 3;
                                const winRate = player.totalGames > 0 ? Math.round((player.wins / player.totalGames) * 100) : 0;
                                return (
                                    <div
                                        key={player.id}
                                        style={{
                                            display: 'grid',
                                            gridTemplateColumns: '28px 1fr 28px repeat(3, 32px) 44px',
                                            alignItems: 'center',
                                            background: `linear-gradient(${theme.rank[player.rank] || theme.rankDefault}55, ${theme.rank[player.rank] || theme.rankDefault}55), var(--c-surface)`,
                                            borderRadius: '10px',
                                            padding: '10px 12px',
                                            boxShadow: isTop3
                                                ? '0 2px 8px rgba(0,0,0,0.06)'
                                                : '0 1px 3px rgba(0,0,0,0.03)',
                                            border: isTop3 ? `1px solid ${positionColors[index]}30` : '1px solid var(--c-border)',
                                        }}
                                    >
                                        {/* Position */}
                                        <span style={{
                                            fontSize: '0.75rem',
                                            fontWeight: '700',
                                            color: isTop3 ? positionColors[index] : 'var(--c-text-muted)',
                                            width: '22px',
                                            height: '22px',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            borderRadius: '50%',
                                            background: isTop3 ? `${positionColors[index]}18` : 'transparent',
                                        }}>
                                            {index + 1}
                                        </span>

                                        {/* Name */}
                                        <span style={{
                                            fontSize: '0.85rem',
                                            fontWeight: isTop3 ? '600' : '500',
                                            color: 'var(--c-text)',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                        }}>
                                            {player.firstName} {player.lastName?.[0] ? `${player.lastName[0]}.` : ''}
                                        </span>

                                        {/* Rank icon */}
                                        <RankIcon rank={player.rank || 0} size={22} />

                                        {/* Stats */}
                                        <span style={{ textAlign: 'center', fontSize: '0.8rem', fontWeight: '600', color: 'var(--c-success)' }}>{player.wins}</span>
                                        <span style={{ textAlign: 'center', fontSize: '0.8rem', fontWeight: '500', color: 'var(--c-text-muted)' }}>{player.draws}</span>
                                        <span style={{ textAlign: 'center', fontSize: '0.8rem', fontWeight: '500', color: 'var(--c-danger)' }}>{player.losses}</span>
                                        <span style={{
                                            textAlign: 'center', fontSize: '0.75rem', fontWeight: '600',
                                            color: winRate >= 50 ? 'var(--c-success)' : winRate > 0 ? 'var(--c-text-secondary)' : 'var(--c-text-muted)',
                                        }}>
                                            {player.totalGames > 0 ? `${winRate}%` : '-'}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                        </>)}
                    </div>
                )}
            </div>
        </>
    );
}

const leaderboardEmptyStyle = {
    textAlign: 'center', fontSize: '0.85rem', color: 'var(--c-text-muted)', margin: 0,
};

export default GroupPage;
