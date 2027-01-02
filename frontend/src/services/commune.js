// Nom de la commune de la session ouverte.
export default function communeName() {
  try {
    return JSON.parse(localStorage.getItem('user'))?.commune || 'Libreville';
  } catch {
    return 'Libreville';
  }
}
