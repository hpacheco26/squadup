import { create } from 'zustand';
import PushService from '../api/pushService';
import { routeForPush } from '../utils/notifications';
import useLanguageStore from './languageStore';

const readStored = (key, fallback) => {
    try {
        const value = localStorage.getItem(key);
        return value === null ? fallback : JSON.parse(value);
    } catch {
        return fallback;
    }
};
const writeStored = (key, value) => {
    try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(value));
    } catch { /* storage unavailable */ }
};

/**
 * Mobile push notifications (Android/iOS only). Pushes are sent by the
 * `sendPushNotification` Cloud Function to the FCM tokens stored in
 * `fcmTokens/{uid}`; this store registers and removes this device's token.
 */
const useNotificationStore = create((set, get) => ({
    supported: PushService.isSupported(),
    permission: 'prompt',
    // On by default in the app; the OS permission prompt is still required.
    enabled: readStored('notificationsEnabled', true),
    _token: readStored('pushToken', null),
    _listening: false,

    refreshPermission: async () => {
        if (!get().supported) return 'denied';
        const permission = await PushService.checkPermission();
        set({ permission });
        return permission;
    },

    /** Save this device's token for `uid`, replacing a stale one. */
    register: async (uid) => {
        try {
            const token = await PushService.getToken(useLanguageStore.getState().t('pushChannelGames'));
            if (!token) return;
            const previous = get()._token;
            await PushService.saveToken(uid, token);
            if (previous && previous !== token) await PushService.removeToken(uid, previous).catch(() => {});
            set({ _token: token });
            writeStored('pushToken', token);
        } catch (err) {
            console.error('[notificationStore] push registration failed:', err);
        }
    },

    /** Stop pushes to this device for `uid` (logout, toggle off). Must run while signed in. */
    unregisterDevice: async (uid) => {
        const token = get()._token;
        if (!get().supported || !token) return;
        if (uid) await PushService.removeToken(uid, token).catch(() => {});
        await PushService.deleteToken().catch(() => {});
        set({ _token: null });
        writeStored('pushToken', null);
    },

    /** Ask for permission if needed and register. Returns the permission state. */
    enable: async (uid) => {
        if (!get().supported) return 'denied';
        let permission = await get().refreshPermission();
        if (permission.startsWith('prompt')) {
            permission = await PushService.requestPermission();
            set({ permission });
        }
        set({ enabled: true });
        writeStored('notificationsEnabled', true);
        if (permission === 'granted' && uid) await get().register(uid);
        return permission;
    },

    disable: async (uid) => {
        set({ enabled: false });
        writeStored('notificationsEnabled', false);
        await get().unregisterDevice(uid);
    },

    /**
     * Wire push handling for the signed-in user. `onOpen(route)` navigates when
     * a push is tapped.
     */
    startListening: async (uid, { onOpen } = {}) => {
        if (!get().supported || !uid) return;
        await get().stopListening();
        set({ _listening: true });
        await PushService.onTap((data) => {
            const route = routeForPush(data);
            if (route) onOpen?.(route);
        });
        await PushService.onTokenRefresh((token) => {
            if (!get().enabled) return;
            set({ _token: token });
            writeStored('pushToken', token);
            PushService.saveToken(uid, token).catch(err =>
                console.error('[notificationStore] token refresh save failed:', err));
        });
        if (get().enabled) await get().enable(uid);
    },

    stopListening: async () => {
        if (!get().supported || !get()._listening) return;
        set({ _listening: false });
        await PushService.removeAllListeners();
    },
}));

export default useNotificationStore;
