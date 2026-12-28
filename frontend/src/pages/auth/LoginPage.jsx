import React, { useState } from 'react';
import { Mail, Lock, LogIn, ArrowRight } from 'lucide-react';
import './Auth.css';

export default function LoginPage({ onSwitchToRegister, onLoginSuccess }) {
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [communes, setCommunes] = useState([]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await fetch('http://localhost:5000/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (data.needCommune) {
        setCommunes(data.communes);
      }

      if (!response.ok) {
        throw new Error(data.message || 'Erreur lors de la connexion');
      }

      localStorage.setItem('token', data.accessToken);
      localStorage.setItem('refreshToken', data.refreshToken);
      localStorage.setItem('user', JSON.stringify(data.user));

      if (onLoginSuccess) {
        onLoginSuccess(data.user, data.accessToken);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card animate-fade-in">
        <div className="auth-header">
          <div className="logo-badge">
            <LogIn className="icon-lg" style={{ color: '#FFFFFF' }} />
          </div>
          <h2>Connexion Mairie</h2>
          <p>Plateforme des Locaux Municipaux</p>
        </div>

        {error && <div className="auth-error">{error}</div>}

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="input-group">
            <label>Adresse Email</label>
            <div className="input-with-icon">
              <Mail className="field-icon icon-md" />
              <input
                type="email"
                placeholder="superadmin@mairie.ga"
                value={formData.email}
                onChange={(e) => {
                  setCommunes([]);
                  setFormData({ email: e.target.value, password: formData.password });
                }}
                required
              />
            </div>
          </div>

          <div className="input-group">
            <label>Mot de passe</label>
            <div className="input-with-icon">
              <Lock className="field-icon icon-md" />
              <input
                type="password"
                placeholder="••••••••"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                required
              />
            </div>
          </div>

          {communes.length > 0 && (
            <div className="input-group">
              <label htmlFor="commune">Commune</label>
              <select
                id="commune"
                value={formData.tenant_slug || ''}
                onChange={(e) => setFormData({ ...formData, tenant_slug: e.target.value })}
                required
              >
                <option value="">Choisir…</option>
                {communes.map((commune) => (
                  <option key={commune.slug} value={commune.slug}>{commune.nom}</option>
                ))}
              </select>
            </div>
          )}

          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Connexion en cours...' : (
              <>
                <LogIn className="icon-md" /> Se connecter
              </>
            )}
          </button>
        </form>

        <div className="auth-footer">
          <p>
            Compte personnel administratif ou agent ?{' '}
            <button
              type="button"
              onClick={onSwitchToRegister}
              className="link-yellow"
              style={{ background: 'none', border: 'none', cursor: 'pointer', font: 'inherit', padding: 0 }}
            >
              S&apos;inscrire <ArrowRight className="icon-sm" />
            </button>
          </p>
          <p style={{ fontSize: '12px', marginTop: '6px', opacity: 0.85 }}>
            Les comptes commerçants sont créés uniquement par la mairie.
          </p>
        </div>
      </div>
    </div>
  );
}