import type { RealtimeRules } from '@shared/api/realtime-rules';
import { apiClientRealtime } from '@features/api-clients/api';
import { fileRealtime } from '@features/files/api';
import { noteRealtime } from '@features/notes/api';
import { notificationRealtime } from '@features/notifications/api';
import { connectionRealtime } from '@features/packages/api/connections';
import { packageRealtime } from '@features/packages/api/packages';
import { runRealtime } from '@features/packages/api/runs';
import { workflowRealtime } from '@features/packages/api/workflows';
import { profileRealtime } from '@features/profile/api';
import { sessionRealtime } from '@features/sessions/api';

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
    packageRealtime,
    workflowRealtime,
    connectionRealtime,
    fileRealtime,
    sessionRealtime,
    apiClientRealtime,
    profileRealtime,
];
