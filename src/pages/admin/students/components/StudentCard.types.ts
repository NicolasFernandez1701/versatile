export interface StudentCardProps {
  name: string;
  plan: string;
  status: 'Al Día' | 'Pendiente' | 'Vencido' | 'Sin Plan';
  phone?: string | null;
  email?: string | null;
  onPress: () => void;
  /** Unlinking a student from the studio is admin-only (owner rule); the card
   * only renders the action when the page provides the handler. */
  onDelete?: () => void;
  /** Opens the per-member role management modal; only rendered when provided. */
  onManageRoles?: () => void;
}
