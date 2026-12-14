import type { ReactElement } from 'react';

import { useReservations } from '../hooks/useReservations';
import type { Resource } from '../types/campushub';
import { BookingForm } from './BookingForm';
import { UserReservations } from './UserReservations';

export interface ReservationSidebarProps {
  readonly userId: string;
  readonly selectedResource: Resource | null;
  readonly onClearResource: () => void;
}

/**
 * The signed-in student's booking form and reservation list. Rendered only once a
 * student is known, so `useReservations` never loads on behalf of nobody.
 */
export function ReservationSidebar({
  userId,
  selectedResource,
  onClearResource,
}: ReservationSidebarProps): ReactElement {
  const reservations = useReservations(userId);

  return (
    <>
      <BookingForm
        resource={selectedResource}
        userId={userId}
        booking={reservations}
        onClearResource={onClearResource}
      />
      <UserReservations userId={userId} state={reservations} />
    </>
  );
}
