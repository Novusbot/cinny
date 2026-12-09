/*
Cinny Project
Copyright 2024-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { atom } from 'jotai';

export type InsertLinkDialogState = {
  initialText: string;
  initialUrl: string;
  onInsert: (text: string, url: string) => void;
};

export const insertLinkDialogAtom = atom<InsertLinkDialogState | undefined>(undefined);
