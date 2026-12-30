import { db } from '../config/firebase';
import { collection, doc, getDoc, getDocFromServer, getDocs, setDoc, updateDoc, deleteDoc, query, where, onSnapshot, runTransaction, FieldPath } from 'firebase/firestore';
import { withSeasonDefaults, MIN_GAMES_PER_SEASON, MAX_GAMES_PER_SEASON } from '../utils/seasons';
import { buildGroupLeave, stripPlayerFromGame } from '../utils/playerRemoval';

const groupsRef = collection(db, 'groups');
const allowedCreatorsRef = doc(db, 'config', 'allowedCreators');

/**
 * If `players` is being written, keep derived fields in sync automatically:
 *  - `playerIds`: internal player ids (used for self-join rule lookups)
 *  - `memberUserIds`: Firebase Auth UIDs of players who have linked/claimed an account
 *    (used by the `isSelfJoin()` security rule to verify the joining user)
 *  - `treasuryUserId`: Auth UID of the treasury player (used by the `isGroupTreasury()`
 *    security rule so the treasury can manage/delete debts). Only derived when the write
 *    includes `treasuryPlayerId`, so self-join writes (players only) don't touch it.
 */
const withPlayerIds = (data) => {
    if (!Array.isArray(data.players)) return data;
    const derived = {
        ...data,
        playerIds: data.players.map(p => p.id),
        memberUserIds: data.players.filter(p => p.userId).map(p => p.userId),
    };
    if ('treasuryPlayerId' in data) {
        const treasuryPlayer = data.players.find(p => p.id === data.treasuryPlayerId);
        derived.treasuryUserId = treasuryPlayer?.userId || null;
    }
    return derived;
};

const GroupService = {
    getGroups: async () => {
        const snapshot = await getDocs(groupsRef);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    },

    getGroupById: async (id) => {
        const docSnap = await getDoc(doc(db, 'groups', id));
        if (!docSnap.exists()) return null;
        return { id: docSnap.id, ...docSnap.data() };
    },

    getGroupsByUser: async (uid) => {
        const q = query(groupsRef, where('memberUserIds', 'array-contains', uid));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    },

    canCreateGroup: async (uid) => {
        try {
            const snap = await getDoc(allowedCreatorsRef);
            if (!snap.exists()) return false;
            const { uids } = snap.data();
            return Array.isArray(uids) && uids.includes(uid);
        } catch {
            return false;
        }
    },

    createGroup: async (groupData) => {
        const { name, adminIds, adminId } = groupData;
        const creatorId = (adminIds && adminIds[0]) || adminId;
        const formattedId = `${name.replace(/\s+/g, '').toLowerCase()}-${creatorId}`;
        const dataWithId = withPlayerIds({
            ...groupData, id: formattedId,
            ...withSeasonDefaults({}, { isNewGroup: true }),
            seasonStartedAt: Date.now(),
        });
        await setDoc(doc(db, 'groups', formattedId), dataWithId);
        return dataWithId;
    },

    updateGroup: async (id, updatedData) => {
        const normalized = withPlayerIds(updatedData);
        if ('gamesPerSeason' in normalized) {
            return runTransaction(db, async transaction => {
                const ref = doc(db, 'groups', id);
                const snap = await transaction.get(ref);
                if (!snap.exists()) throw new Error('GROUP_NOT_FOUND');
                const target = normalized.gamesPerSeason;
                if (!Number.isInteger(target) || target < MIN_GAMES_PER_SEASON || target > MAX_GAMES_PER_SEASON
                    || target <= (snap.data().seasonGamesPlayed ?? 0)) {
                    throw new Error('INVALID_SEASON_TARGET');
                }
                transaction.update(ref, normalized);
                return normalized;
            });
        }
        await updateDoc(doc(db, 'groups', id), normalized);
        return normalized;
    },

    /**
     * A member leaves on their own. One transaction removes them from the roster
     * and from open games (so they are not charged for them), and flags their
     * unpaid debts so the group still sees who owes. Past debts are never erased.
     */
    leaveGroup: async (id, uid) => {
        const inGroup = (name) => getDocs(query(collection(db, name), where('groupId', '==', id)));
        const [games, debts] = await Promise.all([inGroup('games'), inGroup('gameDebts')]);
        const groupRef = doc(db, 'groups', id);
        await runTransaction(db, async transaction => {
            const [groupSnap, gameSnaps, debtSnaps] = await Promise.all([
                transaction.get(groupRef),
                Promise.all(games.docs.map(d => transaction.get(d.ref))),
                Promise.all(debts.docs.map(d => transaction.get(d.ref))),
            ]);
            const leave = groupSnap.exists() && buildGroupLeave(groupSnap.data(), uid);
            if (!leave) throw new Error('NOT_A_MEMBER');
            const playerId = leave.player.id;
            for (const snap of gameSnaps) {
                const changes = snap.exists() && stripPlayerFromGame(snap.data(), playerId);
                if (changes) transaction.update(snap.ref, changes);
            }
            for (const snap of debtSnaps) {
                const entry = snap.exists() && snap.data().debts?.[playerId];
                if (entry && !entry.paid) transaction.update(snap.ref, new FieldPath('debts', playerId, 'left'), true);
            }
            transaction.update(groupRef, leave.fields);
        });
        // The local copy still has them as a member, so "my groups" would briefly bring
        // the group back and listen to games they can no longer read. Refresh it now.
        await getDocFromServer(groupRef).catch(() => {});
    },

    deleteGroup: async (id) => {
        await deleteDoc(doc(db, 'groups', id));
    },

    subscribeToGroup: (id, callback, onError) => {
        return onSnapshot(
            doc(db, 'groups', id),
            (docSnap) => {
                if (docSnap.exists()) {
                    callback({ id: docSnap.id, ...docSnap.data() });
                } else {
                    callback(null);
                }
            },
            (err) => {
                console.error('[GroupService] subscribeToGroup error:', err);
                onError?.(err);
            }
        );
    },

    /**
     * A group you just joined or created shows up locally before the server has
     * saved your membership, and until then the rules deny its games and seasons.
     * So a group is only reported once the server has confirmed it.
     */
    subscribeToGroupsByUser: (uid, callback, onError) => {
        const confirmed = new Set();
        let started = false;
        const q = query(groupsRef, where('memberUserIds', 'array-contains', uid));
        return onSnapshot(
            q,
            { includeMetadataChanges: true },
            (snapshot) => {
                const before = confirmed.size;
                snapshot.docs.forEach(d => { if (!d.metadata.hasPendingWrites) confirmed.add(d.id); });
                // Skip events that only change metadata
                if (started && confirmed.size === before && !snapshot.docChanges().length) return;
                started = true;
                const groups = snapshot.docs.filter(d => confirmed.has(d.id)).map(doc => ({ id: doc.id, ...doc.data() }));
                callback(groups);
            },
            (err) => {
                console.error('[GroupService] subscribeToGroupsByUser error:', err);
                onError?.(err);
            }
        );
    },
};

export default GroupService;
