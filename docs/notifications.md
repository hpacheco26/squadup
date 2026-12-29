# Notifications (disabled)

The app sends no notifications. Browser notifications were removed and mobile
push is not built yet, so the app no longer writes `notifications/{id}` docs or
registers `fcmTokens/{uid}`.

- Leftover docs: [scripts/cleanup-notifications.cjs](../scripts/cleanup-notifications.cjs) empties both collections (dry run by default).
- The `sendPushNotification` Cloud Function and the Firestore rules for these collections remain but are idle.

## Adding mobile push later
Commit `c5e1133` has a working starting point: `@capacitor-firebase/messaging`, token
registration, tap-to-open, the mobile FCM payload and a TTL policy. It needs
`google-services.json` (Android) and, for iOS, `GoogleService-Info.plist`, the Push
Notifications capability and an APNs key — iOS builds need macOS (own Mac or a cloud build).
