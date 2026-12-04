import { describe, expect, it } from 'vitest';
import { buildNotification, NOTIFICATION_TTL_DAYS, routeForPush } from './notifications';

describe('buildNotification', () => {
    it('expires the doc after the TTL window', () => {
        const now = Date.UTC(2026, 11, 4, 12);
        const notif = buildNotification({ type: 'player_in', groupId: 'g1', recipientIds: ['u1'] }, now);
        expect(notif.expireAt.getTime() - now).toBe(NOTIFICATION_TTL_DAYS * 24 * 60 * 60 * 1000);
    });
    it('fills defaults for optional fields', () => {
        expect(buildNotification({ type: 'game_created', groupId: 'g1' }, 0)).toMatchObject({
            gameId: null, senderName: 'Someone', senderId: null, recipientIds: [], data: {},
        });
    });
    it('keeps the given payload', () => {
        const notif = buildNotification({
            type: 'game_skipped', groupId: 'g1', gameId: 'next', senderName: 'Rui', senderId: 'u2',
            recipientIds: ['u1'], data: { gameDate: '2026-12-10' },
        }, 0);
        expect(notif).toMatchObject({ type: 'game_skipped', gameId: 'next', senderId: 'u2', data: { gameDate: '2026-12-10' } });
    });
});

describe('routeForPush', () => {
    it('opens the pregame screen of the game in the push', () => {
        expect(routeForPush({ gameId: 'abc' })).toBe('/pregame/abc');
    });
    it('returns null without a game', () => {
        expect(routeForPush({ gameId: '' })).toBeNull();
        expect(routeForPush(undefined)).toBeNull();
    });
});
