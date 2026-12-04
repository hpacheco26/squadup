/**
 * Count and clean up `notifications` docs. Pushes are sent when a doc is
 * created, so old docs are never read again; new docs carry `expireAt` and are
 * removed by the Firestore TTL policy (see firestore.indexes.json). This script
 * handles docs written before that:
 *   - deletes docs created more than TTL_DAYS ago (or with no createdAt)
 *   - backfills `expireAt` on the remaining ones so TTL picks them up
 *
 * Usage:
 *   node scripts/cleanup-notifications.cjs <serviceAccountKey.json>            # dry run (default)
 *   node scripts/cleanup-notifications.cjs <serviceAccountKey.json> --apply    # write changes
 *   node scripts/cleanup-notifications.cjs --firebase-cli --project <projectId> [--apply]
 *
 * --firebase-cli uses the existing default CLI account in memory. No credential
 * file is created; --project is mandatory to avoid touching the wrong project.
 * firebase-admin is resolved from the root or functions installation.
 */

const path = require('path');
const admin = require(require.resolve('firebase-admin', {
    paths: [path.resolve(__dirname, '..'), path.resolve(__dirname, '..', 'functions')],
}));

// Keep in sync with NOTIFICATION_TTL_DAYS in src/utils/notifications.js
const TTL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH_SIZE = 400;

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const useFirebaseCli = args.includes('--firebase-cli');
const usage = 'Usage: node scripts/cleanup-notifications.cjs <serviceAccountKey.json> [--apply]\n'
    + '   or: node scripts/cleanup-notifications.cjs --firebase-cli --project <projectId> [--apply]';

function initializeDatabase() {
    const positional = [];
    let projectId;
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '--project') {
            projectId = args[++i];
            if (!projectId || projectId.startsWith('--')) throw new Error(usage);
        } else if (arg !== '--apply' && arg !== '--firebase-cli') {
            if (arg.startsWith('--')) throw new Error(usage);
            positional.push(arg);
        }
    }

    if (useFirebaseCli) {
        if (!projectId || positional.length !== 0) throw new Error(usage);
        const auth = require('firebase-tools/lib/auth');
        const api = require('firebase-tools/lib/api');
        const account = auth.getGlobalDefaultAccount();
        if (!account?.tokens?.refresh_token) {
            throw new Error('No default Firebase CLI account. Run firebase login, then retry.');
        }
        admin.initializeApp({ projectId });
        const db = admin.firestore();
        // Let the Google auth client refresh in memory; never persist or print tokens.
        db.settings({
            credentials: {
                type: 'authorized_user',
                client_id: api.clientId(),
                client_secret: api.clientSecret(),
                refresh_token: account.tokens.refresh_token,
            },
        });
        return db;
    }

    if (positional.length !== 1 || projectId) throw new Error(usage);
    const serviceAccount = require(path.resolve(positional[0]));
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
    return admin.firestore();
}

async function commitInBatches(db, ops) {
    for (let i = 0; i < ops.length; i += BATCH_SIZE) {
        const batch = db.batch();
        ops.slice(i, i + BATCH_SIZE).forEach(op => op(batch));
        await batch.commit();
    }
}

async function cleanup() {
    let db;
    try {
        db = initializeDatabase();
    } catch (error) {
        // Only our validation messages are safe to print; SDK errors may contain credentials.
        if (error.message === usage || error.message.startsWith('No default Firebase CLI account.')) {
            console.error(error.message);
        } else {
            console.error('Could not initialize credentials. Check the selected auth mode and installed dependencies.');
        }
        process.exitCode = 1;
        return;
    }

    const snapshot = await db.collection('notifications').get();
    const cutoff = Date.now() - TTL_DAYS * DAY_MS;
    const toDelete = [];
    const toBackfill = [];
    const byType = {};
    for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        byType[data.type || 'unknown'] = (byType[data.type || 'unknown'] || 0) + 1;
        const createdAt = data.createdAt?.toMillis?.() ?? null;
        if (createdAt === null || createdAt < cutoff) toDelete.push(docSnap.ref);
        else if (!data.expireAt) toBackfill.push({ ref: docSnap.ref, expireAt: new Date(createdAt + TTL_DAYS * DAY_MS) });
    }

    console.log(`Found ${snapshot.size} notification(s). Mode: ${APPLY ? 'APPLY' : 'DRY RUN'}.`);
    Object.entries(byType).sort((a, b) => b[1] - a[1])
        .forEach(([type, count]) => console.log(`  ${type}: ${count}`));
    console.log(`Older than ${TTL_DAYS} days (or undated): ${toDelete.length} — ${APPLY ? 'deleting' : 'would delete'}.`);
    console.log(`Recent without expireAt: ${toBackfill.length} — ${APPLY ? 'backfilling' : 'would backfill'} expireAt.`);

    if (!APPLY) {
        if (toDelete.length || toBackfill.length) console.log('Re-run with --apply to write these changes.');
        return;
    }
    await commitInBatches(db, toDelete.map(ref => batch => batch.delete(ref)));
    await commitInBatches(db, toBackfill.map(({ ref, expireAt }) => batch => batch.update(ref, { expireAt })));
    console.log('Done.');
}

cleanup().catch(() => {
    console.error('Cleanup failed. Nothing printed from the SDK error to avoid leaking credentials.');
    process.exitCode = 1;
});
