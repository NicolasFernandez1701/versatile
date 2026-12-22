import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useResetPasswordForm } from '@/core/hooks/auth/useResetPasswordForm';
import { Button } from '@/ui';
import './auth.css';
import './reset-password.css';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const {
    checkingSession,
    hasSession,
    password,
    confirmPassword,
    loading,
    error,
    success,
    setPassword,
    setConfirmPassword,
    handleSubmit,
  } = useResetPasswordForm();

  useEffect(() => {
    if (success) navigate('/login');
  }, [success, navigate]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSubmit();
  };

  if (checkingSession) {
    return (
      <div className="auth-container">
        <div className="auth-scroll-content">
          <p className="auth-form-subtitle">Verificando enlace...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-container">
      <div className="auth-scroll-content">
        <div className="auth-logo-container">
          <img src="/versatile-logo.png" alt="Versatile Logo" className="auth-logo-image" />
        </div>

        <div className="auth-form-container">
          {!hasSession ? (
            <>
              <h2 className="auth-form-title">Enlace inválido</h2>
              <div className="auth-error-message">
                El enlace expiró o ya fue usado. Pedí uno nuevo.
              </div>
              <p className="auth-footer">
                <Link to="/login" className="auth-link">
                  Volver a iniciar sesión
                </Link>
              </p>
            </>
          ) : success ? (
            <>
              <h2 className="auth-form-title">Contraseña actualizada</h2>
              <div className="auth-success-message">
                Contraseña actualizada. Ya podés iniciar sesión con tu nueva contraseña.
              </div>
              <p className="auth-footer">
                <Link to="/login" className="auth-link">
                  Volver a iniciar sesión
                </Link>
              </p>
            </>
          ) : (
            <>
              <h2 className="auth-form-title">Restablecer contraseña</h2>
              <p className="auth-form-subtitle">Elegí una nueva contraseña para tu cuenta</p>

              <form onSubmit={onSubmit} className="auth-form">
                {error && <div className="auth-error-message">{error}</div>}

                <div className="auth-input-group">
                  <input
                    type="password"
                    placeholder="Nueva contraseña"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="auth-input"
                    autoComplete="new-password"
                  />
                </div>

                <div className="auth-input-group">
                  <input
                    type="password"
                    placeholder="Confirmar contraseña"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="auth-input"
                    autoComplete="new-password"
                  />
                </div>

                <p className="auth-field-hint">
                  Mínimo 8 caracteres, con al menos una letra y un número.
                </p>

                <Button type="submit" loading={loading} className="auth-submit-btn">
                  Guardar nueva contraseña
                </Button>
              </form>

              <p className="auth-footer">
                <Link to="/login" className="auth-link">
                  Volver a iniciar sesión
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
