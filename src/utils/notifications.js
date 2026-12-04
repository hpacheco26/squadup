/** Days a notification doc is kept: pushes go out on create, so this is only a safety margin. */
export const NOTIFICATION_TTL_DAYS = 7;

/**
 * Build the `notifications/{id}` document for a push. The Cloud Function sends
 * the push when it is created; Firestore TTL deletes it after `expireAt`.
 * `createdAt` is added by the service (server timestamp).
 */
export function buildNotification({ type, groupId, gameId, senderName, senderId, recipientIds, data = {} }, now = Date.now()) {
    return {
        type,
        groupId,
        gameId: gameId || null,
        senderName: senderName || 'Someone',
        senderId: senderId || null,
        recipientIds: recipientIds || [],
        data,
        expireAt: new Date(now + NOTIFICATION_TTL_DAYS * 24 * 60 * 60 * 1000),
    };
}

/** In-app route to open when a push is tapped, or null when it names no game. */
export function routeForPush(data) {
    return data?.gameId ? `/pregame/${data.gameId}` : null;
}
