/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useCallback, useEffect, useState } from 'react';
import { MessageEventWithoutRoomId } from 'neurone/lib/api/types';
import { useClient } from './useClient';
import { useMediaAuthentication } from './useMediaAuthentication';
import { mxcToHttp } from '../../client/mxcToHttp';
import { roomMemberContentAvatarUrl, roomMemberContentDisplayname } from '../utils/room';
import { getMxIdLocalPart } from '../utils/matrix';
import { getJoinRoomMemberId } from '../../client/storage/collections';

export interface LastMessageInfo {
  senderPrefix: string | null;
  senderAvatarUrl: string | null;
  text: string;
  timestamp: Date | null;
}

export const useRoomLastMessage = (
  roomId: string,
  isDirect?: boolean
): LastMessageInfo | undefined => {
  const ct = useClient();
  const useAuthentication = useMediaAuthentication();
  const { userId: myUserId, baseUrl } = ct.session;

  const [lastMessage, setLastMessage] = useState<LastMessageInfo | undefined>();

  const extractMessageInfo = useCallback(
    async (event: MessageEventWithoutRoomId | undefined): Promise<LastMessageInfo | undefined> => {
      if (!event) return undefined;

      const { type } = event;
      let body: string | undefined;

      if (type === 'm.room.encrypted') {
        const decrypted = ct.decryption.getDecryptedMessageEvent(roomId, event);
        if (decrypted && 'content' in decrypted && (decrypted.content as any)?.body) {
          body = (decrypted.content as any).body;
        } else {
          body = '🔒 Зашифрованное сообщение';
        }
      } else {
        const content = event.content as any;
        const msgtype = content?.msgtype;

        if (msgtype === 'm.image') {
          body = '📷 Фото';
        } else if (msgtype === 'm.video') {
          body = '🎥 Видео';
        } else if (msgtype === 'm.audio') {
          body = '🎵 Аудио';
        } else if (msgtype === 'm.file') {
          body = '📎 Файл';
        } else if (msgtype === 'm.location') {
          body = '📍 Геолокация';
        } else if (type === 'm.sticker') {
          body = 'Стикер';
        } else if (content?.body) {
          body = content.body;
        }
      }

      if (!body) return undefined;

      const senderId = event.sender;
      const isMe = senderId === myUserId;

      let senderPrefix: string | null = null;
      let senderAvatarUrl: string | null = null;

      if (isMe) {
        senderPrefix = 'Вы: ';
      } else if (isDirect) {
        senderPrefix = null;
      } else {
        // Group chat - look up sender name & avatar
        let member = ct.memberCache.getMember(roomId, senderId);
        if (!member) {
          member = await ct.storage.joinRoomMember.read.get(getJoinRoomMemberId(roomId, senderId));
        }

        const name = member?.event.content
          ? roomMemberContentDisplayname(member.event.content)
          : undefined;
        senderPrefix = name?.trim() || getMxIdLocalPart(senderId) || senderId;

        const avatarMxc = member?.event.content
          ? roomMemberContentAvatarUrl(member.event.content)
          : undefined;
        if (avatarMxc) {
          senderAvatarUrl = mxcToHttp(baseUrl, avatarMxc, useAuthentication).thumbnail({
            width: 32,
            height: 32,
          });
        }
      }

      return {
        senderPrefix,
        senderAvatarUrl,
        text: body.replace(/\n/g, ' '),
        timestamp: event.origin_server_ts ? new Date(event.origin_server_ts) : null,
      };
    },
    [baseUrl, ct, myUserId, roomId, isDirect, useAuthentication]
  );

  useEffect(() => {
    let active = true;

    const update = async () => {
      const event = ct.roomToLatestEvent.read.get(roomId);
      const info = await extractMessageInfo(event);
      if (active) {
        setLastMessage(info);
      }
    };

    update();

    const unsubscribe = ct.roomToLatestEvent.subscribe(update);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [ct, roomId, extractMessageInfo]);

  return lastMessage;
};
