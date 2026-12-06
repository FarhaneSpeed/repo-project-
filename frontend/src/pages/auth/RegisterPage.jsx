import { useState } from 'react';
import { User, Mail, Lock, Phone, MapPin, UserPlus, ArrowLeft } from 'lucide-react';
import './Auth.css';

export default function RegisterPage({ onSwitchToLogin }) {
  const [formData, setFormData] = useState({
    nom: '',
    prenom: '',
    email: '',
    mot_de_passe: '',
    telephone: '',
    adresse: '',
    arrondissement_id: 1
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      const response = await fetch('http://localhost:5000/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Erreur lors de l'inscription");
      }

      setSuccessMsg('Compte créé avec succès ! Redirection vers la connexion...');
      setTimeout(() => {
        onSwitchToLogin();
      }, 2000);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card animate-fade-in wide-card">
        <div className="auth-header">
          <div className="logo-badge yellow-badge">
            <UserPlus className="icon-lg" style={{ color: 'var(--primary-blue)' }} />
          </div>
          <h2>Création de Compte</h2>
          <p>Rejoignez la plateforme des locaux municipaux</p>
        </div>

        {error && <div className="auth-error">{error}</div>}
        {successMsg && <div className="auth-success">{successMsg}</div>}

        <form onSubmit={handleSubmit} className="auth-form grid-form">
          <div className="input-group">
            <label htmlFor="reg-nom">Nom</label>
            <div className="input-with-icon">
              <User className="field-icon icon-md" />
              <input 
                id="reg-nom"
                name="nom"
                type="text" 
                placeholder="Votre nom" 
                value={formData.nom}
                onChange={(e) => setFormData({ ...formData, nom: e.target.value })}
                required 
              />
            </div>
          </div>

          <div className="input-group">
            <label htmlFor="reg-prenom">Prénom</label>
            <div className="input-with-icon">
              <User className="field-icon icon-md" />
              <input 
                id="reg-prenom"
                name="prenom"
                type="text" 
                placeholder="Votre prénom" 
                value={formData.prenom}
                onChange={(e) => setFormData({ ...formData, prenom: e.target.value })}
              />
            </div>
          </div>

          <div className="input-group">
            <label htmlFor="reg-email">Adresse Email</label>
            <div className="input-with-icon">
              <Mail className="field-icon icon-md" />
              <input 
                id="reg-email"
                name="email"
                type="email" 
                placeholder="votre@email.com" 
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required 
              />
            </div>
          </div>

          <div className="input-group">
            <label htmlFor="reg-password">Mot de passe</label>
            <div className="input-with-icon">
              <Lock className="field-icon icon-md" />
              <input 
                id="reg-password"
                name="password"
                type="password" 
                placeholder="••••••••" 
                value={formData.mot_de_passe}
                onChange={(e) => setFormData({ ...formData, mot_de_passe: e.target.value })}
                required 
              />
            </div>
          </div>

          <div className="input-group">
            <label htmlFor="reg-phone">Téléphone</label>
            <div className="input-with-icon">
              <Phone className="field-icon icon-md" />
              <input 
                id="reg-phone"
                name="telephone"
                type="text" 
                placeholder="0600000000" 
                value={formData.telephone}
                onChange={(e) => setFormData({ ...formData, telephone: e.target.value })}
              />
            </div>
          </div>

          <div className="input-group full-width">
            <label htmlFor="reg-adresse">Adresse physique</label>
            <div className="input-with-icon">
              <MapPin className="field-icon icon-md" />
              <input 
                id="reg-adresse"
                name="adresse"
                type="text" 
                placeholder="Ex: Quartier Lalala, Libreville" 
                value={formData.adresse}
                onChange={(e) => setFormData({ ...formData, adresse: e.target.value })}
              />
            </div>
          </div>

          <div className="full-width-btn">
            <button type="submit" className="btn-tertiary" disabled={loading}>
              {loading ? "Inscription en cours..." : (
                <>
                  <UserPlus className="icon-md" /> S'inscrire
                </>
              )}
            </button>
          </div>
        </form>

        <div className="auth-footer">
          <p>
            Déjà un compte ?{' '}
            <button 
              type="button" 
              onClick={onSwitchToLogin} 
              className="link-blue"
              style={{ background: 'none', border: 'none', cursor: 'pointer', font: 'inherit', padding: 0 }}
            >
              <ArrowLeft className="icon-sm" /> Se connecter
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}