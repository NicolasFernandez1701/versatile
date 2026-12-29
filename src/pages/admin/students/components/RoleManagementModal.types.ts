export interface RoleManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  studioId: string | null;
  memberId: string;
  memberName: string;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}
