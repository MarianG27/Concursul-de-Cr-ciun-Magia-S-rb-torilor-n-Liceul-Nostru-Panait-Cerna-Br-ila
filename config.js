/* Configurația publică a site-ului (NU conține parole sau chei secrete).
   Cheia „publishable” Supabase e făcută să fie publică: accesul real e controlat
   de regulile din baza de date (RLS) și de funcțiile de pe server. */
window.CONCURS = {
  SUPABASE_URL: 'https://tmifmuawkjwkcmjanoso.supabase.co',
  SUPABASE_KEY: 'sb_publishable_bg9ToiXcosPF5hy6gEmmfA_lTnvH73k',
  // Cheie Cloudflare Turnstile de TEST (trece mereu). Înainte de versiunea oficială,
  // înlocuiește-o cu cheia ta reală (Site Key) din dashboard-ul Cloudflare.
  TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
  // Contul de administrator cu nume de utilizator se autentifică pe adresa <utilizator>@admin.invalid
  ADMIN_DOMAIN: 'admin.invalid',
  BUCKET: 'class-photos'
};
