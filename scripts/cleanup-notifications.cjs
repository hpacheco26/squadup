/**
 * Empty the unused `notifications` and `fcmTokens` collections. The app no
 * longer writes notifications or registers push tokens (push was removed until
 * mobile push is built), so every remaining doc is dead data.
 *
 * Usage:
 *   node scripts/cleanup-notifications.cjs <serviceAccountKey.json>            # dry run (default)
 *   node scripts/cleanup-notifications.cjs <serviceAccountKey.json> --apply    # delete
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

const COLLECTIONS = ['notifications', 'fcmTokens'];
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

    console.log(`Mode: ${APPLY ? 'APPLY' : 'DRY RUN'}.`);
    for (const name of COLLECTIONS) {
        const snapshot = await db.collection(name).get();
        const byType = {};
        snapshot.docs.forEach(docSnap => {
            const type = docSnap.data().type;
            if (type) byType[type] = (byType[type] || 0) + 1;
        });
        console.log(`${name}: ${snapshot.size} doc(s) — ${APPLY ? 'deleting' : 'would delete'}.`);
        Object.entries(byType).sort((a, b) => b[1] - a[1])
            .forEach(([type, count]) => console.log(`  ${type}: ${count}`));
        if (APPLY) await commitInBatches(db, snapshot.docs.map(docSnap => batch => batch.delete(docSnap.ref)));
    }
    if (!APPLY) console.log('Re-run with --apply to delete.');
    else console.log('Done.');
}

cleanup().catch(() => {
    console.error('Cleanup failed. Nothing printed from the SDK error to avoid leaking credentials.');
    process.exitCode = 1;
});
