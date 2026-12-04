# Push Notifications (mobile only)

Pushes go to the Android/iOS app only, through Firebase Cloud Messaging and
[`@capacitor-firebase/messaging`](https://github.com/capawesome-team/capacitor-firebase/tree/main/packages/messaging).
The web app does not receive notifications.

## 1. Token registration
- [notificationStore.js](../src/store/notificationStore.js) (via [pushService.js](../src/api/pushService.js)) runs after login in the native app:
  asks for the OS permission once, gets the FCM token and adds it to `fcmTokens/{uid}.tokens[]` (`arrayUnion`).
- Token refreshes are saved as they arrive. Logout, account deletion and the settings toggle remove this device's token.
- On by default in the app; users can turn it off in **Settings → Push Notifications** (only shown in the app).

## 2. Trigger
- The app writes `notifications/{id}` with `recipientIds[]` ([notificationService.js](../src/api/notificationService.js)).
- Cloud Function `sendPushNotification` (see [cloud-functions.md](cloud-functions.md)) sends one FCM message per recipient token,
  on the Android channel `games` (created by the app) with sound, and `data.gameId`/`data.groupId`.

## 3. Tapping a push
- `notificationActionPerformed` → the app opens `/pregame/{gameId}`.
- iOS shows pushes while the app is open (`presentationOptions` in `capacitor.config.json`); Android shows them only in the background.

## 4. Retention
- Each doc gets `expireAt` = creation + 7 days. The TTL policy on `notifications.expireAt` (declared in
  [firestore.indexes.json](../firestore.indexes.json)) deletes expired docs. Nothing reads a doc after the push is sent.
- Docs created before TTL: [scripts/cleanup-notifications.cjs](../scripts/cleanup-notifications.cjs) (dry run by default).

## Native setup (once per platform)
- **Android:** `android/app/google-services.json` from the Firebase console (not committed).
- **iOS:** `ios/App/App/GoogleService-Info.plist` (not committed) added to the Xcode target; enable the
  **Push Notifications** capability; upload an APNs auth key in Firebase → Project settings → Cloud Messaging.
  `AppDelegate.swift` forwards APNs callbacks to the plugin and `Info.plist` enables the `remote-notification` background mode.
