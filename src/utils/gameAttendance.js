// Pure, framework-free helpers for game attendance changes.
// No Firebase imports here so the logic stays unit-testable.

const LINEUP_FIELDS = ['team1', 'team2', 'injured'];

/**
 * Remove a player from a game's lineup (teams + injured list).
 *
 * Needed when a player marks themselves OUT after teams were drawn: attendance
 * lists move them to playersOut, but the completion math (ranks, stats) and the
 * debt split are computed from team1/team2/injured — leaving them in a team
 * would charge and rate someone who is no longer playing.
 *
 * @param {object} game game document data
 * @param {string} playerId roster id of the player leaving the lineup
 * @returns {object|null} the changed lineup fields (whole-array replacements,
 *   safe for updateDoc), or null when the player is not in the lineup
 */
export function removeFromLineup(game, playerId) {
    if (!game || !playerId) return null;
    const updates = {};
    for (const field of LINEUP_FIELDS) {
        const list = game[field];
        if (!Array.isArray(list)) continue;
        const next = list.filter(entry => entry?.id !== playerId);
        if (next.length !== list.length) updates[field] = next;
    }
    return Object.keys(updates).length ? updates : null;
}

/** Whether `uid` may manage a fixture: any admin of the fixture's group. */
export function canManageGame(game, group, uid) {
    if (!uid || !game || !group || group.id !== game.groupId) return false;
    return group.adminId === uid || !!group.adminIds?.includes(uid);
}

/**
 * Whether the signed-in user may swipe `player` in the attendance lists:
 * group admins may move anyone; everyone else only themselves and the
 * guests they added.
 */
export function canSwipePlayer(player, { isAdmin, uid, myPlayerId }) {
    if (isAdmin) return true;
    if (!player) return false;
    if (uid && player.userId === uid) return true;
    if (!myPlayerId) return false;
    return player.id === myPlayerId || (!!player.guest && player.addedBy === myPlayerId);
}

/**
 * Whether the signed-in user may answer a game invite link as `player`.
 * Group admins may answer for anyone; a user already linked to a player in
 * the group only as that player; anyone else only as a player who has no
 * account yet.
 */
export function canRespondAs(player, { isAdmin, uid, linkedPlayerId }) {
    if (!player) return false;
    if (isAdmin) return true;
    if (linkedPlayerId) return player.id === linkedPlayerId;
    if (uid && player.userId === uid) return true;
    return !player.userId;
}
