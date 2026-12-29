import { Trash2, Pencil, ShieldCheck } from 'lucide-react';
import type { UserProfile } from '@/core/types/users.types';
import { DataTable, type Column, Button } from '@/ui';
import type { TeacherListProps } from './TeacherList.types';
import './TeacherList.css';

export function TeacherList({ teachers, loading, onDelete, onEdit, onManageRoles }: TeacherListProps) {
  const columns: Column<UserProfile>[] = [
    {
      key: 'name_contact',
      header: 'Nombre y Contacto',
      className: 'mobile-card-header',
      render: (teacher) => (
        <div className="teacher-list-name-cell">
          <div className="teacher-list-avatar">
            {teacher.full_name.charAt(0).toUpperCase()}
          </div>
          <div className="teacher-list-person">
            <div className="teacher-list-person__name">{teacher.full_name}</div>
            <div className="teacher-list-person__meta">{teacher.email}</div>
            {teacher.phone && teacher.phone !== '-' && (
              <div className="teacher-list-person__meta">
                {teacher.phone}
              </div>
            )}
          </div>
        </div>
      )
    },
    {
      key: 'commissions',
      header: 'Comisiones Asignadas',
      render: (teacher) => (
        <div className="cell-flex teacher-list-commissions">
          {teacher.classes && teacher.classes.length > 0 ? (
            teacher.classes.map((cls, idx) => (
              <div key={idx} className="teacher-list-commission-row">
                <span style={{ marginRight: '0.5rem' }}>{cls.activity_name}:</span>
                <span className="text-success">{cls.teacher_commission_pct}%</span>
              </div>
            ))
          ) : (
            <span className="teacher-list-empty">Sin clases</span>
          )}
        </div>
      )
    },
    {
      key: 'actions',
      header: 'Acciones',
      render: (teacher) => (
        <div className="actions-flex teacher-list-actions">
          <Button
            variant="icon"
            onClick={() => onManageRoles(teacher)}
            title="Gestionar roles"
            aria-label="Gestionar roles"
          >
            <ShieldCheck size={18} />
          </Button>
          <Button variant="icon" onClick={() => onEdit(teacher)}>
            <Pencil size={18} />
          </Button>
          <Button variant="danger" onClick={() => onDelete(teacher.id)}>
            <Trash2 size={18} />
          </Button>
        </div>
      )
    }
  ];

  return (
    <DataTable
      columns={columns}
      data={teachers}
      loading={loading}
      keyExtractor={(t) => t.id}
      emptyMessage="No hay profesores registrados."
    />
  );
}
