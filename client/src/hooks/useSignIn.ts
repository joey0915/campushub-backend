import { useCallback, useState } from 'react';

import { logIn } from '../api/campushubApi';
import type { LoginRequest } from '../types/campushub';
import { describeApiError } from '../utils/error-messages';

/** The password sign-in workflow, as `SignInForm` renders it. */
export interface SignInState {
  readonly isSubmitting: boolean;
  readonly error: string | null;
  readonly submit: (credentials: LoginRequest) => void;
}

/**
 * `POST /auth/login` for the password auth mode. A mutation, so it is not aborted on
 * unmount (AGENTS.md §3a); `onSignedIn` receives the student once the token is held.
 */
export function useSignIn(onSignedIn: (userId: string) => void): SignInState {
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const submit = useCallback(
    (credentials: LoginRequest): void => {
      setIsSubmitting(true);
      setError(null);
      logIn(credentials).then(
        () => {
          setIsSubmitting(false);
          onSignedIn(credentials.userId);
        },
        (caught: unknown) => {
          setError(describeApiError(caught, 'sign-in'));
          setIsSubmitting(false);
        },
      );
    },
    [onSignedIn],
  );

  return { isSubmitting, error, submit };
}
