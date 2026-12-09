/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Box, Text, config } from 'folds';
import { isKeyHotkey } from 'is-hotkey';
import { putRedact } from 'neurone/lib/api/matrix/client/v3/rooms';
import { parseMatrixResp, printMatrixError } from 'neurone/lib/matrix-request';
import { useEditor } from '../../components/editor';
import { RoomInputPlaceholder } from './RoomInputPlaceholder';
import { RoomTimeline } from './RoomTimeline';
import { RoomTombstone } from './RoomTombstone';
import { RoomInput } from './RoomInput';
import { RoomViewFollowing } from './RoomViewFollowing';
import { Page } from '../../components/page';
import { useSetting } from '../../state/hooks/settings';
import { useRoom } from '../../hooks/useRoom';
import { useObservableValue } from '../../hooks/useObservableValue';
import { useClient } from '../../hooks/useClient';
import { Timeline } from '../../../client/room';
import { useEditorAutoFocus } from './hooks/useEditorAutoFocus';
import { FollowingMembersPlaceholder } from './components';
import { useCanMessage } from './hooks/useCanMessage';
import { useMarkAsRead } from '../../hooks/useMarkAsRead';
import { useEscToReadRoom } from './hooks/useEscToRead';
import { useMessageSelection } from '../../state/hooks/messageSelection';
import { useOpenForwardDialog } from '../../state/hooks/forwardDialog';
import { MessageSelectionBar } from './MessageSelectionBar';
import { useRoomCreators } from '../../hooks/useRoomCreators';
import { usePowerLevelsContext } from '../../hooks/usePowerLevels';
import { useRoomPermissions } from '../../hooks/useRoomPermissions';
import { MessageEvent } from '../../../types/matrix/room';
import { pluralMessages } from '../../utils/i18n';
import { useKeyDown } from '../../hooks/useKeyDown';

type RoomViewProps = {
  eventId?: string;
  threadFocusRef: MutableRefObject<boolean>;
  timeline: Timeline;
};
export function RoomView({ eventId, timeline, threadFocusRef }: RoomViewProps) {
  const roomInputRef = useRef<HTMLDivElement>(null);
  const roomViewRef = useRef<HTMLDivElement>(null);

  const [hideActivity] = useSetting('hideActivity');

  const roomId = useRoom();
  const editor = useEditor();
  const ct = useClient();

  const roomToReplacement = useObservableValue(ct.roomToReplacement);
  const replacementRoom = roomToReplacement.get(roomId);

  const canMessage = useCanMessage();
  useEditorAutoFocus(editor, threadFocusRef, false);

  const markAsRead = useMarkAsRead(roomId);
  useEscToReadRoom(threadFocusRef, markAsRead);

  // Message selection state
  const selection = useMessageSelection(roomId);
  const { selected, isActive: isSelectionActive, clear: clearSelection, retain } = selection;
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | undefined>();
  const openForwardDialog = useOpenForwardDialog();

  // Clear selection when switching rooms
  useEffect(() => {
    clearSelection();
    return () => {
      clearSelection();
    };
  }, [roomId, clearSelection]);

  // ESC to clear selection
  useKeyDown(
    window,
    useCallback(
      (evt) => {
        if (!isSelectionActive) return;
        if (isKeyHotkey('escape', evt)) {
          clearSelection();
        }
      },
      [isSelectionActive, clearSelection]
    )
  );

  const creators = useRoomCreators(roomId);
  const powerLevels = usePowerLevelsContext();
  const permissions = useRoomPermissions(creators, powerLevels);

  const canRedact = permissions.action('redact', ct.session.userId);
  const canDeleteOwn = permissions.event(MessageEvent.RoomRedaction, ct.session.userId);
  const canDeleteSelected =
    selected.length > 0 &&
    selected.every(
      (evt) =>
        !timeline?.relations.redacted.read.has(evt.event_id) &&
        (canRedact || (canDeleteOwn && evt.sender === ct.session.userId))
    );

  const handleDeleteSelected = useCallback(
    async (reason: string) => {
      if (deleting) return;
      const events = [...selected];
      if (events.length === 0) return;
      setDeleting(true);
      setDeleteError(undefined);
      try {
        const trimmedReason = reason.trim();
        const results = await Promise.allSettled(
          events.map(async (evt) => {
            const selectedEventId = evt.event_id;
            if (!selectedEventId) throw new Error('Сообщение без event ID');
            const resp = await ct.requestAuthJSON(
              putRedact({
                pathParams: { roomId, eventId: selectedEventId, txnId: ct.getTxnId() },
                body: trimmedReason ? { reason: trimmedReason } : undefined,
              })
            );
            const [err] = await parseMatrixResp(resp);
            if (err) {
              throw new Error(printMatrixError(err));
            }
          })
        );

        const failedIds = results
          .map((res, index) => (res.status === 'rejected' ? events[index].event_id : undefined))
          .filter((id): id is string => Boolean(id));

        retain(failedIds);

        if (failedIds.length > 0) {
          setDeleteError(
            `Не удалось удалить ${pluralMessages(failedIds.length)}. Проверьте права в комнате.`
          );
        }
      } finally {
        setDeleting(false);
      }
    },
    [deleting, ct, roomId, selected, retain]
  );

  const handleForwardSelected = useCallback(() => {
    if (selected.length === 0) return;
    const events = [...selected].sort((a, b) => a.origin_server_ts - b.origin_server_ts);
    openForwardDialog({ eventsToForward: events, roomId });
    clearSelection();
  }, [roomId, selected, openForwardDialog, clearSelection]);

  return (
    <Page ref={roomViewRef}>
      <Box grow="Yes" direction="Column">
        {timeline && (
          <RoomTimeline
            key={roomId}
            eventId={eventId}
            roomInputRef={roomInputRef}
            editor={editor}
            timeline={timeline}
          />
        )}
      </Box>
      <Box shrink="No" direction="Column">
        {isSelectionActive ? (
          <MessageSelectionBar
            roomId={roomId}
            deleting={deleting}
            deleteError={deleteError}
            canDelete={canDeleteSelected}
            onDelete={handleDeleteSelected}
            onForward={handleForwardSelected}
          />
        ) : (
          <div style={{ padding: `0 ${config.space.S400}` }}>
            {replacementRoom ? (
              <RoomTombstone roomId={roomId} replacementRoomId={replacementRoom} />
            ) : (
              <>
                {canMessage && (
                  <RoomInput editor={editor} fileDropContainerRef={roomViewRef} ref={roomInputRef} />
                )}
                {!canMessage && (
                  <RoomInputPlaceholder
                    style={{ padding: config.space.S200 }}
                    alignItems="Center"
                    justifyContent="Center"
                  >
                    <Text align="Center">You do not have permission to post in this room</Text>
                  </RoomInputPlaceholder>
                )}
              </>
            )}
          </div>
        )}
        {!isSelectionActive && (hideActivity ? <FollowingMembersPlaceholder /> : <RoomViewFollowing />)}
      </Box>
    </Page>
  );
}
