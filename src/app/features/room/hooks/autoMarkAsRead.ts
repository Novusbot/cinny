/*
Cinny Project
SPDX-License-Identifier: AGPL-3.0-only
*/

/**
 * Whether a room/timeline can be auto-marked as read on open even though the
 * unread divider was never observed.
 *
 * This fallback exists for rooms with no unread activity in the timeline
 * (manually marked unread, or unread only because of server/thread counters).
 * It must never run while unread activity exists, otherwise it clears the
 * room before the user can see the "New Messages" divider or the
 * "Jump to Unread" control.
 */
export const canAutoMarkReadWithoutDivider = (
  hasUnread: boolean | undefined,
  dividerTs: number | null | undefined,
  markerTs: number | null | undefined,
  attemptedMarkerTs: number | null | undefined
): boolean =>
  hasUnread === false &&
  dividerTs === undefined &&
  markerTs !== undefined &&
  attemptedMarkerTs !== markerTs;
