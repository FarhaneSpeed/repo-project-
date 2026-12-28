import { useEffect, useState } from 'react';
import { apiFetch } from './api';

// Arrondissements de la commune de l'utilisateur connecté.
export default function useArrondissements() {
  const [arrondissements, setArrondissements] = useState([]);

  useEffect(() => {
    let active = true;
    apiFetch('http://localhost:5000/api/v1/arrondissements')
      .then((response) => response.json())
      .then((payload) => {
        if (active && payload.success) setArrondissements(payload.data);
      })
      .catch((error) => console.error('Chargement des arrondissements impossible :', error));
    return () => { active = false; };
  }, []);

  return arrondissements;
}
