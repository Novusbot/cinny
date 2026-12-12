import React, {
  ChangeEventHandler,
  KeyboardEventHandler,
  MouseEventHandler,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Box,
  Header,
  config,
  Text,
  IconButton,
  Icon,
  Icons,
  Input,
  Modal,
  Scroll,
  Avatar,
  Spinner,
  TextArea,
  color,
} from 'folds';
import FocusTrap from 'focus-trap-react';
import { isKeyHotkey } from 'is-hotkey';
import { useAtomValue } from 'jotai';
import { useClient } from '../../hooks/useClient';
import { useCloseForwardDialog } from '../../state/hooks/forwardDialog';
import { stopPropagation } from '../../utils/keyboard';
import { useDialogStack } from '../../hooks/useDialogStack';
import { useRooms, useDirects } from '../../state/hooks/roomList';
import { allRoomsAtom } from '../../state/room-list/roomList';
import { mDirectAtom } from '../../state/mDirectList';
import { useGetRoomAvatar } from '../../hooks/storage/useGetRoomAvatar';
import { useGetRoomName } from '../../hooks/storage/useGetRoomName';
import { useRoomHeroes } from '../../hooks/storage/useRoomHeros';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { RoomAvatar } from '../../components/room-avatar';
import { useAsyncSearch, UseAsyncSearchOptions } from '../../hooks/useAsyncSearch';
import { getMxIdLocalPart } from '../../utils/matrix';
import { mxcToHttp } from '../../../client/mxcToHttp';
import { nameInitials } from '../../utils/common';
import { buildForwardHeader } from './forwardHeader';
import { ForwardDialogState } from '../../state/forwardDialog';
import { highlightText, makeHighlightRegex } from '../../plugins/react-custom-html-parser';
import { pluralMessages } from '../../utils/i18n';
import { LocalMessage } from '../../../client/room/local-event';
import { MessageEvent } from '../../../types/matrix/room';
import { getViaServers } from '../../plugins/via-servers';
import { ensureEncryptionSession } from '../../hooks/useEnsureRoomEncryptionSession';
import { useRoomCreators } from '../../hooks/useRoomCreators';
import { useRoomsPowerLevels } from '../../hooks/usePowerLevels';
import { useRoomsLatestEvent } from '../../hooks/useRoomsLatestEvent';
import { activityTsScope, factoryRoomIdByActivityThenName } from '../../utils/sort';
import * as css from './ForwardDialog.css';

const SEARCH_OPTIONS: UseAsyncSearchOptions = {
  limit: 50,
  matchOptions: {
    contain: true,
  },
};

/** Макс. высота поля комментария (~5 строк) — дальше включается скролл. */
const COMMENT_MAX_HEIGHT = 132;

type ForwardDialogProps = {
  state: ForwardDialogState;
};

export function ForwardDialog({ state }: ForwardDialogProps) {
  const ct = useClient();
  const closeDialog = useCloseForwardDialog();
  const inputRef = useRef<HTMLInputElement>(null);
  const useAuthentication = useMediaAuthentication();
  const { mount, unmount } = useDialogStack();

  useEffect(() => {
    mount();
    return () => unmount();
  }, [mount, unmount]);

  // События к пересылке (одно или несколько) и признак пакетной пересылки
  const events = state.eventsToForward;
  const isBatch = events.length > 1;

  // Get rooms
  const mDirects = useAtomValue(mDirectAtom);
  const allRooms = useRooms(ct, allRoomsAtom, mDirects);
  const directs = useDirects(ct, allRoomsAtom, mDirects);

  // Combine and filter out current room
  const targetRooms = useMemo(() => {
    return [...new Set([...allRooms, ...directs])].filter((id) => id !== state.roomId);
  }, [allRooms, directs, state.roomId]);

  const roomToLatestEvent = useRoomsLatestEvent(targetRooms);

  const getRoomHeroes = useRoomHeroes();
  const getRoomName = useGetRoomName(getRoomHeroes);
  const getRoomAvatar = useGetRoomAvatar(getRoomHeroes);

  const creators = useRoomCreators(state.roomId);
  const sourceRoomArr = useMemo(() => [state.roomId], [state.roomId]);
  const roomsPowerLevels = useRoomsPowerLevels(sourceRoomArr);
  const powerLevels = roomsPowerLevels.get(state.roomId);
  const viaServers = creators && powerLevels ? getViaServers(creators, powerLevels) : undefined;

  const getRoomSearchName = useCallback(
    (roomId: string) => {
      const name = getRoomName(roomId) || roomId;
      return name;
    },
    [getRoomName]
  );

  const [result, search, resetSearch] = useAsyncSearch(targetRooms, getRoomSearchName, SEARCH_OPTIONS);
  const query = result?.query ?? '';
  const roomsToRender = useMemo(() => {
    if (result) return result.items;
    // Без запроса — тот же порядок, что в списке чатов: сначала комнаты
    // с самым свежим сообщением. При равном timestamp — по алфавиту.
    return [...targetRooms].sort(
      factoryRoomIdByActivityThenName(activityTsScope(ct, roomToLatestEvent), getRoomName)
    );
  }, [result, targetRooms, ct, roomToLatestEvent, getRoomName]);

  const highlightRegex = useMemo(
    () => (query ? makeHighlightRegex(query.split(' ')) : undefined),
    [query]
  );

  // Loading state for forwarding
  const [sendingRoomId, setSendingRoomId] = useState<string | null>(null);

  // Optional comment to send alongside forwarded message
  const [comment, setComment] = useState('');

  // Авторесайз поля комментария: растёт под текст до лимита, дальше скролл.
  const commentRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = commentRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, COMMENT_MAX_HEIGHT)}px`;
    el.style.overflowY = el.scrollHeight > COMMENT_MAX_HEIGHT ? 'auto' : 'hidden';
  }, [comment]);

  const [sendError, setSendError] = useState<string | undefined>();

  const handleSearchChange: ChangeEventHandler<HTMLInputElement> = (evt) => {
    const value = evt.currentTarget.value.trim();
    if (value) {
      search(value);
    } else {
      resetSearch();
    }
  };

  const handleKeyDown: KeyboardEventHandler<HTMLInputElement> = (evt) => {
    if (isKeyHotkey('escape', evt)) {
      closeDialog();
    }
  };

  // Preview state
  const [previewText, setPreviewText] = useState('');
  const [previewSender, setPreviewSender] = useState('');

  useEffect(() => {
    const firstEvent = events[0];
    if (!firstEvent) return;

    const memberContent = ct.memberCache.getMember(state.roomId, firstEvent.sender)?.event
      .content as { displayname?: string } | undefined;
    const sender = memberContent?.displayname || getMxIdLocalPart(firstEvent.sender) || firstEvent.sender;
    setPreviewSender(sender);

    ct.decryption
      .tryDecryptEvent(state.roomId, firstEvent)
      .then((decrypted) => {
        const content = decrypted.content as { body?: string };
        setPreviewText(content?.body || '[Сообщение]');
      })
      .catch(() => {
        const content = firstEvent.content as { body?: string };
        setPreviewText(content?.body || '[Сообщение]');
      });
  }, [events, state.roomId, ct]);

  const sendSingleMessage = useCallback(
    async (targetRoomId: string, content: Record<string, unknown>) => {
      const timeline = ct.roomToTimeline.read.get(targetRoomId);
      if (!timeline) {
        throw new Error(`Таймлайн для комнаты ${targetRoomId} не найден`);
      }

      const localMessage = new LocalMessage(targetRoomId, MessageEvent.RoomMessage, content);
      let wireMessage = localMessage.clone();

      if (ct.encryptedRooms.read.has(targetRoomId)) {
        await ensureEncryptionSession(ct, targetRoomId);
        const encStr = await ct.machine.roomEncryption.encryptMessageEvent(
          targetRoomId,
          MessageEvent.RoomMessage,
          content
        );
        wireMessage = new LocalMessage(
          targetRoomId,
          MessageEvent.RoomMessageEncrypted,
          JSON.parse(encStr)
        );
      }

      await timeline.sendMessage(localMessage, wireMessage, ct.getTxnId());
    },
    [ct]
  );

  // Actual forwarding logic
  const handleForward = useCallback(
    async (targetRoomId: string) => {
      if (sendingRoomId) return; // Prevent double-click

      try {
        setSendError(undefined);
        setSendingRoomId(targetRoomId);

        let failedCount = 0;

        for (const event of events) {
          try {
            const decrypted = await ct.decryption.tryDecryptEvent(state.roomId, event);
            const content = JSON.parse(JSON.stringify(decrypted.content || {})) as Record<
              string,
              unknown
            >;
            delete content['m.relates_to'];

            if (
              content.msgtype === 'm.text' ||
              content.msgtype === 'm.notice' ||
              content.msgtype === 'm.emote'
            ) {
              const originalRoomName = getRoomName(state.roomId);
              const isDirectRoom = mDirects.has(state.roomId);
              const memberContent = ct.memberCache.getMember(state.roomId, event.sender)?.event
                .content as { displayname?: string } | undefined;
              const senderName =
                memberContent?.displayname ||
                getMxIdLocalPart(event.sender) ||
                event.sender;

              const { text: forwardText, html: forwardHtml } = buildForwardHeader({
                senderName,
                originalRoomName,
                isDirectRoom,
                eventId: event.event_id,
                roomId: state.roomId,
                senderId: event.sender,
                viaServers,
              });

              const originalBody = (content.body as string) || '';
              const originalHtml = (content.formatted_body as string) || originalBody;

              content.body = forwardText + originalBody;
              content.format = 'org.matrix.custom.html';
              content.formatted_body = forwardHtml + originalHtml;
            }

            await sendSingleMessage(targetRoomId, content);
          } catch (err) {
            console.error('[Forward] Failed to send event:', err);
            failedCount += 1;
          }
        }

        if (failedCount > 0) {
          setSendError(
            failedCount === events.length
              ? `${
                  isBatch ? 'Не удалось переслать сообщения' : 'Не удалось переслать сообщение'
                }: проверьте доступ к чату`
              : `Не удалось переслать ${failedCount} из ${events.length} — остальные отправлены`
          );
          return;
        }

        // Send optional comment as a separate standard text message
        const trimmedComment = comment.trim();
        if (trimmedComment) {
          await sendSingleMessage(targetRoomId, {
            msgtype: 'm.text',
            body: trimmedComment,
          });
        }

        closeDialog();
      } catch (error) {
        console.error('[Forward] Failed to forward message:', error);
        setSendError(
          `${isBatch ? 'Не удалось переслать сообщения' : 'Не удалось переслать сообщение'}: ${
            error instanceof Error ? error.message : 'неизвестная ошибка'
          }`
        );
      } finally {
        setSendingRoomId(null);
      }
    },
    [
      sendingRoomId,
      events,
      ct,
      state.roomId,
      getRoomName,
      mDirects,
      viaServers,
      sendSingleMessage,
      comment,
      closeDialog,
      isBatch,
    ]
  );

  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: () => inputRef.current,
            clickOutsideDeactivates: true,
            onDeactivate: closeDialog,
            escapeDeactivates: stopPropagation,
          }}
        >
          <Modal size="400" flexHeight className={css.ForwardDialogModal}>
            <Header size="500" variant="Surface" className={css.ForwardDialogHeader}>
              <Box grow="Yes" direction="Column" gap="100" style={{ minWidth: 0 }}>
                <Text size="H5" truncate>
                  {isBatch ? 'Переслать сообщения' : 'Переслать сообщение'}
                </Text>
                <Text size="T200" priority="300" truncate>
                  {isBatch
                    ? `${previewSender} · ${pluralMessages(events.length)}`
                    : previewSender}
                </Text>
              </Box>
              <Box shrink="No">
                <IconButton size="300" radii="300" fill="None" onClick={closeDialog}>
                  <Icon src={Icons.Cross} />
                </IconButton>
              </Box>
            </Header>

            {/* Preview */}
            {previewText && (
              <Box shrink="No" className={css.ForwardDialogPreview} direction="Column">
                <Text as="span" size="T200" className={css.ForwardDialogPreviewText}>
                  {previewText}
                </Text>
                {isBatch && (
                  <Text as="span" size="T200" priority="300">
                    и ещё {pluralMessages(events.length - 1)}
                  </Text>
                )}
              </Box>
            )}

            {/* Search */}
            <Box shrink="No" className={css.ForwardDialogSearch} direction="Column">
              <Input
                ref={inputRef}
                className={css.ForwardDialogInput}
                size="400"
                variant="Background"
                radii="400"
                outlined
                placeholder="Поиск комнат или людей"
                before={<Icon size="200" src={Icons.Search} />}
                onChange={handleSearchChange}
                onKeyDown={handleKeyDown}
              />
            </Box>

            {/* Comment */}
            <Box shrink="No" className={css.ForwardDialogComment} direction="Column">
              <TextArea
                ref={commentRef}
                className={css.ForwardDialogCommentInput}
                size="400"
                variant="SurfaceVariant"
                radii="400"
                resize="None"
                rows={1}
                placeholder="Добавить комментарий..."
                value={comment}
                onChange={(evt) => setComment(evt.currentTarget.value)}
                disabled={sendingRoomId !== null}
              />
            </Box>

            {/* Room List */}
            <Scroll size="300" hideTrack className={css.ForwardDialogList}>
              <Box direction="Column" gap="100">
                {roomsToRender.length === 0 ? (
                  <Box className={css.ForwardDialogEmpty} direction="Column" alignItems="Center">
                    <Text size="T300" priority="300">
                      {query ? `Ничего не найдено по запросу «${query}»` : 'Нет доступных чатов'}
                    </Text>
                  </Box>
                ) : (
                  roomsToRender.map((roomId) => {
                    const isDirect = mDirects.has(roomId);
                    const roomName = getRoomName(roomId) || roomId;
                    const avatarMxc = getRoomAvatar(roomId);
                    const isSending = sendingRoomId === roomId;
                    const isBlocked = sendingRoomId !== null && !isSending;

                    const handleRowClick: MouseEventHandler<HTMLDivElement> = () => {
                      if (isBlocked) return;
                      handleForward(roomId);
                    };

                    return (
                      <Box
                        key={roomId}
                        as="div"
                        className={css.ForwardDialogRow}
                        role="button"
                        tabIndex={isBlocked ? -1 : 0}
                        aria-disabled={isBlocked}
                        title={roomName}
                        onClick={handleRowClick}
                        onKeyDown={(evt: React.KeyboardEvent<HTMLDivElement>) => {
                          if (isBlocked) return;
                          if (isKeyHotkey('enter', evt) || isKeyHotkey('space', evt)) {
                            evt.preventDefault();
                            handleForward(roomId);
                          }
                        }}
                        alignItems="Center"
                        gap="300"
                        wrap="NoWrap"
                        style={{ padding: config.space.S100 }}
                      >
                        <Box shrink="No">
                          <Avatar size="400" radii={isDirect ? '400' : '300'}>
                            <RoomAvatar
                              roomId={roomId}
                              src={
                                avatarMxc
                                  ? mxcToHttp(
                                      ct.session.baseUrl,
                                      avatarMxc,
                                      useAuthentication
                                    ).thumbnail({ width: 96, height: 96, method: 'crop' })
                                  : undefined
                              }
                              alt={roomName}
                              renderFallback={() => (
                                <Text as="span" size="H6">
                                  {nameInitials(roomName, 2)}
                                </Text>
                              )}
                            />
                          </Avatar>
                        </Box>
                        <Box grow="Yes" className={css.ForwardDialogRowName} direction="Column">
                          <Text as="span" size="T400" truncate>
                            {highlightRegex ? highlightText(highlightRegex, [roomName]) : roomName}
                          </Text>
                          {isDirect && (
                            <Text as="span" size="T200" priority="300" truncate>
                              Личный чат
                            </Text>
                          )}
                        </Box>
                        <Box shrink="No" className={css.ForwardDialogRowSend} alignItems="Center">
                          {isSending ? (
                            <>
                              <Spinner fill="Solid" variant="Primary" size="100" />
                              <Text as="span" size="B300">
                                Отправка
                              </Text>
                            </>
                          ) : (
                            <>
                              <Icon size="100" src={Icons.ArrowGoRight} />
                              <Text as="span" size="B300">
                                Переслать
                              </Text>
                            </>
                          )}
                        </Box>
                      </Box>
                    );
                  })
                )}
              </Box>
            </Scroll>

            {sendError && (
              <Box style={{ padding: `0 ${config.space.S400} ${config.space.S400}` }}>
                <Text size="T200" style={{ color: color.Critical.Main }}>
                  {sendError}
                </Text>
              </Box>
            )}
          </Modal>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
