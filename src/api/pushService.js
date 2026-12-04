import { Capacitor } from '@capacitor/core';
import { FirebaseMessaging, Importance, Visibility } from '@capacitor-firebase/messaging';
import { arrayRemove, arrayUnion, doc, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';

// Android channel used by the Cloud Function (android.notification.channelId).
export const GAMES_CHANNEL_ID = 'games';

/**
 * Native (Android/iOS) push via FCM. The web app does not receive pushes.
 */
const PushService = {
    isSupported: () => Capacitor.isNativePlatform(),

    /** @returns {Promise<'prompt'|'prompt-with-rationale'|'granted'|'denied'>} */
    checkPermission: async () => (await FirebaseMessaging.checkPermissions()).receive,

    requestPermission: async () => (await FirebaseMessaging.requestPermissions()).receive,

    /**
     * Create the Android channel (no-op elsewhere) and return this device's FCM token.
     * @param {string} channelName user-visible channel name (Android settings)
     */
    getToken: async (channelName) => {
        if (Capacitor.getPlatform() === 'android') {
            await FirebaseMessaging.createChannel({
                id: GAMES_CHANNEL_ID, name: channelName, importance: Importance.High, visibility: Visibility.Public,
            });
        }
        const { token } = await FirebaseMessaging.getToken();
        return token || null;
    },

    deleteToken: () => FirebaseMessaging.deleteToken(),

    saveToken: (uid, token) => setDoc(doc(db, 'fcmTokens', uid), { tokens: arrayUnion(token) }, { merge: true }),

    removeToken: (uid, token) => setDoc(doc(db, 'fcmTokens', uid), { tokens: arrayRemove(token) }, { merge: true }),

    /** FCM rotated this device's token. */
    onTokenRefresh: (callback) => FirebaseMessaging.addListener('tokenReceived', ({ token }) => callback(token)),

    /** The user tapped a push; `data` carries `gameId`/`groupId`. */
    onTap: (callback) => FirebaseMessaging.addListener('notificationActionPerformed', ({ notification }) => {
        callback(notification?.data || {});
    }),

    removeAllListeners: () => FirebaseMessaging.removeAllListeners(),
};

export default PushService;
