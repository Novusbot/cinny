/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { allRoomsAtom, useBindAllRoomsAtom } from '../room-list/roomList';
import { mDirectAtom, useBindMDirectAtom } from '../mDirectList';
import { roomToParentsAtom, useBindRoomToParentsAtom } from '../room/roomToParents';
import { roomIdToTypingMembersAtom, useBindRoomIdToTypingMembersAtom } from '../typingMembers';
import {
  roomToNotificationsAtom,
  useBindRoomToNotificationsAtom,
} from '../room/roomToNotifications';
import { ClientContext } from '../../../client/context';
import { unreadRoomsAtom, useBindUnreadRoomsAtom } from '../room/roomToUnread';
import { roomToHeroMembersAtom, useBindRoomToHeroMembers } from '../room/roomToHeroMembers';
import { markedUnreadRoomsAtom, useBindMarkedUnreadAtom } from '../room/markedUnread';

export const useBindAtoms = (ct: ClientContext) => {
  useBindMDirectAtom(ct, mDirectAtom);
  useBindAllRoomsAtom(ct, allRoomsAtom);
  useBindRoomToParentsAtom(ct, roomToParentsAtom);
  useBindRoomToNotificationsAtom(ct, roomToNotificationsAtom);
  useBindRoomToHeroMembers(ct, roomToHeroMembersAtom);
  useBindMarkedUnreadAtom(ct, markedUnreadRoomsAtom);
  useBindUnreadRoomsAtom(ct, unreadRoomsAtom);

  useBindRoomIdToTypingMembersAtom(ct, roomIdToTypingMembersAtom);
};
