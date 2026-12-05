import type { RealtimeRules } from '@shared/api/realtime-rules';
import { noteRealtime } from '@features/notes/api';
import { notificationRealtime } from '@features/notifications/api';
import { runRealtime } from '@features/packages/api/runs';

/**
 * Every feature's realtime rules: which event changes which cached data.
 * Assembled here, as shared code cannot import features; Layout binds them
 * to the session's cache. A cache change from an event is a rule in its
 * feature's API file, not a component's subscriber.
 */
export const realtimeRules: RealtimeRules[] = [
    runRealtime,
    noteRealtime,
    notificationRealtime,
];
