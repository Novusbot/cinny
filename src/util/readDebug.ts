/*
Cinny Project
SPDX-License-Identifier: AGPL-3.0-only
*/

// Temporary diagnostics for the read/unread pipeline.
// Set to false (or remove this file and its imports) when done.
export const READ_DEBUG = true;

const PREFIX = '[read-debug]';

export const readDebug = (scope: string, data?: Record<string, unknown>) => {
  if (!READ_DEBUG) return;
  const time = new Date().toISOString().slice(11, 23);
  // eslint-disable-next-line no-console
  console.debug(PREFIX, time, scope, data ?? '');
};
