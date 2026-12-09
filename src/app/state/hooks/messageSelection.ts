import { useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { MessageEventWithoutRoomId } from 'neurone/lib/api/types';
import { roomIdToMessageSelectionAtomFamily } from '../messageSelection';

export type MessageSelection = {
  selected: MessageEventWithoutRoomId[];
  isActive: boolean;
  isSelected: (eventId: string | undefined) => boolean;
  toggle: (event: MessageEventWithoutRoomId) => void;
  retain: (eventIds: string[]) => void;
  clear: () => void;
};

/**
 * Хук доступа к режиму выбора сообщений в комнате.
 *
 * Непустой набор = включён режим выбора (панель снизу, чекбоксы у сообщений).
 */
export const useMessageSelection = (roomId: string): MessageSelection => {
  const messageSelectionAtom = roomIdToMessageSelectionAtomFamily(roomId);
  const selected = useAtomValue(messageSelectionAtom);
  const setSelected = useSetAtom(messageSelectionAtom);

  const isSelected = useCallback(
    (eventId: string | undefined) =>
      eventId ? selected.some((evt) => evt.event_id === eventId) : false,
    [selected]
  );

  const toggle = useCallback(
    (event: MessageEventWithoutRoomId) => {
      const eventId = event.event_id;
      if (!eventId) return;
      setSelected((prev) => {
        if (prev.some((evt) => evt.event_id === eventId)) {
          return prev.filter((evt) => evt.event_id !== eventId);
        }
        return [...prev, event];
      });
    },
    [setSelected]
  );

  const retain = useCallback(
    (eventIds: string[]) => {
      const keep = new Set(eventIds);
      setSelected((prev) => prev.filter((evt) => keep.has(evt.event_id ?? '')));
    },
    [setSelected]
  );

  const clear = useCallback(() => {
    setSelected([]);
  }, [setSelected]);

  return {
    selected,
    isActive: selected.length > 0,
    isSelected,
    toggle,
    retain,
    clear,
  };
};
