/*
Cinny Project
SPDX-License-Identifier: AGPL-3.0-only
*/

import { atom, useAtomValue, useSetAtom } from 'jotai';
import { useEffect } from 'react';
import { ClientContext } from '../../../client/context';
import { JoinAccountDataObject } from '../../../client/storage/collections';
import { ObservableValue } from 'neurone/lib/utils/observable';
import {
  MARKED_UNREAD_EVENT_TYPE,
  MarkedUnreadContent,
} from '../../utils/markedUnread';

export const markedUnreadRoomsAtom = atom<Set<string>>(new Set<string>());

export const useMarkedUnreadRooms = () => useAtomValue(markedUnreadRoomsAtom);

export const useIsRoomMarkedUnread = (roomId: string) => {
  const markedRooms = useMarkedUnreadRooms();
  return markedRooms.has(roomId);
};

export const useBindMarkedUnreadAtom = (
  ct: ClientContext,
  markedUnreadRooms: typeof markedUnreadRoomsAtom
) => {
  const setMarkedUnreadRooms = useSetAtom(markedUnreadRooms);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    let isCancelled = false;
    let observableRef: ObservableValue<JoinAccountDataObject[]> | undefined;

    ct.storage.joinAccountData.observableRead
      .queryIndex('type', MARKED_UNREAD_EVENT_TYPE)
      .then((observable) => {
        if (isCancelled) {
          observable.dispose();
          return;
        }
        observableRef = observable;
        const update = (entries: JoinAccountDataObject[]) => {
          const marked = new Set<string>();
          for (const entry of entries) {
            const content = entry.event.content as MarkedUnreadContent | undefined;
            if (content?.unread === true) {
              marked.add(entry.roomId);
            }
          }
          setMarkedUnreadRooms(marked);
        };
        update(observable.read);
        unsub = observable.subscribe(update);
      })
      .catch((err) => {
        console.error('Failed to bind markedUnreadRoomsAtom', err);
      });

    return () => {
      isCancelled = true;
      unsub?.();
      observableRef?.dispose();
    };
  }, [ct, setMarkedUnreadRooms]);
};
