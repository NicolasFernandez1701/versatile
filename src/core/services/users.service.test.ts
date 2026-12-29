import { describe, it, expect, vi, beforeEach } from 'vitest';
import { usersService } from './users.service';
import type { UserProfile, StudentOnboardingPayload } from '../types/users.types';

// ──────────────────────────────────────────────
// 1. Datos de prueba
// ──────────────────────────────────────────────

const mockStudents: UserProfile[] = [
  {
    id: 'stu-001',
    email: 'alumna@test.com',
    full_name: 'María García',
    role: 'student',
    created_at: '2024-03-15T10:00:00Z',
    plans: { id: 'plan-001', name: 'Plan Mensual', price: 25000, classes_per_week: 3 },
  },
  {
    id: 'stu-002',
    email: 'juan@test.com',
    full_name: 'Juan Pérez',
    role: 'student',
    created_at: '2024-03-10T08:00:00Z',
  },
];

const mockTeachers: UserProfile[] = [
  {
    id: 'tea-001',
    email: 'profe@test.com',
    full_name: 'Laura Martínez',
    role: 'teacher',
    created_at: '2024-02-01T09:00:00Z',
  },
];

const mockSpecialties = [
  { id: 'spec-001', name: 'Ballet Clásico' },
  { id: 'spec-002', name: 'Hip Hop' },
];

const STUDIO_ID = 'studio-001';

// ──────────────────────────────────────────────
// 2. Mock de Supabase
// ──────────────────────────────────────────────

const { mockFrom, mockRpc } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockRpc: vi.fn(),
}));

const { mockUpdateUser, mockSupabaseAuth } = vi.hoisted(() => {
  const mockUpdateUser = vi.fn();
  const mockSupabaseAuth = {
    auth: { updateUser: mockUpdateUser },
  };

  return { mockUpdateUser, mockSupabaseAuth };
});

vi.mock('./supabase', () => ({
  supabase: {
    from: mockFrom,
    rpc: mockRpc,
    auth: mockSupabaseAuth.auth,
  },
}));

vi.mock('../store/useAuthStore', () => ({
  useAuthStore: {
    getState: vi.fn(() => ({ current_studio_id: STUDIO_ID, user: { id: 'admin-001' } })),
  },
}));

describe('usersService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ────────────────────────────────────────────
  // getStudents (requires studioId)
  // ────────────────────────────────────────────
  describe('getStudents', () => {
    function createStudentsChain(data: UserProfile[] | null, error: Error | null = null) {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: vi.fn().mockResolvedValue({ data, error }),
            })),
          })),
        })),
      };
    }

    it('debería devolver la lista de alumnos filtrados por membresía del studio', async () => {
      const chain = createStudentsChain(mockStudents);
      mockFrom.mockReturnValue(chain);

      const result = await usersService.getStudents(STUDIO_ID);

      expect(result).toEqual(mockStudents);
      expect(result).toHaveLength(2);
      expect(mockFrom).toHaveBeenCalledWith('profiles');
      expect(chain.select).toHaveBeenCalledWith(expect.stringContaining('studio_members!inner(*)'));
    });

    it('debería lanzar error si Supabase falla', async () => {
      mockFrom.mockReturnValue(createStudentsChain(null, new Error('Error de conexión')));

      await expect(usersService.getStudents(STUDIO_ID)).rejects.toThrow('Error de conexión');
    });
  });

  // ────────────────────────────────────────────
  // getTeachers (requires studioId)
  // ────────────────────────────────────────────
  describe('getTeachers', () => {
    function createTeachersChain(data: UserProfile[] | null, error: Error | null = null) {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: vi.fn().mockResolvedValue({ data, error }),
            })),
          })),
        })),
      };
    }

    it('debería devolver la lista de profesores filtrados por membresía del studio', async () => {
      const chain = createTeachersChain(mockTeachers);
      mockFrom.mockReturnValue(chain);

      const result = await usersService.getTeachers(STUDIO_ID);

      expect(result).toEqual(mockTeachers);
      expect(result).toHaveLength(1);
      expect(mockFrom).toHaveBeenCalledWith('profiles');
      expect(chain.select).toHaveBeenCalledWith(expect.stringContaining('studio_members!inner(*)'));
    });

    it('debería lanzar error si Supabase falla', async () => {
      mockFrom.mockReturnValue(createTeachersChain(null, new Error('Error DB')));

      await expect(usersService.getTeachers(STUDIO_ID)).rejects.toThrow('Error DB');
    });
  });

  // ────────────────────────────────────────────
  // getSpecialties
  // ────────────────────────────────────────────
  describe('getSpecialties', () => {
    beforeEach(() => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          order: vi.fn().mockResolvedValue({ data: mockSpecialties, error: null }),
        })),
      });
    });

    it('debería devolver las especialidades', async () => {
      const result = await usersService.getSpecialties();

      expect(result).toEqual(mockSpecialties);
      expect(result).toHaveLength(2);
      expect(mockFrom).toHaveBeenCalledWith('specialties');
    });

    it('debería lanzar error si la consulta falla', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          order: vi.fn().mockResolvedValue({ data: null, error: new Error('Error al obtener especialidades') }),
        })),
      });

      await expect(usersService.getSpecialties()).rejects.toThrow('Error al obtener especialidades');
    });
  });

  // ────────────────────────────────────────────
  // updateUser
  // ────────────────────────────────────────────
  describe('updateUser', () => {
    beforeEach(() => {
      mockFrom.mockReturnValue({
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ error: null }),
        })),
      });
    });

    it('debería actualizar un usuario', async () => {
      await usersService.updateUser('stu-001', { full_name: 'Nombre Actualizado' });

      expect(mockFrom).toHaveBeenCalledWith('profiles');
    });

    it('debería lanzar error si la actualización falla', async () => {
      mockFrom.mockReturnValue({
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ error: new Error('Error al actualizar') }),
        })),
      });

      await expect(
        usersService.updateUser('stu-001', { full_name: 'Test' }),
      ).rejects.toThrow('Error al actualizar');
    });
  });

  // ────────────────────────────────────────────
  // deleteUser
  // ────────────────────────────────────────────
  describe('deleteUser', () => {
    // La baja desvincula vía RPC atómico. Nunca borra el perfil ni toca tablas directo.
    it('debería desvincular al miembro llamando al RPC', async () => {
      mockRpc.mockResolvedValue({ data: 1, error: null });

      await usersService.deleteUser('tea-001');

      expect(mockRpc).toHaveBeenCalledWith('unlink_studio_member', {
        p_studio_id: STUDIO_ID,
        p_user_id: 'tea-001',
      });
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it('debería lanzar el mensaje real si el RPC rechaza la operación', async () => {
      mockRpc.mockResolvedValue({
        data: null,
        error: { message: 'Access denied: only a studio admin can unlink members' },
      });

      await expect(usersService.deleteUser('tea-001')).rejects.toThrow(
        'Access denied: only a studio admin can unlink members',
      );
    });
  });

  // ────────────────────────────────────────────
  // updatePassword (usa supabase.auth.updateUser)
  // ────────────────────────────────────────────
  describe('updatePassword', () => {
    it('debería actualizar la contraseña', async () => {
      mockUpdateUser.mockResolvedValue({ error: null });

      await usersService.updatePassword('nueva-pass-123');

      expect(mockUpdateUser).toHaveBeenCalledWith({ password: 'nueva-pass-123' });
    });

    it('debería lanzar error si falla', async () => {
      mockUpdateUser.mockResolvedValue({ error: new Error('Error de Auth') });

      await expect(usersService.updatePassword('nueva-pass')).rejects.toThrow('Error de Auth');
    });
  });

  // ────────────────────────────────────────────
  // saveTeacherOnboardingDetails (insert + update)
  // ────────────────────────────────────────────
  describe('saveTeacherOnboardingDetails', () => {
    const DETAILS = {
      address: 'Av. Siempre Viva 123',
      birth_date: '1990-10-25',
      specialties: ['spec-001', 'spec-002'],
    };

    it('debería guardar los detalles vía RPC sin depender del studio del cliente', async () => {
      mockRpc.mockResolvedValue({ data: STUDIO_ID, error: null });

      await usersService.saveTeacherOnboardingDetails(DETAILS);

      expect(mockRpc).toHaveBeenCalledWith('save_teacher_onboarding_details', {
        p_address: 'Av. Siempre Viva 123',
        p_birth_date: '1990-10-25',
        p_specialties: ['spec-001', 'spec-002'],
      });
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it('debería lanzar el mensaje real si el RPC rechaza la operación', async () => {
      mockRpc.mockResolvedValue({
        data: null,
        error: { message: 'Access denied: user does not belong to any studio' },
      });

      await expect(usersService.saveTeacherOnboardingDetails(DETAILS)).rejects.toThrow(
        'Access denied: user does not belong to any studio',
      );
    });
  });

  // ────────────────────────────────────────────
  // assignStudentPlan — atomic assign_student_plan RPC
  // ────────────────────────────────────────────
  describe('assignStudentPlan', () => {
    it('llama al RPC assign_student_plan con studio, alumno y plan, y reporta la auditoría', async () => {
      mockRpc.mockResolvedValueOnce({
        data: { old_plan_id: 'plan-001', plan_change_id: 'pc-001' },
        error: null,
      });

      const result = await usersService.assignStudentPlan('stu-001', 'plan-002');

      expect(mockRpc).toHaveBeenCalledWith('assign_student_plan', {
        p_studio_id: 'studio-001',
        p_student_id: 'stu-001',
        p_new_plan_id: 'plan-002',
      });
      expect(result).toEqual({ planChangeAudited: true });
    });

    it('lanza error si no hay studio activo', async () => {
      const { useAuthStore } = await import('../store/useAuthStore');
      vi.mocked(useAuthStore.getState).mockReturnValueOnce(
        { current_studio_id: null } as ReturnType<typeof useAuthStore.getState>,
      );

      await expect(usersService.assignStudentPlan('stu-001', 'plan-002')).rejects.toThrow(
        'No active studio',
      );
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('lanza error si el RPC falla: la atomicidad garantiza que nada quedó persistido', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: new Error('Error al asignar plan') });

      await expect(usersService.assignStudentPlan('stu-001', 'plan-002')).rejects.toThrow(
        'Error al asignar plan',
      );
    });

    it('reporta planChangeAudited: false si el RPC no devolvió plan_change_id', async () => {
      mockRpc.mockResolvedValueOnce({ data: { old_plan_id: 'plan-001' }, error: null });

      const result = await usersService.assignStudentPlan('stu-001', 'plan-002');

      expect(result).toEqual({ planChangeAudited: false });
    });
  });

  // ────────────────────────────────────────────
  // inviteMember — create_member_invitation RPC (migration 010)
  // ────────────────────────────────────────────
  describe('inviteMember', () => {
    it('llama al RPC con el email normalizado y el studio activo, y devuelve el id de invitación', async () => {
      mockRpc.mockResolvedValueOnce({ data: 'inv-001', error: null });

      const result = await usersService.inviteMember({
        email: '  Nueva@Ejemplo.COM ',
        role: 'teacher',
      });

      expect(mockRpc).toHaveBeenCalledWith('create_member_invitation', {
        p_email: 'nueva@ejemplo.com',
        p_role: 'teacher',
        p_studio_id: STUDIO_ID,
      });
      expect(result).toBe('inv-001');
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it('lanza error en español si no hay studio activo y no llama al RPC', async () => {
      const { useAuthStore } = await import('../store/useAuthStore');
      vi.mocked(useAuthStore.getState).mockReturnValueOnce(
        { current_studio_id: null } as ReturnType<typeof useAuthStore.getState>,
      );

      await expect(
        usersService.inviteMember({ email: 'nueva@ejemplo.com', role: 'student' }),
      ).rejects.toThrow('No hay un estudio activo');
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('propaga el mensaje real del RPC cuando la invitación es rechazada', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'Ese email ya pertenece a un miembro del estudio' },
      });

      await expect(
        usersService.inviteMember({ email: 'miembro@ejemplo.com', role: 'student' }),
      ).rejects.toThrow('Ese email ya pertenece a un miembro del estudio');
    });

    it('lanza error si el RPC no devuelve un id de invitación', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: null });

      await expect(
        usersService.inviteMember({ email: 'nueva@ejemplo.com', role: 'teacher' }),
      ).rejects.toThrow('No se pudo crear la invitación');
    });
  });

  // ────────────────────────────────────────────
  // linkSelfAsTeacher — link_self_as_teacher RPC (migration 010)
  // ────────────────────────────────────────────
  describe('linkSelfAsTeacher', () => {
    it('llama al RPC con el studio recibido', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: null });

      await usersService.linkSelfAsTeacher(STUDIO_ID);

      expect(mockRpc).toHaveBeenCalledWith('link_self_as_teacher', {
        p_studio_id: STUDIO_ID,
      });
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it('propaga el mensaje real del RPC cuando el guard rechaza la operación', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'Solo un administrador del estudio puede agregarse como profesor' },
      });

      await expect(usersService.linkSelfAsTeacher(STUDIO_ID)).rejects.toThrow(
        'Solo un administrador del estudio puede agregarse como profesor',
      );
    });
  });

  // ────────────────────────────────────────────
  // completeOnboarding — complete_onboarding RPC (migration 010)
  // ────────────────────────────────────────────
  describe('completeOnboarding', () => {
    it('llama al RPC sin parámetros', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: null });

      await usersService.completeOnboarding();

      expect(mockRpc).toHaveBeenCalledWith('complete_onboarding');
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it('propaga el error del RPC', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'Access denied: sesión no válida' },
      });

      await expect(usersService.completeOnboarding()).rejects.toThrow(
        'Access denied: sesión no válida',
      );
    });
  });

  // ────────────────────────────────────────────
  // saveStudentOnboardingDetails — save_student_onboarding_details RPC
  // ────────────────────────────────────────────
  describe('saveStudentOnboardingDetails', () => {
    const PAYLOAD: StudentOnboardingPayload = {
      document_id: '30111222',
      birth_date: '1995-04-12',
      age: 30,
      address: 'Av. Siempre Viva 742',
      occupation: 'Docente',
      emergency_contact_name: 'Ana Pérez',
      emergency_contact_phone: '+5491100000000',
      chronic_diseases: 'Ninguna',
      allergies: 'Ninguna',
      recent_injuries: 'Esguince 2023',
      medications: 'Ninguna',
      medical_certificate_url: 'https://files.test/cert.pdf',
      medical_certificate_status: 'pending',
      currently_active: true,
      training_experience: 'Intermedio',
      daily_work_activity: 'Sedentaria',
      main_objectives: ['Flexibilidad', 'Fuerza'],
      preferred_schedule: 'Mañana',
      agreed_to_data_protection: true,
      agreed_to_medical_exoneration: true,
      agreed_to_facility_rules: true,
      agreed_to_image_rights: false,
    };

    it('mapea los 22 campos del payload a los parámetros exactos del RPC', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: null });

      await usersService.saveStudentOnboardingDetails(PAYLOAD);

      expect(mockRpc).toHaveBeenCalledWith('save_student_onboarding_details', {
        p_document_id: '30111222',
        p_birth_date: '1995-04-12',
        p_age: 30,
        p_address: 'Av. Siempre Viva 742',
        p_occupation: 'Docente',
        p_emergency_contact_name: 'Ana Pérez',
        p_emergency_contact_phone: '+5491100000000',
        p_chronic_diseases: 'Ninguna',
        p_allergies: 'Ninguna',
        p_recent_injuries: 'Esguince 2023',
        p_medications: 'Ninguna',
        p_medical_certificate_url: 'https://files.test/cert.pdf',
        p_medical_certificate_status: 'pending',
        p_currently_active: true,
        p_training_experience: 'Intermedio',
        p_daily_work_activity: 'Sedentaria',
        p_main_objectives: ['Flexibilidad', 'Fuerza'],
        p_preferred_schedule: 'Mañana',
        p_agreed_to_data_protection: true,
        p_agreed_to_medical_exoneration: true,
        p_agreed_to_facility_rules: true,
        p_agreed_to_image_rights: false,
      });
      // The RPC derives profile_id from auth.uid(): no client profile/studio id is sent.
      const rpcPayload = mockRpc.mock.calls[0][1] as Record<string, unknown>;
      expect(Object.keys(rpcPayload)).toHaveLength(22);
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it('propaga el mensaje real del RPC cuando falla', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'Access denied: user does not belong to any studio' },
      });

      await expect(usersService.saveStudentOnboardingDetails(PAYLOAD)).rejects.toThrow(
        'Access denied: user does not belong to any studio',
      );
    });
  });

  // ────────────────────────────────────────────
  // getMemberRoles / addMemberRole / removeMemberRole
  // ────────────────────────────────────────────
  describe('getMemberRoles', () => {
    it('consulta los roles del miembro dentro del studio', async () => {
      const chain = {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({
              data: [{ role: 'teacher' }, { role: 'student' }],
              error: null,
            }),
          })),
        })),
      };
      mockFrom.mockReturnValue(chain);

      const result = await usersService.getMemberRoles(STUDIO_ID, 'user-001');

      expect(result).toEqual(['teacher', 'student']);
      expect(mockFrom).toHaveBeenCalledWith('studio_members');
      expect(chain.select).toHaveBeenCalledWith('role');
      const firstEq = chain.select.mock.results[0].value.eq;
      expect(firstEq).toHaveBeenCalledWith('studio_id', STUDIO_ID);
      const secondEq = firstEq.mock.results[0].value.eq;
      expect(secondEq).toHaveBeenCalledWith('user_id', 'user-001');
    });

    it('devuelve un arreglo vacío si no hay filas', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ data: null, error: null }),
          })),
        })),
      });

      await expect(usersService.getMemberRoles(STUDIO_ID, 'user-001')).resolves.toEqual([]);
    });

    it('lanza error si la consulta falla', async () => {
      mockFrom.mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ data: null, error: new Error('Error al obtener roles') }),
          })),
        })),
      });

      await expect(usersService.getMemberRoles(STUDIO_ID, 'user-001')).rejects.toThrow(
        'Error al obtener roles',
      );
    });
  });

  describe('addMemberRole', () => {
    it('llama al RPC add_member_role con studio, usuario y rol', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: null });

      await usersService.addMemberRole(STUDIO_ID, 'user-001', 'teacher');

      expect(mockRpc).toHaveBeenCalledWith('add_member_role', {
        p_studio_id: STUDIO_ID,
        p_user_id: 'user-001',
        p_role: 'teacher',
      });
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it('propaga el mensaje real en español del RPC cuando falla', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'El miembro ya tiene ese rol en el estudio' },
      });

      await expect(
        usersService.addMemberRole(STUDIO_ID, 'user-001', 'student'),
      ).rejects.toThrow('El miembro ya tiene ese rol en el estudio');
    });

    it('usa un mensaje de respaldo si el RPC falla sin mensaje', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: { message: '' } });

      await expect(
        usersService.addMemberRole(STUDIO_ID, 'user-001', 'student'),
      ).rejects.toThrow('No se pudo agregar el rol');
    });
  });

  describe('removeMemberRole', () => {
    it('llama al RPC remove_member_role con studio, usuario y rol', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: null });

      await usersService.removeMemberRole(STUDIO_ID, 'user-001', 'student');

      expect(mockRpc).toHaveBeenCalledWith('remove_member_role', {
        p_studio_id: STUDIO_ID,
        p_user_id: 'user-001',
        p_role: 'student',
      });
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it('propaga el mensaje real en español del RPC cuando falla', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: {
          message:
            'El miembro no puede quedar sin roles en el estudio; para quitarlo por completo usá la desvinculación',
        },
      });

      await expect(
        usersService.removeMemberRole(STUDIO_ID, 'user-001', 'student'),
      ).rejects.toThrow(
        'El miembro no puede quedar sin roles en el estudio; para quitarlo por completo usá la desvinculación',
      );
    });

    it('usa un mensaje de respaldo si el RPC falla sin mensaje', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: { message: '' } });

      await expect(
        usersService.removeMemberRole(STUDIO_ID, 'user-001', 'teacher'),
      ).rejects.toThrow('No se pudo quitar el rol');
    });
  });

  // ────────────────────────────────────────────
  // updateMemberProfile — update_member_profile RPC
  // ────────────────────────────────────────────
  describe('updateMemberProfile', () => {
    it('envía los campos provistos al RPC y nunca incluye el email', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: null });

      await usersService.updateMemberProfile('stu-001', {
        full_name: 'María García',
        phone: '1155556666',
        promotion_discount_pct: 15,
        promotion_expiration_date: '2025-12-31',
      });

      expect(mockRpc).toHaveBeenCalledWith('update_member_profile', {
        p_profile_id: 'stu-001',
        p_full_name: 'María García',
        p_phone: '1155556666',
        p_promotion_discount_pct: 15,
        p_promotion_expiration_date: '2025-12-31',
      });
      const rpcPayload = mockRpc.mock.calls[0][1] as Record<string, unknown>;
      expect(Object.keys(rpcPayload).some((key) => key.includes('email'))).toBe(false);
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it('envía null en los campos omitidos (el RPC deja el valor existente intacto)', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: null });

      await usersService.updateMemberProfile('tea-001', { full_name: 'Laura Martínez' });

      expect(mockRpc).toHaveBeenCalledWith('update_member_profile', {
        p_profile_id: 'tea-001',
        p_full_name: 'Laura Martínez',
        p_phone: null,
        p_promotion_discount_pct: null,
        p_promotion_expiration_date: null,
      });
    });

    it('propaga el mensaje real del RPC cuando el guard rechaza la edición', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'Solo un administrador del estudio puede editar perfiles de miembros' },
      });

      await expect(
        usersService.updateMemberProfile('stu-001', { phone: '1155556666' }),
      ).rejects.toThrow('Solo un administrador del estudio puede editar perfiles de miembros');
    });

    it('descarta cualquier email recibido en runtime: nunca viaja al RPC', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: null });

      // Simulates a JS caller sneaking an email into the fields object.
      const fieldsWithEmail = { full_name: 'María García', email: 'hack@test.com' } as {
        full_name?: string;
      };

      await usersService.updateMemberProfile('stu-001', fieldsWithEmail);

      const rpcPayload = mockRpc.mock.calls[0][1] as Record<string, unknown>;
      expect(Object.keys(rpcPayload).some((key) => key.includes('email'))).toBe(false);
      expect(mockRpc).toHaveBeenCalledWith('update_member_profile', {
        p_profile_id: 'stu-001',
        p_full_name: 'María García',
        p_phone: null,
        p_promotion_discount_pct: null,
        p_promotion_expiration_date: null,
      });
    });
  });
});
