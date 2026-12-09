/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { atom } from 'jotai';

export const activeDialogsCountAtom = atom(0);
export const hasOpenDialogsAtom = atom((get) => get(activeDialogsCountAtom) > 0);
