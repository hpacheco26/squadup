import { describe, expect, it } from 'vitest';
import { buildGameCompletion, buildGameDebt, buildGameSkip, buildNextGame, isGameDue, nextRecurringDate } from './gameCompletion';

const makeGroup = () => ({
    id: 'g1', adminId: 'admin', seasonNumber: 0, seasonGamesPlayed: 0, gamesPerSeason: 5,
    players: [
        { id: 'a', userId: 'admin', rank: 2, stats: { wins: 1, draws: 0, losses: 0, other: 9 } },
        { id: 'b', rank: 2 },
    ],
});
const makeGame = () => ({
    groupId: 'g1', team1: [{ id: 'a' }], team2: [{ id: 'b' }],
    date: '2026-10-16', time: '21:45', recurrence: 'weekly', price: 10,
    playersPerTeam: 4, subMode: 'manual',
});

describe('game completion', () => {
    it('applies only participating players and counts a completed game once', () => {
        const group = makeGroup();
        group.players.push({ id: 'absent', rank: 4 });
        const result = buildGameCompletion(group, makeGame(), { team1Goals: 2, team2Goals: 1 }, 1000);
        expect(result.groupFields.seasonGamesPlayed).toBe(1);
        expect(result.groupFields.players[0]).toMatchObject({ rank: 3, stats: { wins: 2, other: 9 } });
        expect(result.groupFields.players[1]).toMatchObject({ rank: 1, stats: { losses: 1 } });
        expect(result.groupFields.players[2]).toEqual(group.players[2]);
        expect(group.players[0].rank).toBe(2);
    });
    it('counts draws without moving ranks', () => {
        const result = buildGameCompletion(makeGroup(), makeGame(), { team1Goals: 1, team2Goals: 1 });
        expect(result.groupFields.players.map(p => p.rank)).toEqual([2, 2]);
        expect(result.groupFields.players.every(p => p.stats.draws === 1)).toBe(true);
        expect(result.groupFields.seasonGamesPlayed).toBe(1);
    });
    it('archives final-game results before resetting, preserving unrelated stats', () => {
        const group = { ...makeGroup(), seasonGamesPlayed: 4 };
        const result = buildGameCompletion(group, makeGame(), { team1Goals: 2, team2Goals: 1 }, 1000);
        expect(result.archive).toMatchObject({ number: 0, gamesPlayed: 5 });
        expect(result.archive.standings[0]).toMatchObject({ id: 'a', rank: 3, wins: 2 });
        expect(result.groupFields).toMatchObject({ seasonNumber: 1, seasonGamesPlayed: 0, seasonStartedAt: 1000 });
        expect(result.groupFields.players[0]).toMatchObject({ rank: 0, stats: { wins: 0, draws: 0, losses: 0, other: 9 } });
    });
    it('keeps payment calculations and recurrence settings in the completion payload', () => {
        const result = buildGameCompletion(makeGroup(), makeGame(), { team1Goals: 2, team2Goals: 1 });
        expect(result.debt.debts).toEqual({
            a: { name: '', amount: 5, paid: false },
            b: { name: '', amount: 5, paid: false },
        });
        expect(result.nextGame).toMatchObject({ date: '2026-10-23', time: '21:45', playersPerTeam: 4, subMode: 'manual', payments: {} });
    });
    it('rejects invalid scores and team duplicates rather than saving partial results', () => {
        expect(() => buildGameCompletion(makeGroup(), makeGame(), { team1Goals: -1, team2Goals: 0 })).toThrow('INVALID_GAME_SCORE');
        expect(() => buildGameCompletion(makeGroup(), { ...makeGame(), team2: [{ id: 'a' }] }, { team1Goals: 1, team2Goals: 0 })).toThrow('INVALID_GAME_TEAMS');
    });
    it('explains which lineup rule failed', () => {
        const reasonFor = game => {
            try { buildGameCompletion(makeGroup(), game, { team1Goals: 1, team2Goals: 0 }); } catch (e) { return e.reason; }
            return null;
        };
        expect(reasonFor({ ...makeGame(), team2: [] })).toEqual({ type: 'emptyTeam', teams: ['team2'] });
        expect(reasonFor({ ...makeGame(), team1: [{ firstName: 'X' }] })).toEqual({ type: 'missingId' });
        expect(reasonFor({ ...makeGame(), team2: [{ id: 'b' }, { id: 'a', firstName: 'Al' }] }))
            .toEqual({ type: 'duplicate', players: [{ id: 'a', firstName: 'Al' }] });
        expect(reasonFor({ ...makeGame(), team1: [{ id: 'a' }, { id: 'a' }] }))
            .toEqual({ type: 'duplicate', players: [{ id: 'a', firstName: '' }] });
    });
    it('does not create a recurring fixture when disabled', () => {
        expect(buildNextGame(makeGroup(), { ...makeGame(), recurrence: 'none' })).toBeNull();
    });
});

describe('splitting the cost to the cent', () => {
    const people = (count) => Array.from({ length: count }, (_, i) => ({ id: `p${i}`, firstName: `P${i}` }));
    const amounts = (game) => Object.values(buildGameDebt(makeGroup(), game).debts).map(d => d.amount);
    const cents = (list) => list.reduce((sum, amount) => sum + Math.round(amount * 100), 0);

    it.each([[40, 3], [50, 12], [50, 11], [45, 14], [33.35, 10], [0.1, 3], [40, 4]])('€%d between %i players adds up exactly', (price, count) => {
        const shares = amounts({ ...makeGame(), price, team1: people(count), team2: [] });
        expect(cents(shares)).toBe(Math.round(price * 100));
        expect(Math.round((Math.max(...shares) - Math.min(...shares)) * 100)).toBeLessThanOrEqual(1);
    });

    it('charges guests to whoever brought them and still adds up', () => {
        const [a, b] = people(2);
        const guests = [{ id: 'x', guest: true, addedBy: 'p0' }];
        const { debts } = buildGameDebt(makeGroup(), { ...makeGame(), price: 40, team1: [a, b], team2: guests });
        expect(debts).toMatchObject({ p0: { amount: 26.67 }, p1: { amount: 13.33 } });
    });

    it('does not move a prepaid share onto the others', () => {
        const game = { ...makeGame(), price: 40, team1: people(3), team2: [], payments: { p0: true } };
        expect(amounts(game)).toEqual([13.33, 13.33]);
    });

    it('charges everyone the same fixed fee', () => {
        expect(amounts({ ...makeGame(), priceMode: 'perPlayer', pricePerPlayer: 3.35, team1: people(3), team2: [] })).toEqual([3.35, 3.35, 3.35]);
    });
});

describe('per-player pricing and savings', () => {
    const perPlayerGame = () => ({
        ...makeGame(), priceMode: 'perPlayer', price: 50, pricePerPlayer: 6,
        injured: [{ id: 'c', firstName: 'Cy' }],
    });

    it('charges the fixed fee to everyone who played, treasury included', () => {
        const group = makeGroup();
        group.players.push({ id: 'c', rank: 0 });
        group.treasuryPlayerId = 'a';
        const result = buildGameCompletion(group, perPlayerGame(), { team1Goals: 2, team2Goals: 1 });
        expect(result.debt.priceMode).toBe('perPlayer');
        expect(result.debt.perPlayerCost).toBe(6);
        expect(result.debt.debts).toEqual({
            a: { name: '', amount: 6, paid: false },
            b: { name: '', amount: 6, paid: false },
            c: { name: 'Cy', amount: 6, paid: false },
        });
    });

    it('books the field cost as a fund expense at completion (cash basis)', () => {
        const group = { ...makeGroup(), savingsBalance: 20 };
        group.players.push({ id: 'c', rank: 0 });
        const result = buildGameCompletion(group, perPlayerGame(), { team1Goals: 2, team2Goals: 1 }, 1000);
        // income is booked later, per debt payment — completion only spends
        expect(result.savings).toMatchObject({ delta: -50, balanceAfter: -30 });
    });

    it('books nothing for split-priced games, and charges the treasury like anyone else', () => {
        const splitResult = buildGameCompletion(makeGroup(), makeGame(), { team1Goals: 2, team2Goals: 1 });
        expect(splitResult.savings).toBeNull();
        // Only the treasury and their guest take part — they owe both fees, and
        // the fund still books the field cost.
        const group = makeGroup();
        group.treasuryPlayerId = 'a';
        const treasuryOnly = buildGameCompletion(
            group,
            { ...perPlayerGame(), injured: [], team2: [{ id: 'g1', guest: true, addedBy: 'a', firstName: 'G' }] },
            { team1Goals: 1, team2Goals: 0 },
        );
        expect(treasuryOnly.debt.debts).toEqual({ a: { name: '', amount: 12, paid: false } });
        expect(treasuryOnly.savings).toMatchObject({ delta: -50, balanceAfter: -50 });
    });

    it('books no expense when the game cost is zero', () => {
        const result = buildGameCompletion(
            makeGroup(), { ...perPlayerGame(), price: 0 }, { team1Goals: 2, team2Goals: 1 },
        );
        expect(result.debt.debts).toEqual({
            a: { name: '', amount: 6, paid: false },
            b: { name: '', amount: 6, paid: false },
            c: { name: 'Cy', amount: 6, paid: false },
        });
        expect(result.savings).toBeNull();
    });

    it('carries the pricing mode and fee into the next recurring fixture', () => {
        const result = buildGameCompletion(makeGroup(), perPlayerGame(), { team1Goals: 2, team2Goals: 1 });
        expect(result.nextGame).toMatchObject({ priceMode: 'perPlayer', pricePerPlayer: 6, price: 50 });
    });
});

describe('skipping one fixture of a recurring series', () => {
    it('opens the next weekly fixture one week after the skipped game', () => {
        const { nextGame } = buildGameSkip(makeGroup(), makeGame());
        expect(nextGame).toMatchObject({
            status: 'open', date: '2026-10-23', time: '21:45', recurrence: 'weekly',
            price: 10, playersIn: [], playersOut: [], team1: [], team2: [], groupId: 'g1',
        });
        expect(nextGame.playersInvited).toEqual(makeGroup().players);
    });
    it('opens the next monthly fixture one month after the skipped game', () => {
        const { nextGame } = buildGameSkip(makeGroup(), { ...makeGame(), recurrence: 'monthly' });
        expect(nextGame.date).toBe('2026-11-16');
    });
    it('carries prepayments over to the next fixture', () => {
        const game = { ...makeGame(), payments: { a: true, b: false } };
        expect(buildGameSkip(makeGroup(), game).nextGame.payments).toEqual({ a: true });
    });
    it('returns only the next fixture — no standings, debt or savings changes', () => {
        const game = { ...makeGame(), priceMode: 'perPlayer', pricePerPlayer: 5 };
        expect(Object.keys(buildGameSkip({ ...makeGroup(), savingsBalance: 50 }, game))).toEqual(['nextGame']);
    });
    it.each([undefined, 'none'])('refuses a non-recurring game (recurrence %s)', (recurrence) => {
        expect(() => buildGameSkip(makeGroup(), { ...makeGame(), recurrence })).toThrow('GAME_NOT_RECURRING');
    });
    it('computes the next recurring date from the game date', () => {
        expect(nextRecurringDate({ date: '2026-12-31', recurrence: 'weekly' })).toBe('2027-01-07');
        expect(nextRecurringDate({ date: '2026-12-31', recurrence: 'none' })).toBeNull();
    });
});

describe('isGameDue', () => {
    const now = new Date(2026, 9, 16, 0, 5);
    it.each([
        ['2026-10-15', true], ['2026-10-16', true], ['2026-10-17', false], [null, false],
    ])('date %s → %s', (date, due) => expect(isGameDue({ date }, now)).toBe(due));
    it('handles a missing game', () => expect(isGameDue(null, now)).toBe(false));
});
