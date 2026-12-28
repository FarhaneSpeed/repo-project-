import { useState, useEffect } from 'react';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import SuperAdminDashboard from './pages/admin/SuperAdminDashboard';
import CommercantDashboard from './pages/merchant/CommercantDashboard';
import './index.css';

export default function App() {
  const [currentView, setCurrentView] = useState('login');
  const [user, setUser] = useState(() => {
    const storedUser = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    if (!storedUser || !token) return null;

    try {
      return JSON.parse(storedUser);
    } catch (error) {
      console.error("Erreur lors de la lecture des données utilisateur", error);
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      return null;
    }
  });

  useEffect(() => {
    const handleAuthExpired = () => {
      setUser(null);
      setCurrentView('login');
    };

    window.addEventListener('auth:expired', handleAuthExpired);
    return () => window.removeEventListener('auth:expired', handleAuthExpired);
  }, []);

  useEffect(() => {
    if (!user) return;

    const sendHeartbeat = async () => {
      const token = localStorage.getItem('token');
      if (!token) return;

      await fetch('http://localhost:5000/api/v1/auth/heartbeat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      }).catch(() => {});
    };

    sendHeartbeat();
    const heartbeatInterval = window.setInterval(sendHeartbeat, 60 * 1000);
    return () => window.clearInterval(heartbeatInterval);
  }, [user]);

  const handleLoginSuccess = (userData, token) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
  };

  const handleLogout = async () => {
    const refreshToken = localStorage.getItem('refreshToken');

    if (refreshToken) {
      await fetch('http://localhost:5000/api/v1/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      }).catch(() => {});
    }

    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    setUser(null);
    setCurrentView('login');
  };

  // 1. Redirection des administrateurs et des agents municipaux
  if (user && (
    user.email === 'superadmin@mairie.ga' ||
    user.role === 'SUPER_ADMIN' ||
    user.role === 'ADMIN' ||
    user.type_entite === 'SUPER_ADMIN' ||
    user.role === 'AGENT_MUNICIPAL'
  )) {
    return (
      <SuperAdminDashboard
        user={user}
        onLogout={handleLogout}
        onUserUpdated={(updatedUser) => {
          // Conserve la commune, absente de la réponse du profil.
          const nextUser = { ...user, ...updatedUser };
          localStorage.setItem('user', JSON.stringify(nextUser));
          setUser(nextUser);
        }}
      />
    );
  }

  // 2. Redirection si l'utilisateur est un Commerçant (Attributaire)
  if (user && (user.role === 'COMMERCANT' || user.type_entite === 'COMMERCANT')) {
    return <CommercantDashboard user={user} onLogout={handleLogout} />;
  }

  // 3. Sinon, affichage des pages d'authentification (Login / Register)
  return (
    <div className="w-full min-h-screen flex flex-col bg-slate-950">
      {currentView === 'login' ? (
        <LoginPage 
          onSwitchToRegister={() => setCurrentView('register')} 
          onLoginSuccess={handleLoginSuccess}
        />
      ) : (
        <RegisterPage 
          onSwitchToLogin={() => setCurrentView('login')} 
        />
      )}
    </div>
  );
}