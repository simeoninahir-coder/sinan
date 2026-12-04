/* =====================================================================
   SECCIÓN · REPORTES
   Producto más vendido, ingresos por canal, resultado por evento
   y evolución mensual, con gráficos simples.
   ===================================================================== */
App.registrar({
  id: 'reportes', titulo: 'Reportes', icono: 'reportes', grupo: 'admin',
  descripcion: 'Cómo viene el negocio, en gráficos.',
  async render(cont) {
    const [v, eventos, movs, inscriptos] = await Promise.all([N.cargarVentas(), DB.listar('eventos', { orden: 'fecha' }), DB.listar('movimientos_financieros'),
      DB.listar('evento_inscriptos').catch(() => [])]);
    const entradasEv = U.agrupar(inscriptos.filter((i) => i.estado_pago === 'Confirmado'), (i) => i.evento_id);
    const periodos = [
      { valor: 'anio', texto: 'Este año' },
      { valor: '6', texto: 'Últimos 6 meses' },
      { valor: '12', texto: 'Últimos 12 meses' },
      { valor: '3', texto: 'Últimos 3 meses' },
      // Años anteriores (incluye las ventas históricas) y todo junto
      ...[...new Set(v.pedidos.map((p) => p.fecha.slice(0, 4)))].filter((a) => a < U.hoy().slice(0, 4)).sort().reverse().map((a) => ({ valor: 'y' + a, texto: 'Año ' + a })),
      { valor: 'todo', texto: 'Desde el principio' }
    ];
    cont.innerHTML = `<div class="barra-herramientas"><div class="filtros">
      <select aria-label="Período">${periodos.map((p) => `<option value="${p.valor}">${p.texto}</option>`).join('')}</select></div></div>
      <div data-reportes></div>`;
    const sel = cont.querySelector('select');

    function dibujar() {
      let meses;
      let hasta = U.hoy();
      if (sel.value === 'anio') { const n = Number(U.hoy().slice(5, 7)); meses = U.ultimosMeses(n); }
      else if (sel.value.startsWith('y')) { const a = sel.value.slice(1); meses = Array.from({ length: 12 }, (_, i) => a + '-' + String(i + 1).padStart(2, '0')); hasta = a + '-12-31'; }
      else if (sel.value === 'todo') { const prim = v.pedidos.map((p) => p.fecha).sort()[0] || U.hoy(); const d0 = U.fechaDeIso(prim.slice(0, 8) + '01'); meses = []; for (let d = d0; U.isoDeFecha(d) <= U.hoy(); d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) meses.push(U.isoDeFecha(d).slice(0, 7)); }
      else meses = U.ultimosMeses(Number(sel.value));
      const desde = meses[0] + '-01';
      const pedidos = v.pedidos.filter((p) => N.pedidoValido(p) && p.fecha >= desde && p.fecha <= hasta);
      const total = U.sumar(pedidos, (p) => p.total);

      // Productos
      const prods = App.rentabilidadProductos(v, desde, hasta);
      // Más vendidos: solo productos por unidad (sin lo mayorista)
      const porUnidades = prods.filter((p) => !p.mayorista).sort((a, b) => b.unidades - a.unidades || b.ingresos - a.ingresos);
      const top = porUnidades[0];
      const gan = U.sumar(prods, (p) => p.ganancia);

      // Canales
      const canales = Object.entries(U.agrupar(pedidos, (p) => p.canal))
        .map(([k, ps]) => ({ etiqueta: k, valor: U.sumar(ps, (p) => p.total), extra: `${ps.length} pedidos` })).sort((a, b) => b.valor - a.valor);

      // Medios de pago
      const medios = Object.entries(U.agrupar(pedidos, (p) => p.medio_pago || 'Sin definir'))
        .map(([k, ps]) => ({ etiqueta: k, valor: U.sumar(ps, (p) => p.total), extra: `${ps.length} ventas` })).sort((a, b) => b.valor - a.valor);

      // Eventos
      const ventasEv = U.agrupar(pedidos.filter((p) => p.evento_id), (p) => p.evento_id);
      const movsEv = U.agrupar(movs.filter((m) => m.evento_id), (m) => m.evento_id);
      const evs = eventos.filter((e) => e.fecha >= desde && e.fecha <= hasta && e.fecha <= U.hoy() && e.estado !== 'Cancelado').map((e) => {
        const ms = movsEv[e.id] || [];
        const res = U.sumar(ventasEv[e.id] || [], (p) => p.total) + U.sumar(entradasEv[e.id] || [], (i) => i.monto) + U.sumar(ms.filter((m) => m.tipo === 'ingreso'), (m) => m.monto) - U.sumar(ms.filter((m) => m.tipo === 'egreso'), (m) => m.monto);
        return { etiqueta: e.nombre, valor: res, extra: U.fecha(e.fecha) };
      });

      // Mensual
      const ventasMes = meses.map((m) => ({ etiqueta: U.nombreMes(m, true), valor: U.sumar(pedidos.filter((p) => U.mes(p.fecha) === m), (p) => p.total) }));

      // Clientas
      const clientas = Object.entries(U.agrupar(pedidos.filter((p) => p.cliente_id), (p) => p.cliente_id))
        .map(([id, ps]) => ({ etiqueta: v.clientesId[id]?.nombre || '—', valor: U.sumar(ps, (p) => p.total), extra: `${ps.length} compras` }))
        .sort((a, b) => b.valor - a.valor).slice(0, 6);

      // Anillos: qué parte de lo vendido es ganancia, cuántas vuelven a comprar y el canal que más vende
      const pctGan = total ? gan / total * 100 : 0;
      const compraron = Object.values(U.agrupar(pedidos.filter((p) => p.cliente_id), (p) => p.cliente_id));
      const vuelven = compraron.filter((ps) => ps.length >= 2).length;
      const pctCanal = total && canales[0] ? canales[0].valor / total * 100 : 0;
      // Dona: los 5 primeros y el resto junto en "Otros"
      const coloresDona = (lista) => {
        const l = lista.length > 6 ? [...lista.slice(0, 5), { etiqueta: 'Otros', valor: U.sumar(lista.slice(5), (c) => c.valor) }] : lista;
        return l.map((c, n) => ({ ...c, color: UI.grafico.COLORES[n] }));
      };

      const caja = cont.querySelector('[data-reportes]');
      caja.innerHTML = `
        <div class="grilla grilla-3">
          ${UI.numeroDestacado('Vendiste', U.pesos(total), `${pedidos.length} ${pedidos.length === 1 ? 'venta' : 'ventas'}`)}
          ${UI.numeroDestacado('Te quedó de ganancia', U.pesos(gan), 'después de pagar los productos', 'ok')}
          ${UI.numeroDestacado('Lo que más vendiste', top ? U.esc(top.nombre) : '—', top ? `${top.unidades} unidades` : '')}
        </div>
        <div class="anillos separado">
          <div class="tarjeta">${UI.grafico.anillo(pctGan, { titulo: 'De cada $ 100 que vendiste', detalle: `te quedaron $ ${Math.round(pctGan)} de ganancia` })}</div>
          <div class="tarjeta">${UI.grafico.anillo(compraron.length ? vuelven / compraron.length * 100 : 0, { titulo: 'Volvieron a comprar', detalle: `${vuelven} de ${compraron.length} clientas compraron 2 veces o más`, color: '#2dd4bf' })}</div>
          <div class="tarjeta">${UI.grafico.anillo(pctCanal, { titulo: canales[0] ? 'Vendiste por ' + canales[0].etiqueta : 'Canal principal', detalle: canales[0] ? 'es el canal que más vende' : 'sin ventas', color: '#3b6ff0' })}</div>
        </div>
        <div class="grilla grilla-2 separado">
          <section class="tarjeta"><h2>Cuánto vendiste cada mes</h2>${UI.grafico.area(ventasMes)}</section>
          <section class="tarjeta"><h2>Cuánto te quedó cada mes</h2><div data-resultado><div class="cargando-bloque">Cargando…</div></div>
            <p class="muted chico" style="margin-bottom:0">Todo lo que entró (ventas, entradas de eventos…) menos todo lo que gastaste. Si la columna queda para abajo, en rojo, ese mes gastaste más de lo que entró.</p></section>
          <section class="tarjeta"><h2>Productos más vendidos <small class="muted chico">(por unidad)</small></h2>
            ${UI.grafico.barras(porUnidades.slice(0, 8).map((p) => ({ etiqueta: p.nombre, valor: p.unidades, extra: U.pesos(p.ingresos) })), { formato: (n) => n + ' u.' })}</section>
          <section class="tarjeta"><h2>Por dónde te compran</h2>${UI.grafico.dona(coloresDona(canales), { centro: U.pesos(total), sub: 'vendido' })}</section>
          <section class="tarjeta"><h2>Cómo te pagan</h2>${UI.grafico.dona(coloresDona(medios), { centro: U.pesos(total), sub: 'vendido' })}</section>
          <section class="tarjeta"><h2>Cuánto ganaste con cada producto</h2>
            ${UI.grafico.barras(prods.slice(0, 8).map((p) => ({ etiqueta: p.nombre, valor: p.ganancia, extra: `vendiste ${U.pesos(p.ingresos)}` })))}</section>
          <section class="tarjeta"><h2>Cuánto dejó cada evento</h2>${UI.grafico.barras(evs, { vacio: 'No hubo eventos en este período.' })}
            <p class="muted chico" style="margin-bottom:0">Lo que entró en el evento (ventas y entradas) menos sus gastos.</p></section>
          <section class="tarjeta"><h2>Clientas que más compraron</h2>${UI.grafico.barras(clientas)}</section>
        </div>`;
      App.finanzasMensuales(meses).then((r) => {
        const el = caja.querySelector('[data-resultado]');
        if (el) el.innerHTML = UI.grafico.columnas(r.map((x) => ({ etiqueta: U.nombreMes(x.mes, true), valor: x.resultado })));
      }).catch(UI.error);
    }
    sel.onchange = dibujar;
    dibujar();
  }
});
