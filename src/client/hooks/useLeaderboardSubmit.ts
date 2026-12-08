import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  LeaderboardSubmission,
  LeaderboardSubmitResponse,
} from '../../shared/leaderboard';
import { submitLeaderboardResult } from '../services/leaderboardClient';

export type LeaderboardSaveState =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'saved'; data: LeaderboardSubmitResponse }
  | { kind: 'error'; message: string; retryable: boolean };

export const useLeaderboardSubmit = () => {
  const [saveState, setSaveState] = useState<LeaderboardSaveState>({
    kind: 'idle',
  });
  const lastPayloadRef = useRef<LeaderboardSubmission | null>(null);
  const lastKeyRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const execute = useCallback(async (payload: LeaderboardSubmission) => {
    const key = `${payload.sport}:${payload.submissionId}`;
    if (lastKeyRef.current === key) {
      return;
    }
    lastKeyRef.current = key;
    lastPayloadRef.current = payload;
    if (mountedRef.current) {
      setSaveState({ kind: 'submitting' });
    }
    const result = await submitLeaderboardResult(payload);
    if (!mountedRef.current || lastKeyRef.current !== key) {
      return;
    }
    if (result.kind === 'ok') {
      setSaveState({ kind: 'saved', data: result.data });
    } else {
      setSaveState({
        kind: 'error',
        message: result.message,
        retryable: result.retryable,
      });
    }
  }, []);

  const submit = useCallback(
    (payload: LeaderboardSubmission) => {
      void execute(payload);
    },
    [execute]
  );

  const retry = useCallback(() => {
    const prev = lastPayloadRef.current;
    if (!prev) return;
    lastKeyRef.current = null;
    void execute(prev);
  }, [execute]);

  const reset = useCallback(() => {
    lastKeyRef.current = null;
    lastPayloadRef.current = null;
    if (mountedRef.current) {
      setSaveState({ kind: 'idle' });
    }
  }, []);

  return { saveState, submit, retry, reset };
};
