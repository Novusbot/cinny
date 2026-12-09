/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { createContext, useContext, useCallback, useMemo } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import { PinnedRoomsAtom, getPinnedRoomsAtom } from '../pinnedRooms';
import { useClient } from '../../hooks/useClient';

const PinnedRoomsAtomContext = createContext<PinnedRoomsAtom | null>(null);
export const PinnedRoomsProvider = PinnedRoomsAtomContext.Provider;

export const usePinnedRoomsAtom = (): PinnedRoomsAtom => {
  const contextAtom = useContext(PinnedRoomsAtomContext);
  const ct = useClient();

  return useMemo(() => {
    if (contextAtom) return contextAtom;
    return getPinnedRoomsAtom(ct.session.userId);
  }, [contextAtom, ct]);
};

export const usePinnedRooms = (): Set<string> => {
  const anAtom = usePinnedRoomsAtom();
  return useAtomValue(anAtom);
};

export const useIsRoomPinned = (roomId: string): boolean => {
  const pinnedRooms = usePinnedRooms();
  return pinnedRooms.has(roomId);
};

export const useTogglePinRoom = (roomId: string): (() => void) => {
  const anAtom = usePinnedRoomsAtom();
  const [, dispatch] = useAtom(anAtom);

  return useCallback(() => {
    dispatch({ type: 'TOGGLE', roomId });
  }, [dispatch, roomId]);
};

export const usePinRoom = (roomId: string): (() => void) => {
  const anAtom = usePinnedRoomsAtom();
  const [, dispatch] = useAtom(anAtom);

  return useCallback(() => {
    dispatch({ type: 'PIN', roomId });
  }, [dispatch, roomId]);
};

export const useUnpinRoom = (roomId: string): (() => void) => {
  const anAtom = usePinnedRoomsAtom();
  const [, dispatch] = useAtom(anAtom);

  return useCallback(() => {
    dispatch({ type: 'UNPIN', roomId });
  }, [dispatch, roomId]);
};
