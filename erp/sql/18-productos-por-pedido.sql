-- =====================================================================
-- SINAN ERP · 18 - PRODUCTOS POR PEDIDO (ej: satén)
-- No llevan stock: las ventas no lo descuentan, no avisan para reponer.
-- Lo que se compra para hacerlos va como gasto en Finanzas (Mercadería).
-- No borra datos. Se puede volver a correr.
-- =====================================================================
alter table productos add column if not exists por_pedido boolean not null default false;

create or replace function public.aplicar_stock(p_producto bigint, p_color text, p_delta integer, p_crear boolean)
 returns void language plpgsql set search_path to 'public' as $function$
begin
  -- Los productos por pedido no llevan stock
  if exists (select 1 from productos where id = p_producto and por_pedido) then return; end if;
  update stock set cantidad = cantidad + p_delta
   where producto_id = p_producto and color = p_color;
  if not found and p_crear then
    insert into stock (producto_id, color, cantidad) values (p_producto, p_color, p_delta)
    on conflict (producto_id, color) do update set cantidad = stock.cantidad + excluded.cantidad;
  end if;
end $function$;
