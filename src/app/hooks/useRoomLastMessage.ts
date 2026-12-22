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
import { redacted } from '../../client/room/relations';
import { Timeline } from '../../client/room';
import { formattedBodyToPreviewText } from '../utils/messagePreview';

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
  const body = content?.body;
  if (typeof body === 'string' && /\S/.test(body)) {
    return body;
  }
  return formattedBodyToPreviewText(content?.formatted_body);
};

const isRedacted = (
  event: MessageEventWithoutRoomId,
  redactedSet?: ReadonlySet<string> | Set<string>
): boolean => {
  return (
    redacted(event) ||
    Boolean(redactedSet?.has(event.event_id)) ||
    !event.content ||
    typeof event.content !== 'object' ||
    Object.keys(event.content).length === 0
  );
};

export const useRoomLastMessage = (roomId: string): LastMessageInfo | undefined => {
  const ct = useClient();

  const [lastMessage, setLastMessage] = useState<LastMessageInfo | undefined>();
  const activeRef = useRef(true);
  const decryptionUnsubRef = useRef<(() => void) | undefined>();
  const currentEventIdRef = useRef<string | undefined>(undefined);

  const clearDecryptionSub = useCallback(() => {
    decryptionUnsubRef.current?.();
    decryptionUnsubRef.current = undefined;
  }, []);

  const extractMessageInfo = useCallback(
    (event: MessageEventWithoutRoomId | undefined): LastMessageInfo | undefined => {
      if (!event) {
        clearDecryptionSub();
        return undefined;
      }

      const { type } = event;
      let body: string | undefined;

      if (type === 'm.room.encrypted') {
        const encEvent = ct.decryption.decryptableMessageEvent(roomId, event);
        const currentDecryption = encEvent.decryption.read;

        let decrypted: MessageEventWithoutRoomId | undefined;

        if (currentDecryption instanceof EventDecryptionSuccess) {
          clearDecryptionSub();
          decrypted = currentDecryption.event;
        } else {
          // If idle, trigger decryption in background without blocking
          if (currentDecryption instanceof EventDecryptionIdle) {
            encEvent.decrypt();
          }

          // Subscribe once for success; unsubscribe immediately upon success or error
          clearDecryptionSub();
          const unsub = encEvent.decryption.subscribe((status) => {
            if (status instanceof EventDecryptionSuccess) {
              unsub();
              if (decryptionUnsubRef.current === unsub) {
                decryptionUnsubRef.current = undefined;
              }
              if (activeRef.current && currentEventIdRef.current === event.event_id) {
                const info = extractMessageInfo(event);
                if (activeRef.current && info) setLastMessage(info);
              }
            } else if (status instanceof EventDecryptionError) {
              unsub();
              if (decryptionUnsubRef.current === unsub) {
                decryptionUnsubRef.current = undefined;
              }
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
        clearDecryptionSub();

        body = formatMessageBody(event);
      }

      if (!body) return undefined;

      return {
        senderId: event.sender ?? null,
        text: body.replace(/\n/g, ' '),
        timestamp: event.origin_server_ts ? new Date(event.origin_server_ts) : null,
      };
    },
    [ct, roomId, clearDecryptionSub]
  );

  useEffect(() => {
    activeRef.current = true;
    let hasProcessed = false;
    let lastProcessedEventId: string | undefined;

    let timelineUnsubs: (() => void)[] = [];

    const clearTimelineSubs = () => {
      timelineUnsubs.forEach((unsub) => unsub());
      timelineUnsubs = [];
    };

    let currentTimeline: Timeline | undefined;

    const update = () => {
      let event = ct.roomToLatestEvent.read.get(roomId);
      const timeline = ct.roomToTimeline.read.get(roomId);
      const redactedSet = timeline?.relations.redacted.read;

      if (!event || isRedacted(event, redactedSet)) {
        if (timeline) {
          const events = timeline.batch.read.messages.events;
          let prevEvent: MessageEventWithoutRoomId | undefined;
          for (let i = events.length - 1; i >= 0; i -= 1) {
            const ev = events[i];
            if (!isRedacted(ev, redactedSet)) {
              prevEvent = ev;
              break;
            }
          }
          event = prevEvent;
        } else {
          event = undefined;
        }
      }

      if (hasProcessed && event?.event_id === lastProcessedEventId) {
        return;
      }
      hasProcessed = true;
      lastProcessedEventId = event?.event_id;
      currentEventIdRef.current = event?.event_id;
      const info = extractMessageInfo(event);
      if (activeRef.current) {
        setLastMessage(info);
      }
    };

    const attachTimeline = (timeline: Timeline | undefined) => {
      if (timeline === currentTimeline) return;
      clearTimelineSubs();
      currentTimeline = timeline;
      if (timeline) {
        timelineUnsubs.push(
          timeline.relations.redacted.subscribe(update),
          timeline.batch.subscribe(update)
        );
      }
    };

    const onTimelineChange = () => {
      const timeline = ct.roomToTimeline.read.get(roomId);
      attachTimeline(timeline);
      update();
    };

    attachTimeline(ct.roomToTimeline.read.get(roomId));
    update();

    const unsubscribe = ct.roomToLatestEvent.subscribe(update);
    const unsubRoomToTimeline = ct.roomToTimeline.subscribe(onTimelineChange);

    return () => {
      activeRef.current = false;
      unsubscribe();
      unsubRoomToTimeline();
      clearTimelineSubs();
      clearDecryptionSub();
    };
  }, [ct, roomId, extractMessageInfo, clearDecryptionSub]);

  return lastMessage;
};
