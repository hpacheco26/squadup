import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteField, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { asAdmin, asUser, getTestEnv } from './helpers';

let testDb;
vi.mock('../../src/config/firebase', () => ({ get db() { return testDb; } }));

let env;
let GroupService;
const ana = { id: 'a', userId: 'ana', firstName: 'Ana', rank: 1 };
const bia = { id: 'Bia.Dot-1', userId: 'bia', firstName: 'Bia', rank: 2 };
const rui = { id: 'r', userId: 'rui', firstName: 'Rui', rank: 3 };
const group = {
    name: 'Squad', adminId: 'ana', adminIds: ['ana'], players: [ana, bia, rui],
    playerIds: ['a', 'Bia.Dot-1', 'r'], memberUserIds: ['ana', 'bia', 'rui'],
    treasuryPlayerId: 'r', treasuryUserId: 'rui', treasuryPhone: '910000000', savingsBalance: 20,
};
const without = (p) => ({
    players: group.players.filter(x => x.id !== p.id),
    playerIds: group.playerIds.filter(id => id !== p.id),
    memberUserIds: group.memberUserIds.filter(uid => uid !== p.userId),
});
const noTreasury = { treasuryPlayerId: null, treasuryUserId: null, treasuryPhone: null };
const update = (uid, data) => updateDoc(doc(asUser(env, uid), 'groups/g1'), data);
const read = async (path) => {
    let data;
    await asAdmin(env, async (db) => { data = (await getDoc(doc(db, path))).data(); });
    return data;
};

beforeAll(async () => {
    env = await getTestEnv();
    testDb = asUser(env, 'bia');
    GroupService = (await import('../../src/api/groupService')).default;
});
afterAll(async () => { if (env) await env.cleanup(); });
beforeEach(async () => {
    await env.clearFirestore();
    await asAdmin(env, async (db) => {
        await setDoc(doc(db, 'groups/g1'), group);
        await setDoc(doc(db, 'games/next'), {
            groupId: 'g1', status: 'open', playersInvited: [rui], playersOut: [],
            playersIn: [ana, bia, { id: 'guest', guest: true, addedBy: bia.id }],
            team1: [ana], team2: [bia], injured: [],
        });
        await setDoc(doc(db, 'gameDebts/d1'), { groupId: 'g1', debts: {
            a: { name: 'Ana', amount: 5, paid: false }, [bia.id]: { name: 'Bia', amount: 5, paid: false },
        } });
        await setDoc(doc(db, 'gameDebts/d2'), { groupId: 'g1', debts: { [bia.id]: { name: 'Bia', amount: 7, paid: true } } });
    });
});

describe('leaving a group — rule', () => {
    it('lets a member take out exactly themselves', () => assertSucceeds(update('bia', without(bia))));
    it('denies removing someone else', async () => {
        await assertFails(update('bia', without(rui)));
        // Their own account id goes, but another person's row does.
        await assertFails(update('bia', { ...without(rui), memberUserIds: without(bia).memberUserIds }));
    });
    it('denies removing two people at once', () => assertFails(update('bia', {
        players: [ana], playerIds: ['a'], memberUserIds: ['ana'],
    })));
    it('denies changing another row, the name or the fund on the way out', async () => {
        await assertFails(update('bia', { ...without(bia), players: [{ ...ana, rank: 9 }, rui] }));
        await assertFails(update('bia', { ...without(bia), name: 'Gone' }));
        await assertFails(update('bia', { ...without(bia), savingsBalance: 0 }));
        await assertFails(update('bia', { ...without(bia), adminIds: [] }));
    });
    it('denies leftovers that no longer match the roster', async () => {
        await assertFails(update('bia', { ...without(bia), memberUserIds: group.memberUserIds }));
        await assertFails(update('bia', { ...without(bia), playerIds: group.playerIds }));
    });
    it('clears the treasury role only when the treasury leaves', async () => {
        await assertFails(update('bia', { ...without(bia), ...noTreasury }));
        await assertFails(update('bia', { ...without(bia), treasuryPhone: '999' }));
        await assertFails(update('rui', without(rui)));
        await assertSucceeds(update('rui', { ...without(rui), ...noTreasury }));
    });
    it('works in a group that never had a treasury', async () => {
        await asAdmin(env, (db) => updateDoc(doc(db, 'groups/g1'), {
            treasuryPlayerId: deleteField(), treasuryUserId: deleteField(), treasuryPhone: deleteField(),
        }));
        await assertSucceeds(update('bia', without(bia)));
    });
    it('denies outsiders', () => assertFails(update('stranger', without(bia))));
});

describe('GroupService.leaveGroup', () => {
    it('removes them from the group and open games but keeps the unpaid debt', async () => {
        await GroupService.leaveGroup('g1', 'bia');
        expect(await read('groups/g1')).toEqual({ ...group, ...without(bia) });
        const game = await read('games/next');
        expect(game.playersIn).toEqual([ana]);
        expect(game.team2).toEqual([]);
        expect((await read('gameDebts/d1')).debts).toEqual({
            a: { name: 'Ana', amount: 5, paid: false },
            [bia.id]: { name: 'Bia', amount: 5, paid: false, left: true },
        });
        expect((await read('gameDebts/d2')).debts[bia.id].left).toBeUndefined();
        await expect(GroupService.leaveGroup('g1', 'bia')).rejects.toThrow();
    });
});
