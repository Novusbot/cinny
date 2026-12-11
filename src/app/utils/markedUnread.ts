/*
Cinny Project
SPDX-License-Identifier: AGPL-3.0-only
*/

import { putRoomAccountData } from 'neurone/lib/api/matrix/client/v3/user/roomAccountData';
import { ClientContext } from '../../client/context';
import { getJoinAccountDataId } from '../../client/storage/collections';
import { readDebug } from '../../util/readDebug';

export const MARKED_UNREAD_EVENT_TYPE = 'm.marked_unread';

export type MarkedUnreadContent = {
  unread?: boolean;
};

export const isRoomMarkedUnreadInStorage = async (
  ct: ClientContext,
  roomId: string
): Promise<boolean> => {
  const id = getJoinAccountDataId(roomId, MARKED_UNREAD_EVENT_TYPE);
  const data = await ct.storage.joinAccountData.read.get(id);
  const content = data?.event?.content as MarkedUnreadContent | undefined;
  return content?.unread === true;
};

export const setRoomMarkedUnread = async (
  ct: ClientContext,
  roomId: string,
  unread: boolean
): Promise<void> => {
  const id = getJoinAccountDataId(roomId, MARKED_UNREAD_EVENT_TYPE);
  readDebug('markedUnread:set', { roomId, unread });
  if (unread) {
    await ct.storage.joinAccountData.write.put({
      id,
      roomId,
      type: MARKED_UNREAD_EVENT_TYPE,
      event: {
        type: MARKED_UNREAD_EVENT_TYPE,
        content: { unread: true },
      },
    });
  } else {
    const existing = await ct.storage.joinAccountData.read.get(id);
    const content = existing?.event?.content as MarkedUnreadContent | undefined;
    if (!existing && content?.unread !== true) {
      return;
    }
    await ct.storage.joinAccountData.write.delete(id);
  }

  // Send to server
  try {
    await ct.requestAuthJSON(
      putRoomAccountData({
        pathParams: {
          userId: ct.session.userId,
          roomId,
          type: MARKED_UNREAD_EVENT_TYPE,
        },
        body: { unread },
      })
    );
  } catch (err) {
    console.error('Failed to set m.marked_unread on server', err);
  }
};
