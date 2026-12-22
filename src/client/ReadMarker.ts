/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import to from 'await-to-js';
import { MatrixRequest, parseMatrixResp } from 'neurone/lib/matrix-request';
import { ClientEvent, MessageEventWithoutRoomId, ReceiptType } from 'neurone/lib/api/types';
import {
  getMessages,
  GetMessagesOK,
  postReceiptEventId,
  PostReceiptEventIdOK,
} from 'neurone/lib/api/matrix/client/v3/rooms';
import { AsyncTaskQueue, MatrixRequestRetrier, sleep } from 'neurone/lib/utils';
import { getRelationsRelType } from 'neurone/lib/api/matrix/client/v1/rooms';
import { Storage } from './storage';
import { getReadReceiptId, ReadReceiptObject } from './storage/collections';
import { MessageEvent, ThreadId } from '../types/matrix/room';
import { RelationType } from '../types/matrix/common';
import { rContent, rRelatesTo } from './reader';

const SUPPORTED_TIMELINE_TYPES = new Set<string>([
  MessageEvent.RoomMessage,
  MessageEvent.RoomMessageEncrypted,
  MessageEvent.Sticker,
]);

// A main-thread read receipt must point to a real main-timeline message.
// Relation events such as reactions (m.annotation), edits (m.replace) or
// references are returned by /messages too, but the server rejects a "main"
// receipt for them ("event_id ... is not related to thread main").
const isMainTimelineEvent = (event: ClientEvent): boolean => {
  if ('state_key' in event) return false;
  if (!SUPPORTED_TIMELINE_TYPES.has(event.type)) return false;
  return rRelatesTo.relType(rContent.relatesTo(event.content)) === undefined;
};

export class ReadMarker {
  private readonly queue = new AsyncTaskQueue();

  static hasUnread = (
    receipt: ReadReceiptObject,
    event: MessageEventWithoutRoomId,
    userId: string
  ) => receipt && receipt.ts < event.origin_server_ts && event.sender !== userId;

  constructor(
    private readonly storage: Storage,
    private readonly request: MatrixRequest,
    private readonly userId: string
  ) {}

  public async markAsRead(
    roomId: string,
    receiptType: ReceiptType,
    eventId?: string,
    threadId?: string
  ): Promise<void> {
    await this.queue.enqueue(() => this.read(roomId, receiptType, eventId, threadId));
  }

  private async read(
    roomId: string,
    receiptType: ReceiptType,
    eventId?: string,
    threadId?: string
  ): Promise<void> {
    const retrier = new MatrixRequestRetrier(sleep);

    const [, latestEventId] = await to(this.fetchTrueLatestEventId(roomId, threadId));

    const targetEventId = latestEventId ?? eventId;

    if (!targetEventId) return;

    // Clear locally only once we have a target for the requested timeline.
    // In particular, a thread reply must never be written as the main receipt:
    // Synapse rejects a "main" receipt for an event related to a thread.
    await this.updateStore(roomId, receiptType, targetEventId, threadId);

    const endpoint = postReceiptEventId({
      pathParams: { roomId, receiptType, eventId: targetEventId },
      body: {
        thread_id: threadId ?? ThreadId.Main,
      },
    });

    const response = await retrier.execute(() => this.request(endpoint));
    const [err] = await parseMatrixResp<PostReceiptEventIdOK>(response);
    if (err) {
      throw err.data.error ?? err.data.errcode ?? 'Unknown Error';
    }
  }

  // fetch the actual latest event from the server.
  // our store JoinRoomLatestEvent only keep event that
  // we render in timeline, and it might not be the true latest event
  private async fetchTrueLatestEventId(
    roomId: string,
    threadId?: string
  ): Promise<string | undefined> {
    const resp = await this.request(
      threadId
        ? getRelationsRelType({
            pathParams: {
              roomId,
              eventId: threadId,
              relType: RelationType.Thread,
            },
            searchParams: {
              dir: 'b',
              limit: 1,
            },
          })
        : getMessages({
            pathParams: { roomId },
            // The latest room events are often thread replies or relations
            // (reactions, edits). Fetch message events and pick the newest
            // actual main-timeline message so the "main" receipt is accepted.
            searchParams: {
              limit: 50,
              dir: 'b',
              filter: JSON.stringify({ types: Array.from(SUPPORTED_TIMELINE_TYPES) }),
            },
          })
    );
    const [err, result] = await parseMatrixResp<GetMessagesOK>(resp);
    if (err) return undefined;

    if (!threadId) {
      // Do not rely on chunk ordering here: pick the newest main-timeline
      // event by timestamp in the fetched page.
      let latestMainEvent: ClientEvent | undefined;
      result.chunk.forEach((event) => {
        if (!event || !isMainTimelineEvent(event)) return;
        if (!latestMainEvent || event.origin_server_ts > latestMainEvent.origin_server_ts) {
          latestMainEvent = event;
        }
      });
      return latestMainEvent?.event_id;
    }

    const latestEvent = result.chunk.pop();
    return latestEvent?.event_id;
  }

  private async updateStore(
    roomId: string,
    receiptType: ReceiptType,
    eventId: string,
    threadId?: string
  ) {
    const id = getReadReceiptId(roomId, this.userId, threadId ?? ThreadId.Main);
    const receipt: ReadReceiptObject = {
      id,
      roomId,
      userId: this.userId,
      type: receiptType,
      eventId,
      ts: Date.now(),
      threadId: threadId ?? ThreadId.Main,
    };

    await this.storage.readReceipt.write.put(receipt);
  }
}
