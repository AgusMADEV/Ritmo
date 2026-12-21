// Configuración de la sincronización entre dispositivos (Supabase).
// Déjalo vacío para usar Ritmo solo en este dispositivo.
// Los dos valores están en Supabase → Project Settings → API.
// La clave publishable (o "anon") es pública por diseño: lo que protege
// los datos son las reglas de seguridad de supabase/schema.sql.
window.RITMO_CONFIG = {
  supabaseUrl: '',
  supabaseKey: '',
};
