/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { useCallback, useRef } from 'react';
import { Box, Line } from 'folds';
import { useNavigate, useParams } from 'react-router-dom';
import { useAtomValue } from 'jotai';
import { isKeyHotkey } from 'is-hotkey';
import { RoomView } from './RoomView';
import { MembersDrawer } from './MembersDrawer';
import { ScreenSize, useScreenSizeContext } from '../../hooks/useScreenSize';
import { useSetting } from '../../state/hooks/settings';
import {
  PowerLevelsContextProvider,
  usePowerLevels,
  usePowerLevelsState,
} from '../../hooks/usePowerLevels';
import { useRoom } from '../../hooks/useRoom';
import { RoomMembersAPIProvider, useCreateRoomMembersAPI } from '../../hooks/useRoomMembers';
import {
  PowerLevelTagsContextProvider,
  usePowerLevelTags,
  usePowerLevelTagsState,
} from '../../hooks/usePowerLevelTags';
import { usePendingMemberLoader, usePendingMembers } from '../../hooks/usePendingMembers';
import { useObservableValue, useObservableValueOptionally } from '../../hooks/useObservableValue';
import { useClient } from '../../hooks/useClient';
import { ThreadView } from './thread-view';
import { TimelineViewProvider } from './hooks/useTimeline';
import { RoomViewHeader } from './RoomViewHeader';
import { useCallMembers, useCallSession } from '../../hooks/useCall';
import { useCallEmbed } from '../../hooks/useCallEmbed';
import { callChatAtom } from '../../state/callEmbed';
import { isCallRoom } from '../../utils/room';
import { CallChatView } from './CallChatView';
import { CallView } from '../call/CallView';
import { CanMessageProvider } from './hooks/useCanMessage';
import { useKeyDown } from '../../hooks/useKeyDown';
import { useMacNavigation } from '../../hooks/useMacNavigation';
import { hasOpenDialogsAtom } from '../../state/navigationStack';
import { getHomePath } from '../../pages/pathUtils';
import { useMarkAsRead } from '../../hooks/useMarkAsRead';
import { useMessageSelection } from '../../state/hooks/messageSelection';

export function Room() {
  const { eventId } = useParams();
  const ct = useClient();
  const roomId = useRoom();
  const roomToTimeline = useObservableValue(ct.roomToTimeline);

  const timeline = roomToTimeline.get(roomId);
  const activeThread = useObservableValueOptionally(timeline?.activeThread);
  const threads = useObservableValueOptionally(timeline?.threads);
  const threadTimeline = activeThread ? threads?.get(activeThread.rootId) : undefined;
  const threadFocusRef = useRef<boolean>(false);

  const callSession = useCallSession(roomId);
  const callMembers = useCallMembers(callSession);
  const callEmbed = useCallEmbed();
  const chat = useAtomValue(callChatAtom);

  const [isDrawer] = useSetting('isPeopleDrawer');
  const screenSize = useScreenSizeContext();
  const powerLevelStateResult = usePowerLevelsState(roomId);
  const powerLevels = usePowerLevels(powerLevelStateResult.value);
  const powerLevelTagsStateResult = usePowerLevelTagsState(roomId);
  const powerLevelTags = usePowerLevelTags(powerLevels, powerLevelTagsStateResult.value);
  const membersAPI = useCreateRoomMembersAPI(roomId);
  const membersPending = usePendingMembers(roomId);
  usePendingMemberLoader(roomId, membersPending);

  const callView =
    callEmbed?.roomId === roomId ||
    isCallRoom(ct.roomToType.read.get(roomId)) ||
    callMembers.length > 0;

  const navigate = useNavigate();
  const hasOpenDialogs = useAtomValue(hasOpenDialogsAtom);
  const markAsRead = useMarkAsRead(roomId);

  const selection = useMessageSelection(roomId);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  const activeThreadRef = useRef(activeThread);
  activeThreadRef.current = activeThread;

  // macOS trackpad/mouse swipe navigation
  useMacNavigation(
    useCallback(() => {
      // Priority 2: If message selection is active, clear it and consume swipe
      if (selectionRef.current.isActive) {
        selectionRef.current.clear();
        return true;
      }
      // Priority 3: If thread is open, close it and consume swipe
      if (activeThreadRef.current) {
        timeline?.closeThread();
        return true;
      }
      return false; // Allow navigation home
    }, [timeline])
  );

  // Hierarchical ESC key handling
  useKeyDown(
    window,
    useCallback(
      (evt: KeyboardEvent) => {
        if (isKeyHotkey('escape', evt)) {
          // Priority 1: Modal dialogs
          if (hasOpenDialogs) {
            return;
          }

          // Priority 2: Message selection mode active -> clear selection
          if (selectionRef.current.isActive) {
            selectionRef.current.clear();
            return;
          }

          // Priority 3: Thread open -> close thread
          if (activeThreadRef.current) {
            timeline?.closeThread();
            return;
          }

          // Priority 4: Navigate home
          markAsRead();
          navigate(getHomePath(), { replace: false });
        }
      },
      [hasOpenDialogs, timeline, markAsRead, navigate]
    )
  );

  return (
    <RoomMembersAPIProvider value={membersAPI}>
      <PowerLevelsContextProvider value={powerLevels}>
        <PowerLevelTagsContextProvider value={powerLevelTags}>
          <CanMessageProvider>
            {timeline && (
              <Box grow="Yes">
                <TimelineViewProvider value={timeline}>
                  {callView && (screenSize === ScreenSize.Desktop || !chat) && (
                    <Box grow="Yes" direction="Column">
                      <RoomViewHeader callView />
                      <Box grow="Yes">
                        <CallView />
                      </Box>
                    </Box>
                  )}
                  {!callView && !(threadTimeline && screenSize !== ScreenSize.Desktop) && (
                    <Box grow="Yes" direction="Column">
                      <RoomViewHeader />
                      <Box grow="Yes">
                        <RoomView
                          key={roomId}
                          threadFocusRef={threadFocusRef}
                          timeline={timeline}
                          eventId={eventId}
                        />
                      </Box>
                    </Box>
                  )}
                </TimelineViewProvider>

                {callView && chat && !threadTimeline && (
                  <TimelineViewProvider value={timeline}>
                    {screenSize === ScreenSize.Desktop && (
                      <Line variant="Background" direction="Vertical" size="300" />
                    )}
                    <CallChatView>
                      <RoomView
                        key={roomId}
                        threadFocusRef={threadFocusRef}
                        timeline={timeline}
                        eventId={eventId}
                      />
                    </CallChatView>
                  </TimelineViewProvider>
                )}

                {threadTimeline && (
                  <TimelineViewProvider key={threadTimeline.threadId} value={threadTimeline}>
                    {screenSize === ScreenSize.Desktop && (
                      <Line variant="Background" direction="Vertical" size="300" />
                    )}
                    <ThreadView
                      threadTimeline={threadTimeline}
                      eventId={activeThread?.eventId}
                      threadFocusRef={threadFocusRef}
                      requestClose={() => timeline.closeThread()}
                    />
                  </TimelineViewProvider>
                )}
                {!threadTimeline && !callView && screenSize === ScreenSize.Desktop && isDrawer && (
                  <>
                    <Line variant="Background" direction="Vertical" size="300" />
                    <MembersDrawer key={roomId} />
                  </>
                )}
              </Box>
            )}
          </CanMessageProvider>
        </PowerLevelTagsContextProvider>
      </PowerLevelsContextProvider>
    </RoomMembersAPIProvider>
  );
}
