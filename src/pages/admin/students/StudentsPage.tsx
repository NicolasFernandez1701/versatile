import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, UserPlus, Bookmark } from 'lucide-react';
import { useUsersStore } from '@/core/store/useUsersStore';
import { useStudentStatus } from '@/core/hooks/admin/useStudentStatus';
import { StudentCard } from './components/StudentCard';
import { StudentFormModal } from './components/StudentFormModal';
import { ConfirmModal } from '@/ui';
import { useAlert } from '@/ui/useAlert';
import { getErrorMessage } from '@/core/utils/errorMessage';
import './students.css';
import { Loader } from '@/ui';

export function StudentsPage() {
  const navigate = useNavigate();
  const { students, loading, fetchStudents } = useUsersStore();
  const deleteStudent = useUsersStore((state) => state.deleteUser);
  const { showError, showSuccess } = useAlert();
  const { getStatus } = useStudentStatus();
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const confirmDelete = async () => {
    if (!deletingId || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteStudent(deletingId, 'student');
      showSuccess('Alumno desvinculado del estudio.');
    } catch (err: unknown) {
      showError(getErrorMessage(err, 'Error al desvincular alumno'));
    } finally {
      setIsDeleting(false);
      setDeletingId(null);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  const filteredStudents = students.filter(
    (s) =>
      s.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.email && s.email.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div
      className="students-page admin-page-shell"
    >
      <div className="page-header">
        <div>
          <h1>Alumnos</h1>
          <p className="text-secondary students-header-subtitle">
            Control de planes y pagos
          </p>
        </div>
        <button
          className="btn-primary"
          onClick={() => {
            setEditingStudentId(null);
            setIsModalOpen(true);
          }}
          title="Registrar Alumno"
        >
          <UserPlus size={20} />
          <span>Registrar Alumno</span>
        </button>
      </div>

      <div className="student-actions-row">
        <button
          className="btn-secondary student-enroll-button"
          onClick={() => navigate('/admin/enrollments')} // Map to EnrollStudent
        >
          <Bookmark size={18} className="text-primary student-enroll-icon" />
          Inscribir Alumno a Clase
        </button>
      </div>

      <div className="search-container">
        <Search className="search-icon text-secondary" size={20} />
        <input
          className="search-input"
          type="text"
          placeholder="Buscar alumno..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="student-list-container">
        {loading ? (
          <div className="students-loader-wrapper">
            <Loader text="Cargando alumnos..." size="medium" />
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="empty-state">
            <p>No hay alumnos registrados.</p>
          </div>
        ) : (
          filteredStudents.map((item) => (
            <StudentCard
              key={item.id}
              name={item.full_name}
              plan={item.plans?.name || 'Sin Plan'}
              status={getStatus(item.plan_expiration_date, !!item.plan_id)}
              phone={item.phone}
              email={item.email}
              onPress={() => {
                setEditingStudentId(item.id);
                setIsModalOpen(true);
              }}
              onDelete={() => setDeletingId(item.id)}
            />
          ))
        )}
      </div>

      <StudentFormModal
        key={editingStudentId ?? 'new'}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingStudentId(null);
        }}
        studentId={editingStudentId}
        onSuccess={() => {
          setIsModalOpen(false);
          fetchStudents();
        }}
      />

      <ConfirmModal
        isOpen={!!deletingId}
        title="Desvincular Alumno"
        message="¿Desvincular a este alumno del estudio? Perderá el acceso a las clases del estudio y se conservará su historial."
        confirmText="Desvincular"
        cancelText="Volver"
        isDestructive={true}
        isBusy={isDeleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  );
}
