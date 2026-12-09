import { atom } from 'jotai';
import { MessageEventWithoutRoomId } from 'neurone/lib/api/types';

export type ForwardDialogState = {
  eventsToForward: MessageEventWithoutRoomId[];
  roomId: string;
};

export const forwardDialogAtom = atom<ForwardDialogState | undefined>(undefined);
