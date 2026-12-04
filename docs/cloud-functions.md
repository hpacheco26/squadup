# Cloud Functions

Source: [functions/index.js](../functions/index.js). Runtime: Node 20.

## `sendPushNotification` — Firestore trigger (idle)
The app no longer writes `notifications`, so this never fires. See [notifications.md](notifications.md).
- **Trigger:** `onDocumentCreated('notifications/{notifId}')`
- **Reads:** the new notification, then `fcmTokens/{uid}` for each `recipientIds[]` entry.
- **Sends:** one FCM message per token with title/body derived from `type`; Android channel `games` (high priority, sound) and APNs sound. Mobile only.
- **Cleanup:** removes invalid/expired tokens from `fcmTokens/{uid}.tokens[]`.

## `cleanupAnonymousUsers` — Scheduled
- **Schedule:** every 24 hours.
- **Behavior:** lists Auth users, deletes anonymous accounts older than 24h.
- **Why:** the public game-invite link signs in users anonymously; this prunes the long tail.

## Local development

```pwsh
cd functions
npm install
firebase emulators:start --only functions,firestore,auth
```

## Deployment

```pwsh
firebase deploy --only functions
```
