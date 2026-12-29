import { create } from 'zustand';
import InviteService from '../api/inviteService';
import GroupService from '../api/groupService';

const useInviteStore = create((set) => ({
    invite: null,
    invites: [],
    loading: false,
    error: null,

    createInvite: async ({ groupId, groupName, createdBy }) => {
        set({ loading: true, error: null });
        try {
            const invite = await InviteService.createInvite({ groupId, groupName, createdBy });
            set((state) => ({ invite, invites: [...state.invites, invite], loading: false }));
            return invite;
        } catch (error) {
            set({ error: error.message, loading: false });
            return null;
        }
    },

    fetchInviteByCode: async (code) => {
        set({ loading: true, error: null });
        try {
            const invite = await InviteService.getInviteByCode(code);
            set({ invite, loading: false });
            return invite;
        } catch (error) {
            set({ error: error.message, loading: false });
            return null;
        }
    },

    fetchInvitesByGroup: async (groupId) => {
        set({ loading: true, error: null });
        try {
            const invites = await InviteService.getInvitesByGroup(groupId);
            set({ invites, loading: false });
        } catch (error) {
            set({ error: error.message, loading: false });
        }
    },

    // Invite code to attach to shared game links, so non-members can join first.
    // Reuses the group's saved code while it's still active; admins mint and save
    // a new one, everyone else gets null (the link then goes out without a code).
    getShareCode: async (group, uid) => {
        if (!group || !uid) return null;
        try {
            if (group.inviteCode) {
                const existing = await InviteService.getInviteByCode(group.inviteCode);
                if (existing?.active) return existing.code;
            }
            const isAdmin = group.adminId === uid || group.adminIds?.includes(uid);
            if (!isAdmin) return null;
            const invite = await InviteService.createInvite({ groupId: group.id, groupName: group.name, createdBy: uid });
            await GroupService.updateGroup(group.id, { inviteCode: invite.code });
            return invite.code;
        } catch (error) {
            console.error('Failed to get share invite code:', error);
            return null;
        }
    },

    deactivateInvite: async (code) => {
        try {
            await InviteService.deactivateInvite(code);
            set((state) => ({
                invites: state.invites.map(inv => inv.code === code ? { ...inv, active: false } : inv),
            }));
        } catch (error) {
            console.error('Failed to deactivate invite:', error);
        }
    },
}));

export default useInviteStore;
