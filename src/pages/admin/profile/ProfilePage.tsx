import { LogOut, Sun, Moon, Monitor, Shield, Mail } from 'lucide-react';
import './profile.css';
import { Button, ConfirmModal, Input } from '@/ui';
import { useThemeStore } from '@/core/store/useThemeStore';
import { useAdminProfile } from '@/core/hooks/admin/useAdminProfile';
import { useState } from 'react';

export function ProfilePage() {
  const {
    user,
    isAdmin,
    fullName,
    phone,
    saving,
    error: profileError,
    setFullName,
    setPhone,
    save,
    logout,
  } = useAdminProfile();
  const { theme: themeMode, setTheme } = useThemeStore();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const profileRole = user?.profile?.role;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await save();
  };

  const handleLogout = () => {
    setShowLogoutConfirm(true);
  };

  const confirmLogout = async () => {
    await logout();
  };

  const getInitials = (name: string) => {
    if (!name) return 'VS';
    return name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  const getRoleName = (role: string) => {
    if (role === 'admin') return 'Administrador';
    if (role === 'teacher') return 'Profesor';
    return 'Alumno';
  };

  return (
    <div className="page-container profile-container">
      <div className="profile-header">
        <div className="avatar-circle">
          <span className="avatar-text">
            {getInitials(user?.profile?.full_name || user?.user_metadata?.full_name || '')}
          </span>
        </div>
        <h2 className="user-name">
          {user?.profile?.full_name || user?.user_metadata?.full_name || 'Usuario Versatile'}
        </h2>
        <div className="role-badge">
          <Shield size={14} />
          <span>{getRoleName(profileRole || 'student')}</span>
        </div>
      </div>

      <div className="profile-sections">
        <div className="profile-group">
          <h3 className="section-title">Información de la Cuenta</h3>
          <div className="profile-card">
            <div className="list-item">
              <Mail className="list-icon" size={24} />
              <div className="list-content">
                <span className="list-title">Correo Electrónico</span>
                <span className="list-desc">{user?.email || 'No disponible'}</span>
              </div>
            </div>
          </div>
        </div>

        {isAdmin && (
          <div className="profile-group">
            <h3 className="section-title">Editar Perfil</h3>
            <div className="profile-card">
              <form className="standard-form" onSubmit={handleSaveProfile}>
                <Input
                  label="Nombre Completo"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
                <Input
                  label="Teléfono"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <Input
                  label="Correo Electrónico"
                  type="email"
                  value={user?.email || ''}
                  readOnly
                />
                <p
                  className="text-secondary"
                  style={{ fontSize: '0.85rem', marginTop: '-0.5rem', marginBottom: '1rem' }}
                >
                  El correo electrónico se gestiona a nivel de autenticación y no se puede modificar
                  desde acá.
                </p>
                {profileError && <div className="error-message">{profileError}</div>}
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Button type="submit" variant="primary" loading={saving}>
                    {saving ? 'Guardando...' : 'Guardar cambios'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        <div className="profile-group">
          <h3 className="section-title">Apariencia y Tema</h3>
          <div className="profile-card theme-card">
            <p className="theme-subtitle">Selecciona el tema de la interfaz:</p>
            <div className="theme-options">
              <button
                className={`theme-btn ${themeMode === 'light' ? 'active' : ''}`}
                onClick={() => setTheme('light')}
              >
                <Sun size={18} />
                <span>Claro</span>
              </button>
              <button
                className={`theme-btn ${themeMode === 'dark' ? 'active' : ''}`}
                onClick={() => setTheme('dark')}
              >
                <Moon size={18} />
                <span>Oscuro</span>
              </button>
              <button
                className={`theme-btn ${themeMode === 'system' ? 'active' : ''}`}
                onClick={() => setTheme('system')}
              >
                <Monitor size={18} />
                <span>Sistema</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <button className="btn-primary logout-btn-full hide-on-desktop" onClick={handleLogout}>
        <LogOut size={20} />
        <span>Cerrar Sesión</span>
      </button>

      <ConfirmModal
        isOpen={showLogoutConfirm}
        title="Cerrar Sesión"
        message="¿Estás seguro de que deseas salir de Versatile Studio?"
        confirmText="Salir"
        isDestructive={true}
        onConfirm={confirmLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </div>
  );
}
