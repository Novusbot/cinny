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
import {
  EventDecryptionError,
  EventDecryptionIdle,
  EventDecryptionSuccess,
} from '../../client/decryption';

export interface LastMessageInfo {
  senderId: string | null;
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
  roomId: string
): LastMessageInfo | undefined => {
  const ct = useClient();

  const [lastMessage, setLastMessage] = useState<LastMessageInfo | undefined>();
  const activeRef = useRef(true);
  const decryptionUnsubRef = useRef<(() => void) | undefined>();

  const extractMessageInfo = useCallback(
    (event: MessageEventWithoutRoomId | undefined): LastMessageInfo | undefined => {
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
                const info = extractMessageInfo(event);
                if (activeRef.current && info) setLastMessage(info);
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

      return {
        senderId: event.sender ?? null,
        text: body.replace(/\n/g, ' '),
        timestamp: event.origin_server_ts ? new Date(event.origin_server_ts) : null,
      };
    },
    [ct, roomId]
  );

  useEffect(() => {
    activeRef.current = true;
    let lastProcessedEventId: string | undefined;

    const update = () => {
      const event = ct.roomToLatestEvent.read.get(roomId);
      if (event?.event_id === lastProcessedEventId && lastProcessedEventId !== undefined) {
        return;
      }
      lastProcessedEventId = event?.event_id;
      const info = extractMessageInfo(event);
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
