// Datos de conexión con Supabase (Project Settings → API).
// La "anon public key" está pensada para ir en la web: la seguridad la ponen las reglas de schema.sql.
// NUNCA pongas aquí la "service_role key".
// Si los dejas vacíos, la app funciona en modo local (sin cuentas ni parte social).
window.MARCAPAGINAS_CONFIG = {
  // Opcional: clave de Google Books para buscar más portadas al día. Sin ella también funciona.
  googleBooksApiKey: 'AIzaSyAMVSPPkcymkhsDK5DXpnMWvAuy6BNFpdA',
  // ID de cliente de Google (público) para «Traer mi biblioteca de Google Play Libros».
  // Proyecto de Google Cloud «Marcapaginapp» (marcapaginapp-514812). El secreto del cliente NO se usa ni va aquí.
  googleClientId: '430128825773-evtrqmkmk256birm2m6r4jnn1modvj7q.apps.googleusercontent.com',
  supabaseUrl: 'https://lstppsvqsucaxdilniiv.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxzdHBwc3Zxc3VjYXhkaWxuaWl2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQxMzI4NjUsImV4cCI6MjEwOTcwODg2NX0.OJVCQbRh4VThEqflkaAJn7eJ9IWjYpglZVxRsMb3DyE'
};
