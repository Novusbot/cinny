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

const getLatestMainTimelineEvent = (ct: ClientContext, roomId: string) => {
  const timeline = ct.roomToTimeline.read.get(roomId);
  const batch = timeline?.batch.read;
  if (batch && !batch.next.token) {
    const { events } = batch.messages;
    for (let i = events.length - 1; i >= 0; i -= 1) {
      if (!getThreadId(events[i])) return events[i];
    }
    return undefined;
  }

  const roomLatest = ct.roomToLatestEvent.read.get(roomId);
  return roomLatest && !getThreadId(roomLatest) ? roomLatest : undefined;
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

  // The server lists a thread in unread_thread_notifications whenever it
  // still has unread push actions for it, even if both notification_count
  // and highlight_count are 0 (unread_count is not sent in sync). Presence
  // of an entry therefore means "this thread still needs a receipt", so do
  // not filter by notification/highlight counts here.
  ct.threadNotifications.read.forEach((n) => {
    if (n.roomId === roomId) {
      threadIds.add(n.threadId);
    }
  });

  // Also include threads registered on the loaded room timeline that are
  // still unread by their local thread receipt. Such a thread can be unread
  // even when the server sends no thread-notification entry for it (for
  // example in quiet rooms). Already-read threads are skipped so that
  // marking a room does not re-send receipts for every known thread.
  const roomTimeline = ct.roomToTimeline.read.get(roomId);
  roomTimeline?.threads.read.forEach((threadTimeline, threadId) => {
    const batch = threadTimeline.batch.read;
    if (!batch || batch.next.token) return;

    const { events } = batch.messages;
    const lastEvent = events[events.length - 1];
    if (!lastEvent) return;

    const receiptId = getReadReceiptId(roomId, ct.session.userId, threadId);
    const receipt = ct.userReadReceipt.read.find((r) => r.id === receiptId);
    if (!receipt || ReadMarker.hasUnread(receipt, lastEvent, ct.session.userId)) {
      threadIds.add(threadId);
    }
  });

  const latestThreadId = latestEvent ? getThreadId(latestEvent) : undefined;
  if (latestThreadId) threadIds.add(latestThreadId);

  await Promise.allSettled(
    Array.from(threadIds).map(async (tId) => {
      const threadLatestEvent = getLatestTimelineEvent(ct, roomId, tId);
      await ct.readMarker.markAsRead(roomId, receiptType, threadLatestEvent?.event_id, tId);
      await ct.storage.unreadThreadNotifications.write.delete(
        getUnreadThreadNotificationId(roomId, tId)
      );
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
    if (ct.firstSync.read) return;

    const receiptType = hideActivity ? 'm.read.private' : 'm.read';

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

    if (count > 0) {
      await clearNotificationCount();
    }

    const receiptId = getReadReceiptId(roomId, ct.session.userId, threadId ?? ThreadId.Main);
    const receipt = ct.userReadReceipt.read.find((r) => r.id === receiptId);
    const hasUnread =
      !receipt || !latestEvent || ReadMarker.hasUnread(receipt, latestEvent, ct.session.userId);

    const mainLatestEvent = threadId ? latestEvent : getLatestMainTimelineEvent(ct, roomId);

    const tasks: Promise<void>[] = [];

    if (hasUnread || count > 0) {
      tasks.push(
        ct.readMarker.markAsRead(roomId, receiptType, mainLatestEvent?.event_id, threadId)
      );
    }

    // Room-level mark as read must also clear thread read receipts,
    // otherwise the room stays unread until every thread is opened.
    // Run it independently of the main receipt: if the main receipt target
    // is unavailable (for example the latest activity is only in a thread),
    // thread receipts must still be sent.
    if (!threadId) {
      tasks.push(markRoomThreadsAsRead(ct, roomId, receiptType, latestEvent));
    }

    await Promise.allSettled(tasks);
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
      const mainLatestEvent = getLatestMainTimelineEvent(ct, roomId);
      const n = roomToNotifications.get(roomId);

      if (n) {
        const hasMainNotifications = getTotalCount(n) > 0;
        const isUnread = unreadRooms.has(roomId);

        if (hasMainNotifications || isUnread) {
          ct.readMarker
            .markAsRead(roomId, receiptType, mainLatestEvent?.event_id)
            .catch(() => undefined);
        }
        if (isUnread || n.threads.size > 0) {
          markRoomThreadsAsRead(ct, roomId, receiptType, latestEvent).catch(() => undefined);
        }
        return;
      }

      if (unreadRooms.has(roomId)) {
        ct.readMarker
          .markAsRead(roomId, receiptType, mainLatestEvent?.event_id)
          .catch(() => undefined);
        markRoomThreadsAsRead(ct, roomId, receiptType, latestEvent).catch(() => undefined);
      }
    });
  }, [ct, rooms, roomToNotifications, unreadRooms, hideActivity, setMarkedRooms]);

  return markAsRead;
};
