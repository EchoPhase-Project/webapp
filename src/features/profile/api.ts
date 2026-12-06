import { mutationOptions, type QueryClient } from '@tanstack/solid-query';
import { api, multipart, request } from '@shared/api/client';
import { authKeys } from '@shared/api/auth';
import type { PasswordChange, StoredFile, User } from '@shared/api/types';
import {
    changedItemOf,
    realtimeRule,
    type RealtimeRules,
} from '@shared/api/realtime-rules';

/** The signed-in user (as /auth/me answered) with another picture, or none. */
function pictured(queryClient: QueryClient, fileId: string | null) {
    queryClient.setQueryData(
        authKeys.me(),
        (me: User | null | undefined) => me && { ...me, avatarFileId: fileId }
    );
}

/** Sets the signed-in user's picture (PNG, JPEG or WebP); replaces the old one. */
export const setAvatarMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...authKeys.all, 'avatar', 'set'] as const,
        mutationFn: (file: File) =>
            request<StoredFile>(
                api.PUT('/api/v1/auth/me/avatar', {
                    body: multipart({ File: file }),
                })
            ),
        onSuccess: (stored) => pictured(queryClient, stored.id),
    });

/** Removes the signed-in user's picture: their initial shows instead. */
export const removeAvatarMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...authKeys.all, 'avatar', 'remove'] as const,
        mutationFn: () => request(api.DELETE('/api/v1/auth/me/avatar')),
        onSuccess: () => pictured(queryClient, null),
    });

/**
 * A new password; the current one must be right. Other devices are signed
 * out; this one gets new tokens, so /auth/me is asked again for this tab's
 * new CSRF token.
 */
export const changePasswordMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...authKeys.all, 'password'] as const,
        mutationFn: (body: PasswordChange) =>
            request(api.POST('/api/v1/auth/me/password', { body })),
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: authKeys.me() }),
    });

const refreshMe = (queryClient: QueryClient) =>
    void queryClient.invalidateQueries({ queryKey: authKeys.me() });

/**
 * The profile changed elsewhere (name, user name, picture, time zone): the
 * user is asked again, so the header and menus of every tab follow.
 */
export const profileRealtime: RealtimeRules = {
    events: {
        'user.changed': realtimeRule({
            parse: (e) => changedItemOf(e.user),
            apply: (_, queryClient) => refreshMe(queryClient),
            fallback: refreshMe,
        }),
    },
    keys: [authKeys.me()],
};
