-- =====================================================================
-- SINAN ERP · 19 - CANAL TIKTOK EN EL CALENDARIO DE CONTENIDO
-- Suma "TikTok" a los canales de las publicaciones. No borra datos.
-- =====================================================================
alter table publicaciones drop constraint if exists publicaciones_canal_check;
alter table publicaciones add constraint publicaciones_canal_check check (canal in ('Instagram','TikTok','Canal WA','Ambos'));
