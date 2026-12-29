/**
 * Read-only diagnostic: report games whose lineup would make completion throw
 * INVALID_GAME_TEAMS (empty team, player without id, duplicate id).
 *
 * Usage:
 *   node scripts/diagnose-game-teams.cjs <serviceAccountKey.json>
 */

const admin = require('firebase-admin');
const path = require('path');

const keyPath = process.argv[2];
if (!keyPath) {
    console.error('Usage: node scripts/diagnose-game-teams.cjs <serviceAccountKey.json>');
    process.exit(1);
}

admin.initializeApp({ credential: admin.credential.cert(require(path.resolve(keyPath))) });
const db = admin.firestore();

const label = p => `${p?.id ?? '<no id>'} (${[p?.firstName, p?.lastName].filter(Boolean).join(' ') || '?'})`;

(async () => {
    const snap = await db.collection('games').get();
    let bad = 0;
    for (const doc of snap.docs) {
        const g = doc.data();
        const team1 = g.team1 || [];
        const team2 = g.team2 || [];
        const injured = g.injured || [];
        const problems = [];
        if (!team1.length) problems.push('team1 is empty');
        if (!team2.length) problems.push('team2 is empty');
        for (const [name, list] of [['team1', team1], ['team2', team2]]) {
            list.filter(p => !p?.id).forEach(p => problems.push(`${name} has player without id: ${JSON.stringify(p)}`));
        }
        const counts = new Map();
        for (const [name, list] of [['team1', team1], ['team2', team2]]) {
            for (const p of list) if (p?.id) counts.set(p.id, [...(counts.get(p.id) || []), name]);
        }
        for (const [id, where] of counts) {
            if (where.length > 1) {
                const p = [...team1, ...team2].find(x => x.id === id);
                problems.push(`duplicate ${label(p)} in ${where.join(' + ')}`);
            }
        }
        // Not fatal for completion, but a sign of the same write races
        const teamIds = new Set(counts.keys());
        injured.filter(p => teamIds.has(p?.id)).forEach(p => problems.push(`(warn) ${label(p)} is both injured and on a team`));

        if (problems.length) {
            bad++;
            console.log(`\ngames/${doc.id}  group=${g.groupId}  date=${g.date}  status=${g.status}`);
            problems.forEach(p => console.log(`  - ${p}`));
        }
    }
    console.log(`\nScanned ${snap.size} games, ${bad} with lineup problems.`);
    process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
