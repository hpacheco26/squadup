import { db } from '../config/firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { buildNotification } from '../utils/notifications';

const notificationsRef = collection(db, 'notifications');

/**
 * Notification types (each doc triggers one mobile push via the
 * `sendPushNotification` Cloud Function, then expires through Firestore TTL):
 * - game_created: A new game was scheduled
 * - game_cancelled: A game was cancelled/deleted
 * - game_skipped: One fixture of a recurring series was cancelled; the next one opened
 * - player_in: A player confirmed attendance
 * - player_out: A player declined attendance
 * - game_confirmed: Game reached minimum players
 * - game_needs_players: Game dropped below minimum
 */

const NotificationService = {
    /**
     * Queue a push for the given recipients (auth uids).
     */
    send: async (notification) => {
        await addDoc(notificationsRef, { ...buildNotification(notification), createdAt: serverTimestamp() });
    },
};

export default NotificationService;
