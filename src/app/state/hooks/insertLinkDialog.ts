/*
Cinny Project
Copyright 2024-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { insertLinkDialogAtom, InsertLinkDialogState } from '../insertLinkDialog';

export const useInsertLinkDialogState = () => useAtomValue(insertLinkDialogAtom);

export const useOpenInsertLinkDialog = () => {
  const setState = useSetAtom(insertLinkDialogAtom);
  return useCallback(
    (state: InsertLinkDialogState) => {
      setState(state);
    },
    [setState]
  );
};

export const useCloseInsertLinkDialog = () => {
  const setState = useSetAtom(insertLinkDialogAtom);
  return useCallback(() => {
    setState(undefined);
  }, [setState]);
};
