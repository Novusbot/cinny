/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { WritableAtom, atom } from 'jotai';
import produce from 'immer';
import { atomWithLocalStorage } from './utils/atomWithLocalStorage';
import { getLocalStorageItem, setLocalStorageItem } from '../../client/localStorage';

const PINNED_ROOMS_PREFIX = 'cinny_pinned_rooms_';

export type PinnedRoomsAction =
  | {
      type: 'PIN';
      roomId: string;
    }
  | {
      type: 'UNPIN';
      roomId: string;
    }
  | {
      type: 'TOGGLE';
      roomId: string;
    };

export type PinnedRoomsAtom = WritableAtom<Set<string>, [PinnedRoomsAction], undefined>;

export const getPinnedRoomsStoreKey = (userId: string) => `${PINNED_ROOMS_PREFIX}${userId}`;

export const makePinnedRoomsAtom = (userId: string): PinnedRoomsAtom => {
  const storeKey = getPinnedRoomsStoreKey(userId);

  const basePinnedRoomsAtom = atomWithLocalStorage<Set<string>>(
    storeKey,
    (key) => {
      const arrayValue = getLocalStorageItem<string[]>(key, []);
      return new Set(arrayValue);
    },
    (key, value) => {
      const arrayValue = Array.from(value);
      setLocalStorageItem(key, arrayValue);
    }
  );

  const pinnedRoomsAtom = atom<Set<string>, [PinnedRoomsAction], undefined>(
    (get) => get(basePinnedRoomsAtom),
    (get, set, action) => {
      if (action.type === 'UNPIN') {
        set(
          basePinnedRoomsAtom,
          produce(get(basePinnedRoomsAtom), (draft) => {
            draft.delete(action.roomId);
          })
        );
        return;
      }
      if (action.type === 'PIN') {
        set(
          basePinnedRoomsAtom,
          produce(get(basePinnedRoomsAtom), (draft) => {
            draft.add(action.roomId);
          })
        );
        return;
      }
      if (action.type === 'TOGGLE') {
        set(
          basePinnedRoomsAtom,
          produce(get(basePinnedRoomsAtom), (draft) => {
            if (draft.has(action.roomId)) {
              draft.delete(action.roomId);
            } else {
              draft.add(action.roomId);
            }
          })
        );
      }
    }
  );

  return pinnedRoomsAtom;
};

const pinnedRoomsAtomCache = new Map<string, PinnedRoomsAtom>();

export const getPinnedRoomsAtom = (userId: string): PinnedRoomsAtom => {
  let anAtom = pinnedRoomsAtomCache.get(userId);
  if (!anAtom) {
    anAtom = makePinnedRoomsAtom(userId);
    pinnedRoomsAtomCache.set(userId, anAtom);
  }
  return anAtom;
};

export const clearPinnedRoomsStore = (userId: string) => {
  pinnedRoomsAtomCache.delete(userId);
  localStorage.removeItem(getPinnedRoomsStoreKey(userId));
};
