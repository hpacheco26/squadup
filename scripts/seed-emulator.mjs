/**
 * Fills the LOCAL Firebase emulators with test users and groups. Never touches production:
 * hosts are fixed to 127.0.0.1 and the `demo-` project id has no real backend.
 *
 *   npm run emulators        # terminal 1
 *   npm run emulators:seed   # terminal 2 (wipes and re-creates the local data)
 *   npm run dev:local        # then log in with admin@test.local / password123
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';

export const PROJECT_ID = 'demo-squadup';
export const PASSWORD = 'password123';
const AUTH = 'http://127.0.0.1:9099';

const people = [
    ['admin', 'Ana', 3], ['coadmin', 'Bruno', 2], ['member', 'Carla', 1], [null, 'Duarte', 2],
];
const players = people.map(([uid, firstName, rank]) => ({
    id: `p-${firstName}`, firstName, lastName: 'Teste', rank,
    ...(uid ? { userId: uid, email: `${uid}@test.local` } : {}),
    stats: { wins: rank, draws: 0, losses: 0 },
}));

// Has an account but is in no group: use it to try game links and group invites.
const outsider = { id: 'p-Eva', firstName: 'Eva', lastName: 'Teste', userId: 'outsider', email: 'outsider@test.local' };

/** Local date (YYYY-MM-DD) `days` from today. */
export function dateIn(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export const openEnv = () => initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
});

/** One group with one scheduled game. Its game id is `<id>-game` and its invite code `<id>-invite`. */
export async function seedGroup(db, id, { name = id, group = {}, game = {} } = {}) {
    const gameId = `${id}-game`;
    await setDoc(doc(db, 'groups', id), {
        id, name, adminId: 'admin', adminIds: ['admin', 'coadmin'], players,
        playerIds: players.map(p => p.id), memberUserIds: ['admin', 'coadmin', 'member'],
        seasonNumber: 1, seasonGamesPlayed: 1, gamesPerSeason: 48, seasonStartedAt: Date.now(),
        savingsBalance: 0, activeGameId: gameId, inviteCode: `${id}-invite`, ...group,
    });
    await setDoc(doc(db, 'invites', `${id}-invite`), {
        code: `${id}-invite`, groupId: id, groupName: name, createdBy: 'admin', createdAt: new Date().toISOString(), active: true,
    });
    await setDoc(doc(db, 'games', gameId), {
        groupId: id, status: 'confirmed', date: dateIn(3), time: '21:45', location: 'Pavilhão',
        recurrence: 'weekly', price: 40, priceMode: 'split', pricePerPlayer: 0, payments: {},
        playersPerTeam: 5, minPlayers: 10, maxPlayers: 10, subTime: 5, subMode: 'auto',
        playersInvited: players, playersIn: players, playersOut: [],
        team1: [players[0], players[3]], team2: [players[1], players[2]], ...game,
    });
    return gameId;
}

export async function seedUsers(db) {
    await fetch(`${AUTH}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' });
    for (const p of [...players.filter(p => p.userId), outsider]) {
        const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
            body: JSON.stringify({ localId: p.userId, email: p.email, password: PASSWORD }),
        });
        if (!res.ok) throw new Error(`Auth emulator: ${await res.text()}`);
        await setDoc(doc(db, 'players', p.id), {
            id: p.id, userId: p.userId, email: p.email, firstName: p.firstName, lastName: p.lastName, isPro: true, groups: [],
        });
    }
    await setDoc(doc(db, 'config/allowedCreators'), { uids: ['admin'] });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const env = await openEnv();
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await seedUsers(db);
        await seedGroup(db, 'futsal', { name: 'Futsal 3ª (weekly)' });
        await seedGroup(db, 'monthly', { name: 'Monthly', game: { recurrence: 'monthly' } });
        await seedGroup(db, 'single', { name: 'One-off today', game: { recurrence: 'none', date: dateIn(0) } });
        await seedGroup(db, 'last-game', { name: 'Last game of season', group: { gamesPerSeason: 5, seasonGamesPlayed: 4 } });
    });
    await env.cleanup();
    console.log(`Local data ready. Log in as admin@, coadmin@, member@ or outsider@test.local (outsider is in no group) with "${PASSWORD}".`);
    process.exit(0);
}
