import { useEffect, useState } from 'react';
import { UserPlus, GraduationCap } from 'lucide-react';
import { useUsersStore } from '@/core/store/useUsersStore';
import { useAuthStore } from '@/core/store/useAuthStore';
import { useAlert } from '@/ui/useAlert';
import { useAddSelfAsTeacher } from '@/core/hooks/admin/useAddSelfAsTeacher';
import { TeacherList } from './components/TeacherList';
import { TeacherFormModal } from './components/TeacherFormModal';
import { RoleManagementModal } from '@/pages/admin/students/components/RoleManagementModal';
import { ConfirmModal } from '@/ui';
import { getErrorMessage } from '@/core/utils/errorMessage';
import type { UserProfile } from '@/core/types/users.types';
import './TeachersPage.css';

export function TeachersPage() {
  const { showError, showSuccess } = useAlert();
  const teachers = useUsersStore((state) => state.teachers);
  const loading = useUsersStore((state) => state.loading);
  const fetchTeachers = useUsersStore((state) => state.fetchTeachers);
  const deleteTeacher = useUsersStore((state) => state.deleteUser);
  const studioId = useAuthStore((state) => state.current_studio_id);
  const { canAdd: showAddSelfAsTeacher, addSelfAsTeacher: handleAddSelfAsTeacher, isLoading: isAddingSelf } = useAddSelfAsTeacher();
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<UserProfile | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [managingTeacher, setManagingTeacher] = useState<UserProfile | null>(null);

  useEffect(() => {
    fetchTeachers();
  }, [fetchTeachers]);

  const handleDelete = (id: string) => {
    setDeletingId(id);
  };

  const confirmDelete = async () => {
    if (!deletingId || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteTeacher(deletingId, 'teacher');
      showSuccess('Profesor desvinculado del estudio.');
    } catch (err: unknown) {
      showError(getErrorMessage(err, 'Error al desvincular profesor'));
    } finally {
      setIsDeleting(false);
      setDeletingId(null);
    }
  };

  const filteredTeachers = teachers.filter(
    (t) =>
      t.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (t.email && t.email.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Gestión de Profesores</h1>
          <p>Administrá al equipo docente.</p>
        </div>
        <div className="teachers-page-actions">
          {showAddSelfAsTeacher && (
            <button
              className="btn-secondary btn-add-self-teacher"
              onClick={handleAddSelfAsTeacher}
              disabled={isAddingSelf}
              title="Agregarme como profesor"
              aria-label="Agregarme como profesor"
            >
              <GraduationCap size={20} />
              <span>Agregarme como profesor</span>
            </button>
          )}
          <button className="btn-primary" onClick={() => { setEditingTeacher(null); setIsModalOpen(true); }} title="Nuevo Profesor">
            <UserPlus size={20} />
            <span>Nuevo Profesor</span>
          </button>
        </div>
      </div>

      <div className="teachers-search-bar">
        <input
          type="text"
          placeholder="Buscar profesor..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="teachers-search-input"
        />
      </div>

      <TeacherList
        teachers={filteredTeachers}
        loading={loading}
        onDelete={handleDelete}
        onManageRoles={(teacher) => setManagingTeacher(teacher)}
        onEdit={(teacher) => {
          setEditingTeacher(teacher);
          setIsModalOpen(true);
        }}
      />

      <TeacherFormModal
        key={editingTeacher?.id ?? 'new'}
        isOpen={isModalOpen}
        initialData={editingTeacher}
        onClose={() => {
          setIsModalOpen(false);
          setEditingTeacher(null);
        }}
        onSuccess={() => {
          fetchTeachers();
          setIsModalOpen(false);
          setEditingTeacher(null);
        }}
      />

      <RoleManagementModal
        isOpen={!!managingTeacher}
        onClose={() => setManagingTeacher(null)}
        studioId={studioId}
        memberId={managingTeacher?.id ?? ''}
        memberName={managingTeacher?.full_name ?? ''}
        onSuccess={showSuccess}
        onError={showError}
      />

      <ConfirmModal
        isOpen={!!deletingId}
        title="Desvincular Profesor"
        message="¿Desvincular a este profesor del estudio? Se quitarán TODOS sus roles del estudio, sus clases quedarán sin profesor asignado y se conservará el historial de comisiones."
        confirmText="Desvincular"
        isDestructive={true}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
        isBusy={isDeleting}
      />
    </div>
  );
}
