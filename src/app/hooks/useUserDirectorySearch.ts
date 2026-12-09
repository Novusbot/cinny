/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useCallback, useRef, useState } from 'react';
import { parseMatrixResp, printMatrixError } from 'neurone/lib/matrix-request';
import { useClient } from './useClient';
import { ClientContext } from '../../client/context';

export type UserDirectoryUser = {
  user_id: string;
  display_name?: string;
  avatar_url?: string;
};

export type UserDirectorySearchResponse = {
  results: UserDirectoryUser[];
  limited?: boolean;
};

export const searchUserDirectory = async (
  ct: ClientContext,
  searchTerm: string,
  limit?: number,
  signal?: AbortSignal
): Promise<UserDirectoryUser[]> => {
  const searchLimit = limit ?? 20;
  const resp = await ct.requestAuthJSON(
    {
      method: 'POST',
      path: '/_matrix/client/v3/user_directory/search',
      requireAuthentication: true,
      body: JSON.stringify({
        search_term: searchTerm,
        limit: searchLimit,
      }),
    },
    signal
  );
  const [err, result] = await parseMatrixResp<UserDirectorySearchResponse>(resp);
  if (err) throw new Error(printMatrixError(err));
  return result.results ?? [];
};

export const useUserDirectorySearch = () => {
  const ct = useClient();
  const [users, setUsers] = useState<UserDirectoryUser[]>([]);
  const [loading, setLoading] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const search = useCallback(
    async (searchTerm: string, limit = 20) => {
      abortControllerRef.current?.abort();
      const abortController = new AbortController();
      abortControllerRef.current = abortController;

      const trimmed = searchTerm.trim();
      if (!trimmed) {
        setUsers([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const results = await searchUserDirectory(ct, trimmed, limit, abortController.signal);
        if (!abortController.signal.aborted) {
          setUsers(results);
        }
      } catch {
        if (!abortController.signal.aborted) {
          setUsers([]);
        }
      } finally {
        if (!abortController.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [ct]
  );

  const reset = useCallback(() => {
    abortControllerRef.current?.abort();
    setUsers([]);
    setLoading(false);
  }, []);

  return {
    users,
    results: users,
    loading,
    search,
    reset,
  };
};
