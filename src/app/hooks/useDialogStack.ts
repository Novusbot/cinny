/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { activeDialogsCountAtom, hasOpenDialogsAtom } from '../state/navigationStack';

export function useDialogStack() {
  const setCount = useSetAtom(activeDialogsCountAtom);

  const mount = useCallback(() => {
    setCount((prev) => prev + 1);
  }, [setCount]);

  const unmount = useCallback(() => {
    setCount((prev) => Math.max(0, prev - 1));
  }, [setCount]);

  return { mount, unmount };
}

export const useHasOpenDialogs = () => useAtomValue(hasOpenDialogsAtom);
export const useActiveDialogsCount = () => useAtomValue(activeDialogsCountAtom);
