import { useState, type ChangeEvent, type ReactElement, type SubmitEvent } from 'react';

import { useSignIn } from '../hooks/useSignIn';
import { PASSWORD_MAX_LENGTH, USER_ID_PATTERN } from '../types/campushub';
import { Alert } from './Alert';
import styles from './SignInForm.module.css';

export interface SignInFormProps {
  readonly onSignedIn: (userId: string) => void;
}

/**
 * Password sign-in for deployments without development tokens. Input is checked
 * locally first; only the server can tell whether the pair matches.
 */
export function SignInForm({ onSignedIn }: SignInFormProps): ReactElement {
  const [userId, setUserId] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showErrors, setShowErrors] = useState<boolean>(false);
  const { isSubmitting, error, submit } = useSignIn(onSignedIn);

  const isUserIdValid = USER_ID_PATTERN.test(userId);
  const isPasswordValid = password !== '' && password.length <= PASSWORD_MAX_LENGTH;

  const handleUserIdChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setUserId(event.target.value.trim());
  };

  const handlePasswordChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setPassword(event.target.value);
  };

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setShowErrors(true);
    if (isUserIdValid && isPasswordValid) {
      submit({ userId, password });
    }
  };

  return (
    <section className={styles.panel} aria-labelledby="sign-in-heading">
      <h2 id="sign-in-heading">Sign in</h2>
      <p className={styles.hint}>Sign in to book resources and see your reservations.</p>
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <label className={styles.field}>
          <span className={styles.label}>Student ID</span>
          <input
            value={userId}
            onChange={handleUserIdChange}
            autoComplete="username"
            aria-invalid={showErrors && !isUserIdValid}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Password</span>
          <input
            type="password"
            value={password}
            onChange={handlePasswordChange}
            autoComplete="current-password"
            aria-invalid={showErrors && !isPasswordValid}
          />
        </label>
        {showErrors && !(isUserIdValid && isPasswordValid) && (
          <p className={styles.fieldError}>Enter your student ID and password.</p>
        )}
        {error !== null && <Alert tone="error" message={error} />}
        <button type="submit" className={styles.submit} disabled={isSubmitting}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </section>
  );
}
