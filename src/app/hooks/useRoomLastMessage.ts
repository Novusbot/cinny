/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageEventWithoutRoomId } from 'neurone/lib/api/types';
import { useClient } from './useClient';
import { useMediaAuthentication } from './useMediaAuthentication';
import { mxcToHttp } from '../../client/mxcToHttp';
import { roomMemberContentAvatarUrl, roomMemberContentDisplayname } from '../utils/room';
import { getMxIdLocalPart } from '../utils/matrix';
import { getJoinRoomMemberId } from '../../client/storage/collections';
import {
  EventDecryptionError,
  EventDecryptionIdle,
  EventDecryptionSuccess,
} from '../../client/decryption';

export interface LastMessageInfo {
  senderPrefix: string | null;
  senderAvatarUrl: string | null;
  text: string;
  timestamp: Date | null;
}

const formatMessageBody = (event: MessageEventWithoutRoomId): string | undefined => {
  const content = event.content as any;
  const msgtype = content?.msgtype;

  if (msgtype === 'm.image') {
    return '📷 Фото';
  }
  if (msgtype === 'm.video') {
    return '🎥 Видео';
  }
  if (msgtype === 'm.audio') {
    return '🎵 Аудио';
  }
  if (msgtype === 'm.file') {
    return '📎 Файл';
  }
  if (msgtype === 'm.location') {
    return '📍 Геолокация';
  }
  if (event.type === 'm.sticker') {
    return 'Стикер';
  }
  if (content?.body) {
    return content.body;
  }
  return undefined;
};

export const useRoomLastMessage = (
  roomId: string,
  isDirect?: boolean
): LastMessageInfo | undefined => {
  const ct = useClient();
  const useAuthentication = useMediaAuthentication();
  const { userId: myUserId, baseUrl } = ct.session;

  const [lastMessage, setLastMessage] = useState<LastMessageInfo | undefined>();
  const activeRef = useRef(true);
  const decryptionUnsubRef = useRef<(() => void) | undefined>();

  const extractMessageInfo = useCallback(
    async (event: MessageEventWithoutRoomId | undefined): Promise<LastMessageInfo | undefined> => {
      if (!event) {
        decryptionUnsubRef.current?.();
        decryptionUnsubRef.current = undefined;
        return undefined;
      }

      const { type } = event;
      let body: string | undefined;

      if (type === 'm.room.encrypted') {
        const encEvent = ct.decryption.decryptableMessageEvent(roomId, event);
        const currentDecryption = encEvent.decryption.read;

        let decrypted: MessageEventWithoutRoomId | undefined;

        if (currentDecryption instanceof EventDecryptionSuccess) {
          decrypted = currentDecryption.event;
        } else {
          // If idle, trigger decryption in background without blocking
          if (currentDecryption instanceof EventDecryptionIdle) {
            encEvent.decrypt();
          }

          // Subscribe once for success; unsubscribe immediately upon success or error
          decryptionUnsubRef.current?.();
          const unsub = encEvent.decryption.subscribe((status) => {
            if (status instanceof EventDecryptionSuccess) {
              unsub();
              decryptionUnsubRef.current = undefined;
              if (activeRef.current) {
                extractMessageInfo(event).then((info) => {
                  if (activeRef.current) setLastMessage(info);
                });
              }
            } else if (status instanceof EventDecryptionError) {
              unsub();
              decryptionUnsubRef.current = undefined;
            }
          });
          decryptionUnsubRef.current = unsub;
        }

        if (decrypted) {
          body = formatMessageBody(decrypted);
        }
        if (!body) {
          body = '🔒 Зашифрованное сообщение';
        }
      } else {
        decryptionUnsubRef.current?.();
        decryptionUnsubRef.current = undefined;

        body = formatMessageBody(event);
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
    activeRef.current = true;
    let lastProcessedEventId: string | undefined;

    const update = async () => {
      const event = ct.roomToLatestEvent.read.get(roomId);
      if (event?.event_id === lastProcessedEventId && lastProcessedEventId !== undefined) {
        return;
      }
      lastProcessedEventId = event?.event_id;
      const info = await extractMessageInfo(event);
      if (activeRef.current) {
        setLastMessage(info);
      }
    };

    update();

    const unsubscribe = ct.roomToLatestEvent.subscribe(update);
    return () => {
      activeRef.current = false;
      unsubscribe();
      decryptionUnsubRef.current?.();
      decryptionUnsubRef.current = undefined;
    };
  }, [ct, roomId, extractMessageInfo]);

  return lastMessage;
};
