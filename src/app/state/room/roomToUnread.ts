/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { atom, useAtomValue, useSetAtom } from 'jotai';
import { useCallback, useEffect, useRef } from 'react';
import { UnreadNotificationCounts } from 'neurone/lib/api/types';
import { ThreadId } from '../../../types/matrix/room';
import { useObservableValue, useObservableValueListener } from '../../hooks/useObservableValue';
import { getReadReceiptId } from '../../../client/storage/collections';
import { ClientContext } from '../../../client/context';
import { ReadMarker } from '../../../client/ReadMarker';
import { useRoomsNotificationPreferencesContext } from '../../hooks/useRoomsNotificationPreferences';
import { getThreadId } from '../../utils/room';
import { getTotalCount } from '../hooks/roomNotifications';
import { markedUnreadRoomsAtom } from './markedUnread';
import { readDebug } from '../../../util/readDebug';

export const unreadRoomsAtom = atom<Set<string>>(new Set<string>());

const hasUnreadCount = (unread: UnreadNotificationCounts) => getTotalCount(unread) > 0;

export const useBindUnreadRoomsAtom = (ct: ClientContext, unreadRooms: typeof unreadRoomsAtom) => {
  const setUnreadRooms = useSetAtom(unreadRooms);
  const roomToLatestEvent = useObservableValue(ct.roomToLatestEvent);
  const userReadReceipts = useObservableValue(ct.userReadReceipt);
  const notifications = useObservableValue(ct.notifications);
  const threadNotifications = useObservableValue(ct.threadNotifications);
  const roomsNotificationPreferences = useRoomsNotificationPreferencesContext();
  const spaceRooms = useObservableValue(ct.spaceRooms);
  const markedUnreadRooms = useAtomValue(markedUnreadRoomsAtom);
  const prevUnreadsRef = useRef<Set<string>>(new Set());

  const proccessUnread = useCallback(() => {
    const unreads = new Set<string>();

    const roomIds = new Set<string>([
      ...roomToLatestEvent.keys(),
      ...notifications.map((n) => n.id),
      ...threadNotifications.map((n) => n.roomId),
    ]);

    roomIds.forEach((roomId) => {
      if (spaceRooms.has(roomId) || roomsNotificationPreferences.mute.has(roomId)) {
        return;
      }

      if (markedUnreadRooms.has(roomId)) {
        unreads.add(roomId);
        return;
      }

      // Server keeps unread counters per room and per thread until the
      // corresponding receipt is sent. Any of them means the room is unread,
      // even if the latest timeline event itself has already been read.
      const hasUnreadNotifications =
        notifications.some((n) => n.id === roomId && hasUnreadCount(n.unread)) ||
        threadNotifications.some((n) => n.roomId === roomId && hasUnreadCount(n.unread));

      if (hasUnreadNotifications) {
        unreads.add(roomId);
        return;
      }

      const event = roomToLatestEvent.get(roomId);
      if (!event) return;

      const threadId = getThreadId(event);
      const mainReceipt = userReadReceipts.find(
        (r) => getReadReceiptId(roomId, ct.session.userId, ThreadId.Main) === r.id
      );
      const threadReceipt = threadId
        ? userReadReceipts.find(
            (r) => getReadReceiptId(roomId, ct.session.userId, threadId) === r.id
          )
        : undefined;

      // Threads have their own read receipts. If the latest activity is a
      // thread reply, compare it against the thread receipt. When the thread
      // was never opened there is no thread receipt yet, so fall back to the
      // room receipt instead of treating the room as read: otherwise a new
      // thread reply would silently clear the unread state of the whole room.
      const receipt = threadReceipt ?? mainReceipt;
      const latestEventUnread = receipt
        ? ReadMarker.hasUnread(receipt, event, ct.session.userId)
        : event.sender !== ct.session.userId;

      if (latestEventUnread) {
        unreads.add(roomId);
      }
    });

    markedUnreadRooms.forEach((roomId) => {
      if (!spaceRooms.has(roomId) && !roomsNotificationPreferences.mute.has(roomId)) {
        unreads.add(roomId);
      }
    });

    const prevUnreads = prevUnreadsRef.current;
    const added = Array.from(unreads).filter((roomId) => !prevUnreads.has(roomId));
    const removed = Array.from(prevUnreads).filter((roomId) => !unreads.has(roomId));
    if (added.length > 0 || removed.length > 0) {
      readDebug('roomToUnread:changed', { added, removed, size: unreads.size });
      prevUnreadsRef.current = unreads;
    }

    setUnreadRooms(unreads);
  }, [
    ct,
    setUnreadRooms,
    userReadReceipts,
    roomToLatestEvent,
    notifications,
    threadNotifications,
    roomsNotificationPreferences,
    spaceRooms,
    markedUnreadRooms,
  ]);

  useEffect(() => {
    if (!ct.firstSync.read) {
      proccessUnread();
    }
  }, [ct.firstSync, proccessUnread]);

  useObservableValueListener(
    ct.firstSync,
    useCallback(() => {
      proccessUnread();
    }, [proccessUnread])
  );
};
