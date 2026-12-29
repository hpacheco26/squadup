import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { getTestEnv } from './helpers';

let testDb;
vi.mock('../../src/config/firebase', () => ({ get db() { return testDb; } }));

let env;
let GameService;
let SeasonService;
let GroupService;

const players = [
    { id: 'a', userId: 'admin-uid', firstName: 'Alex', rank: 2, stats: { wins: 2, draws: 1, losses: 0 } },
    { id: 'b', userId: 'member-uid', firstName: 'Jo', rank: 1, stats: { wins: 1, draws: 1, losses: 1 } },
];

beforeAll(async () => {
    env = await getTestEnv();
    testDb = env.authenticatedContext('admin-uid').firestore();
    GameService = (await import('../../src/api/gameService')).default;
    SeasonService = (await import('../../src/api/seasonService')).default;
    GroupService = (await import('../../src/api/groupService')).default;
});
afterAll(async () => { if (env) await env.cleanup(); });
beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, 'config/allowedCreators'), { uids: ['admin-uid'] });
        await setDoc(doc(db, 'groups/g1'), {
            id: 'g1', adminId: 'admin-uid', adminIds: ['admin-uid'], name: 'Squad',
            seasonNumber: 0, seasonGamesPlayed: 4, gamesPerSeason: 5, seasonStartedAt: 100,
            players, playerIds: ['a', 'b'], memberUserIds: ['admin-uid', 'member-uid'],
        });
        await setDoc(doc(db, 'games/game1'), {
            groupId: 'g1', status: 'confirmed', team1: [players[0]], team2: [players[1]],
            recurrence: 'weekly', date: '2026-10-16', time: '21:45', price: 10,
        });
    });
});

describe('season completion transactions', () => {
    it('saves a non-final draw without archiving or resetting ranks', async () => {
        await updateDoc(doc(testDb, 'groups/g1'), { seasonGamesPlayed: 0 });
        await GameService.completeGame('g1', 'game1', { team1Goals: 1, team2Goals: 1 }, 'admin-uid');
        const group = (await getDoc(doc(testDb, 'groups/g1'))).data();
        expect(group).toMatchObject({ seasonNumber: 0, seasonGamesPlayed: 1 });
        expect(group.players.map(p => p.rank)).toEqual([2, 1]);
        expect(group.players.every(p => p.stats.draws === 2)).toBe(true);
        expect((await getDoc(doc(testDb, 'groups/g1/seasons/season-0'))).exists()).toBe(false);
    });

    it('saves a final result before archiving and resetting', async () => {
        await GameService.completeGame('g1', 'game1', { team1Goals: 2, team2Goals: 1 }, 'admin-uid');
        const group = (await getDoc(doc(testDb, 'groups/g1'))).data();
        expect(group).toMatchObject({ seasonNumber: 1, seasonGamesPlayed: 0 });
        const archive = (await getDoc(doc(testDb, 'groups/g1/seasons/season-0'))).data();
        expect(archive.standings[0]).toMatchObject({ id: 'a', rank: 3, wins: 3 });
    });

    it('commits one final result, archive, debt and next game under concurrent completion', async () => {
        const score = { team1Goals: 2, team2Goals: 1 };
        const results = await Promise.all([
            GameService.completeGame('g1', 'game1', score, 'admin-uid'),
            GameService.completeGame('g1', 'game1', score, 'admin-uid'),
        ]);
        expect(results.filter(r => r.alreadyCompleted)).toHaveLength(1);
        const group = (await getDoc(doc(testDb, 'groups/g1'))).data();
        const archive = (await getDoc(doc(testDb, 'groups/g1/seasons/season-0'))).data();
        expect(group).toMatchObject({ seasonNumber: 1, seasonGamesPlayed: 0, liveGameId: null });
        expect(group.players.every(p => p.rank === 0 && p.stats.wins === 0)).toBe(true);
        expect(archive.standings[0]).toMatchObject({ id: 'a', rank: 3, wins: 3 });
        expect(archive.gamesPlayed).toBe(5);
        expect((await getDoc(doc(testDb, 'games/game1'))).exists()).toBe(false);
        const games = await getDocs(query(collection(testDb, 'games'), where('groupId', '==', 'g1')));
        expect(games.size).toBe(1);
        expect(games.docs[0].id).toBe(group.activeGameId);
        expect((await getDocs(query(collection(testDb, 'gameDebts'), where('groupId', '==', 'g1')))).size).toBe(1);
        await GameService.completeGame('g1', 'game1', score, 'admin-uid');
        expect((await getDocs(query(collection(testDb, 'games'), where('groupId', '==', 'g1')))).size).toBe(1);
    });

    it('does not delete the fixture or change ranks on a failed result', async () => {
        await expect(GameService.completeGame('g1', 'game1', { team1Goals: -1, team2Goals: 0 }, 'admin-uid')).rejects.toThrow();
        expect((await getDoc(doc(testDb, 'games/game1'))).exists()).toBe(true);
        expect((await getDoc(doc(testDb, 'groups/g1'))).data().seasonGamesPlayed).toBe(4);
        expect((await getDocs(query(collection(testDb, 'gameDebts'), where('groupId', '==', 'g1')))).empty).toBe(true);
    });

    it('allows manual ending with a planned fixture and preserves it unchanged', async () => {
        const before = (await getDoc(doc(testDb, 'games/game1'))).data();
        await SeasonService.endSeason('g1', 'admin-uid', 0);
        expect((await getDoc(doc(testDb, 'games/game1'))).data()).toEqual(before);
    });

    it('ignores a leftover live flag when ending the season', async () => {
        await updateDoc(doc(testDb, 'groups/g1'), { liveGameId: 'game1' });
        await expect(SeasonService.endSeason('g1', 'admin-uid', 0)).resolves.toMatchObject({ seasonNumber: 1 });
    });

    it('rejects a stale repeated manual-end request', async () => {
        const results = await Promise.allSettled([
            SeasonService.endSeason('g1', 'admin-uid', 0),
            SeasonService.endSeason('g1', 'admin-uid', 0),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect((await getDoc(doc(testDb, 'groups/g1'))).data().seasonNumber).toBe(1);
    });

    it('new groups start at Season 1 with a 48-game target', async () => {
        const group = await GroupService.createGroup({
            name: 'New Squad', adminId: 'admin-uid', adminIds: ['admin-uid'], players: [],
        });

        expect(group).toMatchObject({ seasonNumber: 1, gamesPerSeason: 48, seasonGamesPlayed: 0 });
        expect(group.seasonStartedAt).toBeGreaterThan(0);
    });

    it('rejects invalid targets and targets already reached', async () => {
        for (const gamesPerSeason of [null, 4, 201, 5.5]) {
            await expect(GroupService.updateGroup('g1', { gamesPerSeason })).rejects.toThrow('INVALID_SEASON_TARGET');
        }
        await updateDoc(doc(testDb, 'groups/g1'), { seasonGamesPlayed: 5 });
        await expect(GroupService.updateGroup('g1', { gamesPerSeason: 5 })).rejects.toThrow('INVALID_SEASON_TARGET');
    });

    it('serializes concurrent fixture creation', async () => {
        await GameService.deleteGame('game1');
        const game = { groupId: 'g1', status: 'open' };
        const results = await Promise.allSettled([GameService.createGame(game), GameService.createGame(game)]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect((await getDocs(query(collection(testDb, 'games'), where('groupId', '==', 'g1')))).size).toBe(1);
    });
});

describe('cancelling games', () => {
    const groupDoc = async () => (await getDoc(doc(testDb, 'groups/g1'))).data();
    const exists = async path => (await getDoc(doc(testDb, path))).exists();

    it.each([
        ['no live flag', {}],
        ['this game flagged live', { liveGameId: 'game1' }],
        ['another game flagged live', { liveGameId: 'gone' }],
    ])('skips one weekly fixture with %s', async (_, fields) => {
        await updateDoc(doc(testDb, 'groups/g1'), fields);
        const before = await groupDoc();
        const result = await GameService.skipGame('g1', 'game1', 'admin-uid');
        expect(await groupDoc()).toEqual({ ...before, activeGameId: result.nextGameId, liveGameId: null });
        expect(await exists('games/game1')).toBe(false);
        expect((await getDoc(doc(testDb, 'games', result.nextGameId))).data()).toMatchObject({ date: '2026-10-23', recurrence: 'weekly' });
        expect((await getDocs(query(collection(testDb, 'gameDebts'), where('groupId', '==', 'g1')))).empty).toBe(true);
    });

    it('skips a monthly fixture, and the next one can be skipped too', async () => {
        await updateDoc(doc(testDb, 'games/game1'), { recurrence: 'monthly' });
        const first = await GameService.skipGame('g1', 'game1', 'admin-uid');
        const second = await GameService.skipGame('g1', first.nextGameId, 'admin-uid');
        expect(second.nextGame.date).toBe('2026-12-16');
        expect((await getDocs(query(collection(testDb, 'games'), where('groupId', '==', 'g1')))).size).toBe(1);
    });

    it('opens a single next fixture when two admins skip at once', async () => {
        await Promise.allSettled([1, 2].map(() => GameService.skipGame('g1', 'game1', 'admin-uid')));
        expect((await getDocs(query(collection(testDb, 'games'), where('groupId', '==', 'g1')))).size).toBe(1);
        expect(await GameService.skipGame('g1', 'game1', 'admin-uid')).toMatchObject({ alreadySkipped: true });
    });

    it('applies only one of a simultaneous finish and skip', async () => {
        const results = await Promise.allSettled([
            GameService.completeGame('g1', 'game1', { team1Goals: 1, team2Goals: 0 }, 'admin-uid'),
            GameService.skipGame('g1', 'game1', 'admin-uid'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect((await getDocs(query(collection(testDb, 'games'), where('groupId', '==', 'g1')))).size).toBe(1);
        expect(await exists('groups/g1/completedGames/game1')).not.toBe(await exists('groups/g1/skippedGames/game1'));
    });

    it('cannot finish a game that was cancelled meanwhile', async () => {
        await GameService.skipGame('g1', 'game1', 'admin-uid');
        await expect(GameService.completeGame('g1', 'game1', { team1Goals: 1, team2Goals: 0 }, 'admin-uid')).rejects.toThrow('GAME_NOT_FOUND');
        expect((await groupDoc()).seasonGamesPlayed).toBe(4);
    });

    it('refuses to skip a one-off game, or for a non-admin', async () => {
        await expect(GameService.skipGame('g1', 'game1', 'member-uid')).rejects.toThrow('ADMIN_REQUIRED');
        await updateDoc(doc(testDb, 'games/game1'), { recurrence: 'none' });
        await expect(GameService.skipGame('g1', 'game1', 'admin-uid')).rejects.toThrow('GAME_NOT_RECURRING');
        expect(await exists('games/game1')).toBe(true);
    });

    it('ends the series and clears a leftover live flag', async () => {
        await updateDoc(doc(testDb, 'groups/g1'), { liveGameId: 'game1', activeGameId: 'game1' });
        await GameService.deleteGame('game1');
        expect(await groupDoc()).toMatchObject({ liveGameId: null, activeGameId: null });
        expect((await getDocs(query(collection(testDb, 'games'), where('groupId', '==', 'g1')))).empty).toBe(true);
    });

    it('finishes a game even if another game is still flagged live', async () => {
        await updateDoc(doc(testDb, 'groups/g1'), { liveGameId: 'gone', seasonGamesPlayed: 0 });
        await GameService.completeGame('g1', 'game1', { team1Goals: 1, team2Goals: 0 }, 'admin-uid');
        expect(await groupDoc()).toMatchObject({ seasonGamesPlayed: 1, liveGameId: null });
    });
});

describe('groups that are still being saved', () => {
    it('reports a new group only once its games and seasons can be read', async () => {
        let unsub;
        try {
            let ready;
            const listening = new Promise(resolve => { ready = resolve; });
            const reads = new Promise((resolve, reject) => {
                unsub = GroupService.subscribeToGroupsByUser('admin-uid', groups => {
                    ready();
                    const created = groups.find(g => g.name === 'New Squad');
                    if (!created) return;
                    Promise.all([SeasonService.getSeason(created.id, 0), GameService.getGamesByGroup(created.id)]).then(resolve, reject);
                });
            });
            await listening;
            const creating = GroupService.createGroup({
                name: 'New Squad', adminId: 'admin-uid', adminIds: ['admin-uid'], players: [players[0]],
            });
            expect(await reads).toEqual([null, []]);
            await creating;
        } finally {
            unsub?.();
        }
    });
});
