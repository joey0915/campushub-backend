import { useState, type ChangeEvent, type SubmitEvent, type ReactElement } from 'react';

import styles from './App.module.css';
import { signOut } from './api/campushubApi';
import { ReservationSidebar } from './components/ReservationSidebar';
import { ResourceList } from './components/ResourceList';
import { SignInForm } from './components/SignInForm';
import { env } from './config/env';
import { USER_ID_PATTERN, type Resource } from './types/campushub';

// In dev mode switching student signs in through the development token endpoint
// (docs/openapi.yaml); the default matches the seeded demo user in the README.
const DEMO_USER_ID = 'user-456';
const IS_DEV_AUTH = env.authMode === 'dev';

export default function App(): ReactElement {
  const [userId, setUserId] = useState<string | null>(IS_DEV_AUTH ? DEMO_USER_ID : null);
  const [userIdDraft, setUserIdDraft] = useState<string>(DEMO_USER_ID);
  const [selectedResource, setSelectedResource] = useState<Resource | null>(null);

  const isDraftValid = USER_ID_PATTERN.test(userIdDraft);

  const handleDraftChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setUserIdDraft(event.target.value.trim());
  };

  const handleSwitchUser = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (isDraftValid) {
      setUserId(userIdDraft);
    }
  };

  const handleSignOut = (): void => {
    signOut();
    setUserId(null);
  };

  const handleClearResource = (): void => {
    setSelectedResource(null);
  };

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>CampusHub</h1>
          <p className={styles.subtitle}>Reserve study rooms, equipment and labs</p>
        </div>
        {IS_DEV_AUTH ? (
          <form className={styles.userForm} onSubmit={handleSwitchUser}>
            <label htmlFor="student-id" className={styles.userLabel}>
              Student ID
            </label>
            <input
              id="student-id"
              value={userIdDraft}
              onChange={handleDraftChange}
              aria-invalid={!isDraftValid}
              className={styles.userInput}
            />
            <button
              type="submit"
              className={styles.userButton}
              disabled={!isDraftValid || userIdDraft === userId}
            >
              Switch
            </button>
          </form>
        ) : (
          userId !== null && (
            <div className={styles.userForm}>
              <span className={styles.userLabel}>Signed in as {userId}</span>
              <button type="button" className={styles.userButton} onClick={handleSignOut}>
                Sign out
              </button>
            </div>
          )
        )}
      </header>

      <main className={styles.layout}>
        <ResourceList
          selectedResourceId={selectedResource?.id ?? null}
          onSelectResource={setSelectedResource}
        />
        <aside className={styles.sidebar}>
          {userId === null ? (
            <SignInForm onSignedIn={setUserId} />
          ) : (
            <ReservationSidebar
              userId={userId}
              selectedResource={selectedResource}
              onClearResource={handleClearResource}
            />
          )}
        </aside>
      </main>
    </div>
  );
}
