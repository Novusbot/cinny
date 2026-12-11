/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import to from 'await-to-js';
import { MatrixRequest, parseMatrixResp } from 'neurone/lib/matrix-request';
import { MessageEventWithoutRoomId, ReceiptType } from 'neurone/lib/api/types';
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
import { ThreadId } from '../types/matrix/room';
import { RelationType } from '../types/matrix/common';
import { readDebug } from '../util/readDebug';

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
    readDebug('ReadMarker.read:start', { roomId, receiptType, eventId, threadId });

    const retrier = new MatrixRequestRetrier(sleep);

    // clear locally, sending thread event receipt with "main" as threadId errors.
    if (eventId) await this.updateStore(roomId, receiptType, eventId, threadId);

    const [fetchErr, latestEventId] = await to(this.fetchTrueLatestEventId(roomId, threadId));

    const targetEventId = latestEventId ?? eventId;

    readDebug('ReadMarker.read:target', {
      roomId,
      threadId,
      eventId,
      latestEventId,
      fetchError: fetchErr ? String(fetchErr) : undefined,
      targetEventId,
    });

    if (!targetEventId) {
      readDebug('ReadMarker.read:abort-no-target', { roomId, threadId });
      return;
    }

    const endpoint = postReceiptEventId({
      pathParams: { roomId, receiptType, eventId: targetEventId },
      body: {
        thread_id: threadId ?? ThreadId.Main,
      },
    });

    try {
      const response = await retrier.execute(() => this.request(endpoint));
      const [err] = await parseMatrixResp<PostReceiptEventIdOK>(response);
      if (err) {
        readDebug('ReadMarker.read:server-error', {
          roomId,
          threadId,
          targetEventId,
          error: err.data.error ?? err.data.errcode ?? 'Unknown Error',
        });
        throw err.data.error ?? err.data.errcode ?? 'Unknown Error';
      }
      readDebug('ReadMarker.read:sent', { roomId, threadId, targetEventId, receiptType });
    } catch (error) {
      readDebug('ReadMarker.read:failed', {
        roomId,
        threadId,
        targetEventId,
        receiptType,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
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
            searchParams: { limit: 1, dir: 'b' },
          })
    );
    const [err, result] = await parseMatrixResp<GetMessagesOK>(resp);
    if (err) return undefined;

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
