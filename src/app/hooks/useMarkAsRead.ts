/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { MessageEventWithoutRoomId } from 'neurone/lib/api/types';
import { useClient } from './useClient';
import { getReadReceiptId, getUnreadThreadNotificationId } from '../../client/storage/collections';
import { ThreadId } from '../../types/matrix/room';
import { ReadMarker } from '../../client/ReadMarker';
import { useSetting, useSettings } from '../state/hooks/settings';
import { ClientContext } from '../../client/context';
import { RoomToNotifications } from '../state/room/roomToNotifications';
import { getTotalCount } from '../state/hooks/roomNotifications';
import { getThreadId } from '../utils/room';
import { markedUnreadRoomsAtom } from '../state/room/markedUnread';
import { setRoomMarkedUnread } from '../utils/markedUnread';
import { readDebug } from '../../util/readDebug';

const getLatestTimelineEvent = (ct: ClientContext, roomId: string, threadId?: string) => {
  if (!threadId) return ct.roomToLatestEvent.read.get(roomId);

  const threadTimeline = ct.roomToTimeline.read.get(roomId)?.threads.read.get(threadId);
  const batch = threadTimeline?.batch.read;
  if (batch && !batch.next.token) {
    const { events } = batch.messages;
    if (events.length > 0) {
      return events[events.length - 1];
    }
  }

  const roomLatest = ct.roomToLatestEvent.read.get(roomId);
  if (roomLatest && getThreadId(roomLatest) === threadId) {
    return roomLatest;
  }

  return undefined;
};

/**
 * Threads have their own read receipts, so marking the room as read is not enough
 * to clear the unread state of a room whose latest activity happened in a thread.
 * Mark every unread thread of the room (and the thread of the latest event) as read.
 */
const markRoomThreadsAsRead = async (
  ct: ClientContext,
  roomId: string,
  receiptType: 'm.read' | 'm.read.private',
  latestEvent?: MessageEventWithoutRoomId
) => {
  const threadIds = new Set<string>();

  ct.threadNotifications.read.forEach((n) => {
    if (n.roomId === roomId && getTotalCount(n.unread) > 0) {
      threadIds.add(n.threadId);
    }
  });

  const latestThreadId = latestEvent ? getThreadId(latestEvent) : undefined;
  if (latestThreadId) threadIds.add(latestThreadId);

  readDebug('markRoomThreadsAsRead:start', {
    roomId,
    latestEventId: latestEvent?.event_id,
    latestThreadId,
    threadIds: Array.from(threadIds),
  });

  await Promise.all(
    Array.from(threadIds).map(async (tId) => {
      const threadLatestEvent = getLatestTimelineEvent(ct, roomId, tId);
      readDebug('markRoomThreadsAsRead:thread', {
        roomId,
        threadId: tId,
        threadLatestEventId: threadLatestEvent?.event_id,
      });
      try {
        await ct.storage.unreadThreadNotifications.write.delete(
          getUnreadThreadNotificationId(roomId, tId)
        );
        await ct.readMarker.markAsRead(roomId, receiptType, threadLatestEvent?.event_id, tId);
        readDebug('markRoomThreadsAsRead:thread-done', { roomId, threadId: tId });
      } catch (error) {
        readDebug('markRoomThreadsAsRead:thread-failed', {
          roomId,
          threadId: tId,
          error: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    })
  );
};

export const useMarkAsRead = (roomId: string, threadId?: string) => {
  const ct = useClient();
  const { hideActivity } = useSettings();
  const setMarkedRooms = useSetAtom(markedUnreadRoomsAtom);

  const clearNotificationCount = useCallback(async () => {
    if (threadId) {
      await ct.storage.unreadThreadNotifications.write.delete(
        getUnreadThreadNotificationId(roomId, threadId)
      );
      // Also update/decrement room-level notification if present so the badge doesn't linger
      const roomNotification = ct.notifications.read.find((n) => n.id === roomId);
      const count = roomNotification?.unread.notification_count;
      if (roomNotification && count !== undefined && count > 0) {
        const newCount = Math.max(0, count - 1);
        if (newCount === 0) {
          await ct.storage.unreadNotifications.write.delete(roomId);
        } else {
          await ct.storage.unreadNotifications.write.put({
            id: roomId,
            unread: {
              ...roomNotification.unread,
              notification_count: newCount,
            },
          });
        }
      }
    } else {
      await ct.storage.unreadNotifications.write.delete(roomId);
    }
  }, [ct, roomId, threadId]);

  const markAsRead = useCallback(async () => {
    // do not mark as read until first sync is complete
    // and we have latest read markers.
    if (ct.firstSync.read) {
      readDebug('markAsRead:skip-first-sync', { roomId, threadId });
      return;
    }

    const receiptType = hideActivity ? 'm.read.private' : 'm.read';
    readDebug('markAsRead:call', { roomId, threadId, receiptType });

    if (!threadId) {
      setMarkedRooms((prev) => {
        if (!prev.has(roomId)) return prev;
        const next = new Set(prev);
        next.delete(roomId);
        return next;
      });
      setRoomMarkedUnread(ct, roomId, false);
    }

    const latestEvent = getLatestTimelineEvent(ct, roomId, threadId);
    const notification = threadId
      ? ct.threadNotifications.read.find(
          (n) => n.id === getUnreadThreadNotificationId(roomId, threadId)
        )
      : ct.notifications.read.find((n) => n.id === roomId);

    const count = notification?.unread.notification_count ?? 0;

    const receiptId = getReadReceiptId(roomId, ct.session.userId, threadId ?? ThreadId.Main);
    const receipt = ct.userReadReceipt.read.find((r) => r.id === receiptId);
    const hasUnread =
      !receipt || !latestEvent || ReadMarker.hasUnread(receipt, latestEvent, ct.session.userId);

    readDebug('markAsRead:state', {
      roomId,
      threadId,
      latestEventId: latestEvent?.event_id,
      latestEventTs: latestEvent?.origin_server_ts,
      latestEventThreadId: latestEvent ? getThreadId(latestEvent) : undefined,
      notificationCount: count,
      receiptEventId: receipt?.eventId,
      receiptTs: receipt?.ts,
      hasUnread,
    });

    if (count > 0) {
      await clearNotificationCount();
    }

    if (hasUnread || count > 0) {
      readDebug('markAsRead:send-main', { roomId, threadId });
      await ct.readMarker.markAsRead(roomId, receiptType, latestEvent?.event_id, threadId);
    } else {
      readDebug('markAsRead:skip-main', { roomId, threadId });
    }

    // Room-level mark as read must also clear thread read receipts,
    // otherwise the room stays unread until every thread is opened.
    if (!threadId) {
      await markRoomThreadsAsRead(ct, roomId, receiptType, latestEvent);
    }
    readDebug('markAsRead:done', { roomId, threadId });
  }, [ct, roomId, threadId, clearNotificationCount, hideActivity, setMarkedRooms]);

  return markAsRead;
};

export const useMarkMultipleRoomsAsRead = (
  rooms: string[],
  roomToNotifications: RoomToNotifications,
  unreadRooms: Set<string>
) => {
  const ct = useClient();
  const [hideActivity] = useSetting('hideActivity');
  const setMarkedRooms = useSetAtom(markedUnreadRoomsAtom);

  const markAsRead = useCallback(() => {
    setMarkedRooms((prev) => {
      const next = new Set(prev);
      rooms.forEach((r) => next.delete(r));
      return next;
    });

    rooms.forEach((roomId) => {
      setRoomMarkedUnread(ct, roomId, false);
      const receiptType = hideActivity ? 'm.read.private' : 'm.read';
      const latestEvent = getLatestTimelineEvent(ct, roomId);
      const n = roomToNotifications.get(roomId);

      readDebug('markMultipleAsRead:room', {
        roomId,
        latestEventId: latestEvent?.event_id,
        hasNotifications: !!n,
        isUnread: unreadRooms.has(roomId),
        threads: n ? Array.from(n.threads.keys()) : [],
      });

      const sendMain = () => {
        ct.readMarker.markAsRead(roomId, receiptType, latestEvent?.event_id).catch((error) => {
          readDebug('markMultipleAsRead:main-failed', {
            roomId,
            error: error instanceof Error ? error.message : String(error),
          });
        });
      };
      const sendThreads = () => {
        markRoomThreadsAsRead(ct, roomId, receiptType, latestEvent).catch((error) => {
          readDebug('markMultipleAsRead:threads-failed', {
            roomId,
            error: error instanceof Error ? error.message : String(error),
          });
        });
      };

      if (n) {
        const hasMainNotifications = getTotalCount(n) > 0;
        const isUnread = unreadRooms.has(roomId);

        if (hasMainNotifications || isUnread) {
          sendMain();
        }
        if (isUnread || n.threads.size > 0) {
          sendThreads();
        }
        return;
      }

      if (unreadRooms.has(roomId)) {
        sendMain();
        sendThreads();
      }
    });
  }, [ct, rooms, roomToNotifications, unreadRooms, hideActivity, setMarkedRooms]);

  return markAsRead;
};
