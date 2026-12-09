import { atom, PrimitiveAtom } from 'jotai';
import { atomFamily } from 'jotai/utils';
import { MessageEventWithoutRoomId } from 'neurone/lib/api/types';

/**
 * Выбранные сообщения в комнате (режим выбора сообщений, как в Telegram).
 *
 * Ключ — roomId, поэтому:
 * - главная лента и треды одной комнаты используют один набор;
 * - при переходе в другую комнату набор пустой, ничего не «протекает».
 *
 * Храним сами `MessageEventWithoutRoomId`, а не только id.
 * Непустой массив = включён режим выбора.
 */
export const roomIdToMessageSelectionAtomFamily = atomFamily<
  string,
  PrimitiveAtom<MessageEventWithoutRoomId[]>
>(() => atom<MessageEventWithoutRoomId[]>([]));
