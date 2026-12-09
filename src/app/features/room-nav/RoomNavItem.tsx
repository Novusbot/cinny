/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { MouseEventHandler, forwardRef, useEffect, useState } from 'react';
import {
  Avatar,
  Box,
  Icon,
  IconButton,
  Icons,
  Text,
  Menu,
  MenuItem,
  config,
  PopOut,
  toRem,
  Line,
  RectCords,
  Badge,
  Spinner,
} from 'folds';
import { useFocusWithin, useHover } from 'react-aria';
import FocusTrap from 'focus-trap-react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { NavItem, NavItemContent, NavItemOptions, NavLink } from '../../components/nav';
import { UnreadBadge, UnreadBadgeCenter } from '../../components/unread-badge';
import { RoomAvatar, RoomIcon } from '../../components/room-avatar';
import { nameInitials } from '../../utils/common';
import { getPowerLevels, usePowerLevels, usePowerLevelsState } from '../../hooks/usePowerLevels';
import { copyToClipboard } from '../../utils/dom';
import { UseStateProvider } from '../../components/UseStateProvider';
import { LeaveRoomPrompt } from '../../components/leave-room-prompt';
import { useRoomTypingMember } from '../../hooks/useRoomTypingMembers';
import { TypingIndicator } from '../../components/typing-indicator';
import { stopPropagation } from '../../utils/keyboard';
import { getMatrixToRoom } from '../../plugins/matrix-to';
import { getViaServers } from '../../plugins/via-servers';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { useOpenRoomSettings } from '../../state/hooks/roomSettings';
import { useSpaceOptionally } from '../../hooks/useSpace';
import {
  getRoomNotificationModeIcon,
  RoomNotificationMode,
} from '../../hooks/useRoomsNotificationPreferences';
import { RoomNotificationModeSwitcher } from '../../components/RoomNotificationSwitcher';
import { useRoomCreators } from '../../hooks/useRoomCreators';
import { getRoomPermissionsAPI, useRoomPermissions } from '../../hooks/useRoomPermissions';
import { InviteUserPrompt } from '../../components/invite-user-prompt';
import { JoinRule, StateEvent } from '../../../types/matrix/room';
import { useClient } from '../../hooks/useClient';
import { mxcToHttp } from '../../../client/mxcToHttp';
import { TotalNotifications } from '../../state/hooks/roomNotifications';
import { callChatAtom } from '../../state/callEmbed';
import { useCallMembers, useCallSession } from '../../hooks/useCall';
import { useCallEmbed, useCallStart } from '../../hooks/useCallEmbed';
import { useCallPreferencesAtom } from '../../state/hooks/callPreferences';
import { useAutoDiscoveryInfo } from '../../hooks/useAutoDiscoveryInfo';
import { livekitSupport } from '../../hooks/useLivekitSupport';
import { webRTCSupported } from '../../utils/rtc';
import { getJoinRoomStateId } from '../../../client/storage/collections';
import { isCallRoom } from '../../utils/room';
import { useMarkAsRead } from '../../hooks/useMarkAsRead';
import { useRoomLastMessage, LastMessageInfo } from '../../hooks/useRoomLastMessage';
import { useRoomMember } from '../../hooks/useRoomMember';
import { useUserProfile } from '../../hooks/useUserProfile';
import { getMxIdLocalPart } from '../../utils/matrix';
import { formatLastMessageTime } from '../../utils/formatTime';
import { useIsRoomPinned, useTogglePinRoom } from '../../state/hooks/pinnedRooms';
import { markedUnreadRoomsAtom, useIsRoomMarkedUnread } from '../../state/room/markedUnread';
import { setRoomMarkedUnread } from '../../utils/markedUnread';
import * as css from './styles.css';

type RoomNavItemMenuProps = {
  roomId: string;
  requestClose: () => void;
  notificationMode?: RoomNotificationMode;
  notifications?: TotalNotifications;
  unread?: boolean;
};
const RoomNavItemMenu = forwardRef<HTMLDivElement, RoomNavItemMenuProps>(
  ({ roomId, requestClose, notificationMode, notifications, unread }, ref) => {
    const ct = useClient();
    const { userId } = ct.session;
    const powerLevelState = usePowerLevelsState(roomId);
    const powerLevels = usePowerLevels(powerLevelState.value);
    const creators = useRoomCreators(roomId);

    const permissions = useRoomPermissions(creators, powerLevels);
    const canInvite = permissions.action('invite', userId);
    const openRoomSettings = useOpenRoomSettings();
    const spaceId = useSpaceOptionally();
    const markAsRead = useMarkAsRead(roomId);
    const isPinned = useIsRoomPinned(roomId);
    const togglePin = useTogglePinRoom(roomId);
    const isMarkedUnread = useIsRoomMarkedUnread(roomId);
    const setMarkedRooms = useSetAtom(markedUnreadRoomsAtom);
    const unreadOrNotification = (notifications && notifications.count > 0) || unread || isMarkedUnread;

    const [invitePrompt, setInvitePrompt] = useState(false);

    const handleToggleRead = () => {
      if (unreadOrNotification) {
        setMarkedRooms((prev) => {
          const next = new Set(prev);
          next.delete(roomId);
          return next;
        });
        setRoomMarkedUnread(ct, roomId, false);
        markAsRead();
      } else {
        setMarkedRooms((prev) => {
          const next = new Set(prev);
          next.add(roomId);
          return next;
        });
        setRoomMarkedUnread(ct, roomId, true);
      }
      requestClose();
    };

    const handleTogglePin = () => {
      togglePin();
      requestClose();
    };

    const handleInvite = () => {
      setInvitePrompt(true);
    };

    const handleCopyLink = () => {
      const alias = ct.roomToAlias.read.get(roomId);
      const viaServers = alias ? undefined : getViaServers(creators, powerLevels);
      copyToClipboard(getMatrixToRoom(alias ?? roomId, viaServers));
      requestClose();
    };

    const handleRoomSettings = () => {
      openRoomSettings(roomId, spaceId);
      requestClose();
    };

    return (
      <Menu ref={ref} style={{ maxWidth: toRem(160), width: '100vw' }}>
        {invitePrompt && (
          <InviteUserPrompt
            roomId={roomId}
            requestClose={() => {
              setInvitePrompt(false);
              requestClose();
            }}
          />
        )}
        <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
          <MenuItem
            onClick={handleToggleRead}
            size="300"
            after={
              <Icon
                size="100"
                src={unreadOrNotification ? Icons.CheckTwice : Icons.MessageUnread}
              />
            }
            radii="300"
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              {unreadOrNotification ? 'Mark as Read' : 'Mark as Unread'}
            </Text>
          </MenuItem>
          <MenuItem
            onClick={handleTogglePin}
            size="300"
            after={<Icon size="100" src={Icons.Pin} filled={isPinned} />}
            radii="300"
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              {isPinned ? 'Unpin' : 'Pin'}
            </Text>
          </MenuItem>
          <RoomNotificationModeSwitcher roomId={roomId} value={notificationMode}>
            {(handleOpen, opened, changing) => (
              <MenuItem
                size="300"
                after={
                  changing ? (
                    <Spinner size="100" variant="Secondary" />
                  ) : (
                    <Icon size="100" src={getRoomNotificationModeIcon(notificationMode)} />
                  )
                }
                radii="300"
                aria-pressed={opened}
                onClick={handleOpen}
              >
                <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                  Notifications
                </Text>
              </MenuItem>
            )}
          </RoomNotificationModeSwitcher>
        </Box>
        <Line variant="Surface" size="300" />
        <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
          <MenuItem
            onClick={handleInvite}
            variant="Primary"
            fill="None"
            size="300"
            after={<Icon size="100" src={Icons.UserPlus} />}
            radii="300"
            aria-pressed={invitePrompt}
            disabled={!canInvite}
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Invite
            </Text>
          </MenuItem>
          <MenuItem
            onClick={handleCopyLink}
            size="300"
            after={<Icon size="100" src={Icons.Link} />}
            radii="300"
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Copy Link
            </Text>
          </MenuItem>
          <MenuItem
            onClick={handleRoomSettings}
            size="300"
            after={<Icon size="100" src={Icons.Setting} />}
            radii="300"
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Room Settings
            </Text>
          </MenuItem>
        </Box>
        <Line variant="Surface" size="300" />
        <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
          <UseStateProvider initial={false}>
            {(promptLeave, setPromptLeave) => (
              <>
                <MenuItem
                  onClick={() => setPromptLeave(true)}
                  variant="Critical"
                  fill="None"
                  size="300"
                  after={<Icon size="100" src={Icons.ArrowGoLeft} />}
                  radii="300"
                  aria-pressed={promptLeave}
                >
                  <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                    Leave Room
                  </Text>
                </MenuItem>
                {promptLeave && (
                  <LeaveRoomPrompt
                    roomId={roomId}
                    onDone={requestClose}
                    onCancel={() => setPromptLeave(false)}
                  />
                )}
              </>
            )}
          </UseStateProvider>
        </Box>
      </Menu>
    );
  }
);

function CallChatToggle() {
  const [chat, setChat] = useAtom(callChatAtom);

  return (
    <IconButton
      onClick={() => setChat(!chat)}
      aria-pressed={chat}
      aria-label="Toggle Chat"
      variant="Background"
      fill="None"
      size="300"
      radii="300"
    >
      <Icon size="50" src={Icons.Message} filled={chat} />
    </IconButton>
  );
}

function LastMessageSenderAvatar({ avatarUrl, name }: { avatarUrl?: string | null; name: string }) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  if (avatarUrl && !imgFailed) {
    return (
      <img src={avatarUrl} alt="" className={css.SenderAvatar} onError={() => setImgFailed(true)} />
    );
  }

  return <span className={css.SenderInitials}>{nameInitials(name)}</span>;
}

function GroupSenderPrefix({ roomId, senderId }: { roomId: string; senderId: string }) {
  const ct = useClient();
  const { baseUrl } = ct.session;
  const useAuthentication = useMediaAuthentication();
  const { getName: getMemberName, getAvatar: getMemberAvatar } = useRoomMember(roomId, senderId);
  const userProfile = useUserProfile(senderId);

  const localPart = getMxIdLocalPart(senderId) || senderId;
  const memberName = getMemberName();
  const hasRealMemberName = Boolean(
    memberName && memberName !== localPart && memberName !== senderId
  );
  const name =
    (hasRealMemberName && memberName) || userProfile?.displayName?.trim() || memberName;

  const avatarMxc = getMemberAvatar() ?? userProfile?.avatarUrl;
  const avatarUrl = avatarMxc
    ? mxcToHttp(baseUrl, avatarMxc, useAuthentication).thumbnail({
        width: 32,
        height: 32,
      })
    : undefined;

  return (
    <>
      <LastMessageSenderAvatar avatarUrl={avatarUrl} name={name} />
      <span className={css.SenderName}>{name}: </span>
    </>
  );
}

function LastMessagePrefix({
  roomId,
  lastMessage,
  isDirect,
}: {
  roomId: string;
  lastMessage: LastMessageInfo;
  isDirect?: boolean;
}) {
  const ct = useClient();
  const myUserId = ct.session.userId;
  const senderId = lastMessage.senderId;

  if (!senderId) return null;

  if (senderId === myUserId) {
    return <span className={css.SenderPrefix}>Вы: </span>;
  }

  if (isDirect) {
    return null;
  }

  return <GroupSenderPrefix roomId={roomId} senderId={senderId} />;
}

type RoomNavItemProps = {
  roomId: string;
  roomName: string;
  avatarUrl?: string;
  selected: boolean;
  linkPath: string;
  joinRule?: JoinRule;
  notificationMode?: RoomNotificationMode;
  showAvatar?: boolean;
  notifications?: TotalNotifications;
  unread?: boolean;
  isDirect?: boolean;
};
export function RoomNavItem({
  roomId,
  roomName,
  avatarUrl,
  selected,
  showAvatar,
  notificationMode,
  linkPath,
  joinRule,
  notifications,
  unread,
  isDirect,
}: RoomNavItemProps) {
  const ct = useClient();
  const { baseUrl, userId } = ct.session;
  const useAuthentication = useMediaAuthentication();
  const [hover, setHover] = useState(false);
  const { hoverProps } = useHover({ onHoverChange: setHover });
  const { focusWithinProps } = useFocusWithin({ onFocusWithinChange: setHover });
  const [menuAnchor, setMenuAnchor] = useState<RectCords>();
  const typingMember = useRoomTypingMember(roomId).filter((uId) => uId !== userId);

  const handleContextMenu: MouseEventHandler<HTMLElement> = (evt) => {
    evt.preventDefault();
    setMenuAnchor({
      x: evt.clientX,
      y: evt.clientY,
      width: 0,
      height: 0,
    });
  };

  const handleOpenMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setMenuAnchor(evt.currentTarget.getBoundingClientRect());
  };

  const optionsVisible = hover || !!menuAnchor;
  const unreadOrNotification = (notifications && notifications.count > 0) || unread;
  const isPinned = useIsRoomPinned(roomId);
  const isDirectChat = isDirect || linkPath.startsWith('/direct/');
  const lastMessage = useRoomLastMessage(roomId);
  const time = formatLastMessageTime(lastMessage?.timestamp);
  const callSession = useCallSession(roomId);
  const callMembers = useCallMembers(callSession);
  const hasBadges =
    (!unreadOrNotification && !selected && typingMember.length > 0) ||
    unreadOrNotification ||
    notificationMode !== RoomNotificationMode.Unset ||
    callMembers.length > 0;
  const showMeta = Boolean(time || hasBadges);

  const startCall = useCallStart();
  const callEmbed = useCallEmbed();
  const callPref = useAtomValue(useCallPreferencesAtom());
  const autoDiscoveryInfo = useAutoDiscoveryInfo();

  const handleStartCall: MouseEventHandler<HTMLAnchorElement> = async (evt) => {
    const powerLevelsStateObj = await ct.storage.joinRoomState.read.get(
      getJoinRoomStateId(roomId, StateEvent.RoomPowerLevels, '')
    );
    const powerLevels = getPowerLevels(powerLevelsStateObj);
    const creators = ct.roomToCreators.read.get(roomId);
    const permissions = getRoomPermissionsAPI(creators, powerLevels);

    const hasCallPermission = permissions.stateEvent(
      StateEvent.GroupCallMemberPrefix,
      ct.session.userId
    );

    // Do not join if missing permissions or no livekit support or no webRTC support
    if (!hasCallPermission || !livekitSupport(autoDiscoveryInfo) || !webRTCSupported()) {
      return;
    }

    // Do not join if already in call
    if (callEmbed) {
      return;
    }
    // Start call in second click
    if (selected) {
      evt.preventDefault();
      startCall(roomId, callPref);
    }
  };

  return (
    <NavItem
      className={css.RoomTile}
      variant="Background"
      radii="400"
      highlight={unreadOrNotification}
      aria-selected={selected}
      data-hover={!!menuAnchor}
      onContextMenu={handleContextMenu}
      {...hoverProps}
      {...focusWithinProps}
    >
      <NavLink
        to={linkPath}
        onClick={isCallRoom(ct.roomToType.read.get(roomId)) ? handleStartCall : undefined}
      >
        <NavItemContent>
          <Box
            as="span"
            grow="Yes"
            alignItems="Center"
            gap="200"
            style={{ minWidth: 0, width: '100%' }}
          >
            <Avatar size="200" radii="400" style={{ flexShrink: 0 }}>
              {showAvatar ? (
                <RoomAvatar
                  roomId={roomId}
                  src={
                    avatarUrl &&
                    mxcToHttp(baseUrl, avatarUrl, useAuthentication).thumbnail({
                      width: 96,
                      height: 96,
                    })
                  }
                  alt={roomName}
                  renderFallback={() => (
                    <Text as="span" size="H6">
                      {nameInitials(roomName)}
                    </Text>
                  )}
                />
              ) : (
                <RoomIcon
                  style={{
                    opacity: unreadOrNotification ? config.opacity.P500 : config.opacity.P300,
                  }}
                  filled={selected}
                  size="100"
                  joinRule={joinRule}
                  roomType={ct.roomToType.read.get(roomId)}
                />
              )}
            </Avatar>
            <Box as="span" direction="Column" grow="Yes" style={{ minWidth: 0, gap: '2px' }}>
              <Box as="span" alignItems="Center" gap="100" style={{ minWidth: 0 }}>
                <Text
                  priority={unreadOrNotification ? '500' : '300'}
                  as="span"
                  size="Inherit"
                  truncate
                >
                  {roomName}
                </Text>
                {isPinned && (
                  <Icon
                    size="50"
                    src={Icons.Pin}
                    filled
                    style={{ flexShrink: 0, opacity: config.opacity.P300 }}
                  />
                )}
              </Box>
              {lastMessage && (
                <span className={css.MessagePreview}>
                  <LastMessagePrefix
                    roomId={roomId}
                    lastMessage={lastMessage}
                    isDirect={isDirectChat}
                  />
                  <span className={css.PreviewText}>{lastMessage.text}</span>
                </span>
              )}
            </Box>
            {!optionsVisible && showMeta && (
              <Box
                as="span"
                direction="Column"
                alignItems="End"
                justifyContent="SpaceBetween"
                shrink="No"
                className={css.MetaColumn}
              >
                <span className={css.Timestamp}>{time}</span>
                <Box as="span" alignItems="Center" gap="100" style={{ flexShrink: 0 }}>
                  {!unreadOrNotification && !selected && typingMember.length > 0 && (
                    <Badge size="300" variant="Secondary" fill="Soft" radii="Pill" outlined>
                      <TypingIndicator size="300" disableAnimation />
                    </Badge>
                  )}
                  {unreadOrNotification && (
                    <UnreadBadgeCenter>
                      <UnreadBadge
                        highlight={notifications?.highlight}
                        count={notifications?.count ?? 0}
                      />
                    </UnreadBadgeCenter>
                  )}
                  {notificationMode !== RoomNotificationMode.Unset && (
                    <Icon
                      size="50"
                      src={getRoomNotificationModeIcon(notificationMode)}
                      aria-label={notificationMode}
                    />
                  )}
                  {callMembers.length > 0 && (
                    <Badge variant="Critical" fill="Solid" size="400">
                      <Text as="span" size="L400" truncate>
                        {new Set(callMembers.map((m) => m.userId)).size} Live
                      </Text>
                    </Badge>
                  )}
                </Box>
              </Box>
            )}
            {optionsVisible && callMembers.length > 0 && (
              <Badge variant="Critical" fill="Solid" size="400">
                <Text as="span" size="L400" truncate>
                  {new Set(callMembers.map((m) => m.userId)).size} Live
                </Text>
              </Badge>
            )}
          </Box>
        </NavItemContent>
      </NavLink>
      {optionsVisible && (
        <NavItemOptions>
          {selected &&
            (callEmbed?.roomId === roomId || isCallRoom(ct.roomToType.read.get(roomId))) && (
              <CallChatToggle />
            )}
          <PopOut
            id={`menu-${roomId}`}
            aria-expanded={!!menuAnchor}
            anchor={menuAnchor}
            offset={menuAnchor?.width === 0 ? 0 : undefined}
            alignOffset={menuAnchor?.width === 0 ? 0 : -5}
            position="Bottom"
            align={menuAnchor?.width === 0 ? 'Start' : 'End'}
            content={
              <FocusTrap
                focusTrapOptions={{
                  initialFocus: false,
                  returnFocusOnDeactivate: false,
                  onDeactivate: () => setMenuAnchor(undefined),
                  clickOutsideDeactivates: true,
                  isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
                  isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
                  escapeDeactivates: stopPropagation,
                }}
              >
                <RoomNavItemMenu
                  roomId={roomId}
                  requestClose={() => setMenuAnchor(undefined)}
                  notificationMode={notificationMode}
                  notifications={notifications}
                  unread={unread}
                />
              </FocusTrap>
            }
          >
            <IconButton
              onClick={handleOpenMenu}
              aria-pressed={!!menuAnchor}
              aria-controls={`menu-${roomId}`}
              aria-label="More Options"
              variant="Background"
              fill="None"
              size="300"
              radii="300"
            >
              <Icon size="50" src={Icons.VerticalDots} />
            </IconButton>
          </PopOut>
        </NavItemOptions>
      )}
    </NavItem>
  );
}
