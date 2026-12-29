import { describe, it, expect } from 'vitest';
import { canManageGame, canRespondAs, canSwipePlayer, removeFromLineup } from './gameAttendance';

const p = (id) => ({ id, firstName: 'P', lastName: id });

describe('removeFromLineup', () => {
    it('returns null when the player is not in the lineup', () => {
        const game = { team1: [p('a')], team2: [p('b')], injured: [] };
        expect(removeFromLineup(game, 'zzz')).toBeNull();
    });

    it('returns null for bad input', () => {
        expect(removeFromLineup(null, 'a')).toBeNull();
        expect(removeFromLineup({}, null)).toBeNull();
        expect(removeFromLineup({ team1: 'nope' }, 'a')).toBeNull();
    });

    it('removes the player from team1/team2 and injured', () => {
        const game = {
            team1: [p('a'), p('b')],
            team2: [p('a'), p('c')],
            injured: [p('a'), p('d')],
        };
        expect(removeFromLineup(game, 'a')).toEqual({
            team1: [p('b')],
            team2: [p('c')],
            injured: [p('d')],
        });
    });

    it('only reports fields that actually changed', () => {
        const game = { team1: [p('a'), p('b')], team2: [p('c')] };
        expect(removeFromLineup(game, 'a')).toEqual({ team1: [p('b')] });
    });

    it('does not touch attendance lists or payments', () => {
        const game = {
            team1: [p('a')],
            playersIn: [p('a')],
            playersOut: [],
            payments: { a: true },
        };
        const updates = removeFromLineup(game, 'a');
        expect(updates).toEqual({ team1: [] });
        expect(updates.playersIn).toBeUndefined();
        expect(updates.payments).toBeUndefined();
    });
});

describe('canManageGame', () => {
    const group = { id: 'g1', adminId: 'owner', adminIds: ['owner', 'co'] };
    it.each(['owner', 'co'])('allows group admin %s', (uid) => {
        expect(canManageGame({ groupId: 'g1' }, group, uid)).toBe(true);
    });
    it('denies plain members, missing users and a stale creator field', () => {
        expect(canManageGame({ groupId: 'g1' }, group, 'member')).toBe(false);
        expect(canManageGame({ groupId: 'g1' }, group, undefined)).toBe(false);
        expect(canManageGame({ groupId: 'g1', adminId: 'member' }, group, 'member')).toBe(false);
    });
    it("ignores a different group's admins", () => {
        expect(canManageGame({ groupId: 'g2' }, group, 'owner')).toBe(false);
    });
});

describe('canSwipePlayer', () => {
    const me = { id: 'p-me', userId: 'uid-me' };
    const other = { id: 'p-other', userId: 'uid-other' };
    const myGuest = { id: 'g1', guest: true, addedBy: 'p-me' };
    const theirGuest = { id: 'g2', guest: true, addedBy: 'p-other' };
    const member = { isAdmin: false, uid: 'uid-me', myPlayerId: 'p-me' };

    it('lets group admins swipe anyone', () => {
        for (const p of [me, other, myGuest, theirGuest, { id: 'unlinked' }]) {
            expect(canSwipePlayer(p, { ...member, isAdmin: true })).toBe(true);
        }
    });
    it('lets members swipe only themselves and their own guests', () => {
        expect(canSwipePlayer(me, member)).toBe(true);
        expect(canSwipePlayer(myGuest, member)).toBe(true);
        expect(canSwipePlayer(other, member)).toBe(false);
        expect(canSwipePlayer(theirGuest, member)).toBe(false);
        expect(canSwipePlayer({ id: 'unlinked' }, member)).toBe(false);
    });
    it('matches the own row by auth uid even without a roster player id', () => {
        expect(canSwipePlayer(me, { isAdmin: false, uid: 'uid-me', myPlayerId: null })).toBe(true);
        expect(canSwipePlayer(myGuest, { isAdmin: false, uid: 'uid-me', myPlayerId: null })).toBe(false);
    });
});

describe('canRespondAs', () => {
    const linked = { id: 'p-rui', userId: 'uid-rui' };
    const other = { id: 'p-tiago', userId: 'uid-tiago' };
    const unlinked = { id: 'p-new' };

    it('lets group admins answer for anyone', () => {
        for (const p of [linked, other, unlinked]) {
            expect(canRespondAs(p, { isAdmin: true, uid: 'uid-admin', linkedPlayerId: null })).toBe(true);
        }
    });
    it('limits a linked user to their own player', () => {
        const ctx = { isAdmin: false, uid: 'uid-rui', linkedPlayerId: 'p-rui' };
        expect(canRespondAs(linked, ctx)).toBe(true);
        expect(canRespondAs(other, ctx)).toBe(false);
        expect(canRespondAs(unlinked, ctx)).toBe(false);
    });
    it('limits an unlinked user to players without an account', () => {
        const ctx = { isAdmin: false, uid: 'uid-guest', linkedPlayerId: null };
        expect(canRespondAs(unlinked, ctx)).toBe(true);
        expect(canRespondAs(linked, ctx)).toBe(false);
        expect(canRespondAs(other, ctx)).toBe(false);
    });
    it('rejects a missing player', () => {
        expect(canRespondAs(undefined, { isAdmin: true })).toBe(false);
    });
});
