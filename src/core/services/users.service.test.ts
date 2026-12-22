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

// Mockeamos @supabase/supabase-js completa para controlar authClient
const { mockSignUp, mockUpdateUser, mockGetSession, mockSupabaseAuth } = vi.hoisted(() => {
  const mockSignUp = vi.fn();
  const mockUpdateUser = vi.fn();
  const mockGetSession = vi.fn();
  const mockSupabaseAuth = {
    auth: { signUp: mockSignUp, updateUser: mockUpdateUser, getSession: mockGetSession },
  };

  return { mockSignUp, mockUpdateUser, mockGetSession, mockSupabaseAuth };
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

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: { signUp: mockSignUp, updateUser: mockUpdateUser },
  })),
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
  // createUser — requires explicit password + studio_id
  // ────────────────────────────────────────────
  describe('createUser', () => {
    const payload = {
      email: 'nuevo@test.com',
      full_name: 'Nuevo Usuario',
      role: 'student' as const,
      password: 'pass123',
      studio_id: STUDIO_ID,
    };

    it('debería crear un usuario en Auth con studio_id en options.data', async () => {
      mockSignUp.mockResolvedValue({
        data: { user: { id: 'new-001' } },
        error: null,
      });

      await usersService.createUser(payload);

      expect(mockSignUp).toHaveBeenCalledWith({
        email: payload.email,
        password: payload.password,
        options: {
          data: {
            full_name: payload.full_name,
            phone: undefined,
            role: payload.role,
            studio_id: STUDIO_ID,
          },
        },
      });
    });

    it('debería lanzar error si Auth falla', async () => {
      mockSignUp.mockResolvedValue({
        data: { user: null },
        error: new Error('Email ya registrado'),
      });

      await expect(usersService.createUser(payload)).rejects.toThrow('Email ya registrado');
    });

    it('debería lanzar error si no devuelve user', async () => {
      mockSignUp.mockResolvedValue({
        data: { user: null },
        error: null,
      });

      await expect(usersService.createUser(payload)).rejects.toThrow('No se pudo crear el usuario');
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
  // saveOnboardingDetails (insert + update)
  // ────────────────────────────────────────────
  describe('saveOnboardingDetails', () => {
    beforeEach(() => {
      mockFrom.mockReturnValue({
        insert: vi.fn(() => ({
          then: undefined,
        })),
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ error: null }),
        })),
      });
    });

    it('debería guardar detalles con studio_id y marcar onboarding como completo', async () => {
      const insertFn = vi.fn().mockResolvedValue({ error: null });
      mockFrom.mockReturnValueOnce({ insert: insertFn });
      mockFrom.mockReturnValueOnce({
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ error: null }),
        })),
      });

      await usersService.saveOnboardingDetails('stu-001', { birth_date: '2000-01-01' } as StudentOnboardingPayload);

      expect(insertFn).toHaveBeenCalledWith([
        expect.objectContaining({ profile_id: 'stu-001', studio_id: STUDIO_ID }),
      ]);
      expect(mockFrom).toHaveBeenCalledTimes(2);
      expect(mockFrom).toHaveBeenNthCalledWith(1, 'student_details');
      expect(mockFrom).toHaveBeenNthCalledWith(2, 'profiles');
    });

    it('debería lanzar error si el insert falla', async () => {
      mockFrom.mockReturnValue({
        insert: vi.fn().mockResolvedValue({ error: new Error('Error al insertar detalles') }),
      });

      await expect(
        usersService.saveOnboardingDetails('stu-001', { birth_date: '2000-01-01' } as StudentOnboardingPayload),
      ).rejects.toThrow('Error al insertar detalles');
    });

    it('debería lanzar error si el update falla', async () => {
      mockFrom.mockReturnValueOnce({
        insert: vi.fn().mockResolvedValue({ error: null }),
      });
      mockFrom.mockReturnValueOnce({
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ error: new Error('Error al actualizar perfil') }),
        })),
      });

      await expect(
        usersService.saveOnboardingDetails('stu-001', { birth_date: '2000-01-01' } as StudentOnboardingPayload),
      ).rejects.toThrow('Error al actualizar perfil');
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
  // addSelfAsTeacher
  // ────────────────────────────────────────────
  describe('addSelfAsTeacher', () => {
    const USER_ID = 'admin-user-001';

    beforeEach(() => {
      mockGetSession.mockResolvedValue({
        data: { session: { user: { id: USER_ID } } },
        error: null,
      });
    });

    function createMembershipCheckChain(existing: object | null) {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: existing, error: null }),
              })),
            })),
          })),
        })),
      };
    }

    it('debería insertar una membresía de profesor para el usuario actual y marcar onboarding como completado', async () => {
      const insertFn = vi.fn().mockResolvedValue({ error: null });
      const updateEqFn = vi.fn().mockResolvedValue({ error: null });
      const updateFn = vi.fn(() => ({ eq: updateEqFn }));
      mockFrom.mockReturnValueOnce(createMembershipCheckChain(null));
      mockFrom.mockReturnValueOnce({ insert: insertFn });
      mockFrom.mockReturnValueOnce({ update: updateFn });

      await usersService.addSelfAsTeacher(STUDIO_ID);

      expect(mockFrom).toHaveBeenNthCalledWith(1, 'studio_members');
      expect(mockFrom).toHaveBeenNthCalledWith(2, 'studio_members');
      expect(mockFrom).toHaveBeenNthCalledWith(3, 'profiles');
      expect(insertFn).toHaveBeenCalledWith([
        expect.objectContaining({
          studio_id: STUDIO_ID,
          user_id: USER_ID,
          role: 'teacher',
        }),
      ]);
      expect(updateFn).toHaveBeenCalledWith({ has_completed_onboarding: true });
      expect(updateEqFn).toHaveBeenCalledWith('id', USER_ID);
    });

    it('debería lanzar error descriptivo si ya existe membresía de profesor', async () => {
      mockFrom.mockReturnValue(createMembershipCheckChain({ id: 'existing-membership' }));

      await expect(usersService.addSelfAsTeacher(STUDIO_ID)).rejects.toThrow(
        'Ya sos profesor de este estudio',
      );
    });

    it('debería lanzar error si no hay sesión activa', async () => {
      mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

      await expect(usersService.addSelfAsTeacher(STUDIO_ID)).rejects.toThrow(
        'No hay sesión activa',
      );
    });

    it('debería propagar el error si falla la inserción', async () => {
      mockFrom.mockReturnValueOnce(createMembershipCheckChain(null));
      mockFrom.mockReturnValueOnce({
        insert: vi.fn().mockResolvedValue({ error: new Error('Error DB') }),
      });

      await expect(usersService.addSelfAsTeacher(STUDIO_ID)).rejects.toThrow('Error DB');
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
