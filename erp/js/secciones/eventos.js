/* =====================================================================
   SECCIÓN · EVENTOS
   Fecha, lugar, entradas, cupos, checklist, colaboradores y la plata:
   presupuesto vs. gasto real (gastos de Finanzas asociados al evento)
   e ingresos (entradas + ventas hechas en el evento).
   ===================================================================== */
(function () {
  async function cargar() {
    const [eventos, tareas, colabs, fin, pedidos, inscriptos] = await Promise.all([
      DB.listar('eventos', { orden: 'fecha', asc: false }), DB.listar('evento_tareas'), DB.listar('evento_colaboradores'),
      DB.listar('movimientos_financieros'), DB.listar('pedidos'), DB.listar('evento_inscriptos').catch(() => [])
    ]);
    const ins = U.agrupar(inscriptos, (x) => x.evento_id);
    // Cada inscripta es también clienta: se cuenta cuántas veces compró
    const compras = U.agrupar(pedidos.filter((p) => p.cliente_id && N.pedidoValido(p)), (p) => p.cliente_id);
    inscriptos.forEach((i) => { i._compras = i.cliente_id ? (compras[i.cliente_id] || []).length : 0; });
    const t = U.agrupar(tareas, (x) => x.evento_id);
    const c = U.agrupar(colabs, (x) => x.evento_id);
    const f = U.agrupar(fin.filter((x) => x.evento_id), (x) => x.evento_id);
    const v = U.agrupar(pedidos.filter((x) => x.evento_id && N.pedidoValido(x)), (x) => x.evento_id);
    eventos.forEach((e) => {
      e._tareas = t[e.id] || [];
      e._colabs = c[e.id] || [];
      e._movs = f[e.id] || [];
      e._gasto = U.sumar(e._movs.filter((m) => m.tipo === 'egreso'), (m) => m.monto);
      e._otrosIngresos = U.sumar(e._movs.filter((m) => m.tipo === 'ingreso'), (m) => m.monto);
      e._ventas = U.sumar(v[e.id] || [], (p) => p.total);
      e._pedidos = (v[e.id] || []).length;
      // Inscriptos (ordenados por fecha de inscripción) y lo recaudado por entradas
      e._insc = (ins[e.id] || []).sort((a, b) => a.fecha_inscripcion.localeCompare(b.fecha_inscripcion) || a.id - b.id);
      e._recaudado = U.sumar(e._insc.filter((i) => i.estado_pago === 'Confirmado'), (i) => i.monto);
      e._pendiente = U.sumar(e._insc.filter((i) => i.estado_pago !== 'Confirmado'), (i) => i.monto);
      if (e._insc.length) e.inscriptos = e._insc.length;
      e._ingresos = e._otrosIngresos + e._ventas + e._recaudado;
      e._resultado = e._ingresos - e._gasto;
    });
    return { filas: eventos, extra: { todos: eventos } };
  }

  // Lo destacado arriba: el próximo evento o feria (o el último, si no hay ninguno por venir)
  function destacado(todos) {
    const vivos = todos.filter((e) => e.estado !== 'Cancelado');
    const proximos = vivos.filter((e) => U.diasHasta(e.fecha) >= 0).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const e = proximos[0] || vivos.filter((x) => U.diasHasta(x.fecha) < 0).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    if (!e) return '';
    const dias = U.diasHasta(e.fecha);
    const cuando = dias === 0 ? 'es hoy' : dias === 1 ? 'es mañana' : dias > 1 ? `faltan ${dias} días` : 'ya pasó';
    const feria = e.tipo === 'Feria';
    const gasto = UI.numeroDestacado('Gastos del evento', U.pesos(e._gasto),
      e.presupuesto ? `presupuesto ${U.pesos(e.presupuesto)}${e._gasto > e.presupuesto ? ' · pasado' : ''}` : 'cargados en Finanzas',
      e.presupuesto && e._gasto > e.presupuesto ? 'alerta' : '');
    const resultado = UI.numeroDestacado(dias >= 0 ? 'Resultado hasta ahora' : 'Resultado', U.pesos(e._resultado), 'lo que entró − lo que salió', e._resultado >= 0 ? 'ok' : 'alerta');
    const tarjetas = feria
      ? UI.numeroDestacado('Vendido en la feria', U.pesos(e._ventas), `${e._pedidos} ${e._pedidos === 1 ? 'venta' : 'ventas'}`) + gasto + resultado
      : UI.numeroDestacado('Inscriptos', e.cupos ? `${e.inscriptos} / ${e.cupos}` : e.inscriptos,
          e.cupos ? (e.cupos - e.inscriptos > 0 ? `quedan ${e.cupos - e.inscriptos} lugares` : 'cupo completo') : '&nbsp;')
        + UI.numeroDestacado('Ingresó por entradas', U.pesos(e._recaudado),
          [e._pendiente ? `+ ${U.pesos(e._pendiente)} pendiente de pago` : null, e._ventas ? `ventas ${U.pesos(e._ventas)}` : null].filter(Boolean).join(' · ') || (e.precio_entrada ? `entrada ${U.pesos(e.precio_entrada)}` : 'entrada libre'), 'ok')
        + gasto + resultado;
    return `<div class="destacado-evento">
        <div class="destacado-cab">
          <div><span class="muted chico">${dias >= 0 ? (feria ? 'Próxima feria' : 'Próximo evento') : (feria ? 'Última feria' : 'Último evento')}</span>
            <h2>${U.esc(e.nombre)}</h2>
            <span class="muted chico">${U.fecha(e.fecha)}${e.hora ? ' · ' + U.esc(e.hora) + ' h' : ''} · ${cuando}</span></div>
          <button type="button" class="boton boton-secundario boton-chico" data-ver-destacado="${e.id}">Ver detalle</button>
        </div>
        <div class="grilla grilla-4">${tarjetas}</div>
      </div>`;
  }

  function barraPresupuesto(e) {
    if (!e.presupuesto) return U.pesos(e._gasto);
    const pct = (e._gasto / e.presupuesto) * 100;
    return `<div style="min-width:150px">${U.pesos(e._gasto)} <small class="muted">de ${U.pesos(e.presupuesto)}</small>
      <div class="barra-progreso ${pct > 100 ? 'pasado' : ''}"><span style="width:${Math.min(100, pct)}%"></span></div></div>`;
  }

  // Ventana de detalle: checklist, colaboradores y balance
  function verDetalle(id, recargarLista) {
    let m = null;
    async function dibujar() {
      const [{ filas }, clientes] = await Promise.all([cargar(), DB.listar('clientes', { orden: 'nombre' })]);
      const e = filas.find((x) => x.id === id);
      if (!e) return;
      const opcionesClienta = (actual) => '<option value="">No, es nueva</option>' + clientes.map((c) =>
        `<option value="${c.id}" ${c.id === actual ? 'selected' : ''}>${U.esc(c.nombre)}</option>`).join('');
      const hechas = e._tareas.filter((t) => t.hecha).length;
      const dias = U.diasHasta(e.fecha);
      const html = `
        <p class="muted" style="margin-top:0">${U.fecha(e.fecha)}${e.hora ? ' · ' + U.esc(e.hora) + ' h' : ''}${e.lugar ? ' · ' + U.esc(e.lugar) : ''}
          · ${UI.etiqueta(e.estado, N.tonoEvento(e.estado))} ${dias >= 0 && e.estado !== 'Realizado' ? `<b>${dias === 0 ? 'Es hoy' : 'Faltan ' + dias + ' días'}</b>` : ''}</p>
        ${e.descripcion ? `<p>${U.esc(e.descripcion)}</p>` : ''}
        <div class="grilla ${e.tipo === 'Feria' ? 'grilla-3' : 'grilla-4'}">
          ${e.tipo === 'Feria'
            ? UI.numeroDestacado('Vendido en la feria', U.pesos(e._ventas), `${e._pedidos} ventas · puesto ${U.pesos(e.costo_puesto)}`)
            : UI.numeroDestacado('Inscriptos', e.cupos ? `${e.inscriptos} / ${e.cupos}` : e.inscriptos,
                e.cupos ? (e.cupos - e.inscriptos > 0 ? `quedan ${e.cupos - e.inscriptos} lugares` : 'cupo completo') : 'sin límite de cupos', e.cupos && e.inscriptos >= e.cupos ? 'alerta' : '')
              + UI.numeroDestacado('Recaudado por entradas', U.pesos(e._recaudado), e._pendiente ? `+ ${U.pesos(e._pendiente)} pendiente de pago` : (e.precio_entrada ? `entrada ${U.pesos(e.precio_entrada)}` : 'entrada libre'), 'ok')}
          ${UI.numeroDestacado('Gasto real', U.pesos(e._gasto), e.presupuesto ? `Presupuesto ${U.pesos(e.presupuesto)}${e._gasto > e.presupuesto ? ' · pasado' : ''}` : 'Sin presupuesto', e.presupuesto && e._gasto > e.presupuesto ? 'alerta' : '')}
          ${UI.numeroDestacado('Resultado', U.pesos(e._resultado), 'ingresos − gastos', e._resultado >= 0 ? 'ok' : 'alerta')}
        </div>
        ${e.tipo === 'Feria' ? '' : `<section class="tarjeta separado">
          <div class="tarjeta-cabecera"><h3 style="margin:0">Inscriptos</h3><span class="muted chico">${e._insc.length} ${e._insc.length === 1 ? 'persona' : 'personas'} · ordenados por fecha de inscripción${e._insc.length ? ` · <a href="#/clientes" data-ver-mails="${e.id}">Ver y copiar sus mails</a>` : ''}</span></div>
          <form class="form-inscripto" data-nuevo-inscripto>
            <input name="nombre" placeholder="Nombre y apellido" required aria-label="Nombre y apellido">
            <label>¿Ya es clienta?<select name="cliente_id" aria-label="¿Ya es clienta?">${opcionesClienta(null)}</select></label>
            <label>Mail<input name="email" type="email" placeholder="ejemplo@gmail.com" aria-label="Mail"></label>
            <label>Nacimiento<input name="fecha_nacimiento" type="date" aria-label="Fecha de nacimiento"></label>
            <label>Abonó<span class="con-prefijo"><span>$</span><input name="monto" type="number" min="0" step="1" value="${e.precio_entrada || 0}" aria-label="Monto abonado"></span></label>
            <label>Inscripción<input name="fecha_inscripcion" type="date" value="${U.hoy()}" required aria-label="Fecha de inscripción"></label>
            <label>Pago<select name="estado_pago" aria-label="Estado de pago"><option>Pendiente</option><option>Confirmado</option></select></label>
            <button class="boton boton-chico">Agregar</button>
          </form>
          ${UI.tabla({
            filas: e._insc, vacio: 'Todavía no hay inscriptos. Cargalos arriba.',
            columnas: [
              { titulo: 'Nombre y apellido', valor: (i) => `<b style="font-weight:500">${U.esc(i.nombre)}</b><br><small class="muted">${i._compras ? `Compró ${i._compras} ${i._compras === 1 ? 'vez' : 'veces'}` : 'Todavía no compró'}</small>` },
              { titulo: 'Mail', valor: (i) => { const c = clientes.find((x) => x.id === i.cliente_id); return c && c.email ? U.esc(c.email) : '<span class="muted">—</span>'; } },
              { titulo: 'Nacimiento', valor: (i) => i.fecha_nacimiento ? `${U.fecha(i.fecha_nacimiento)} <small class="muted">(${Math.floor(-U.diasHasta(i.fecha_nacimiento) / 365.25)} años)</small>` : '—' },
              { titulo: 'Abonó', clase: 'num', valor: (i) => U.pesos(i.monto) },
              { titulo: 'Inscripción', valor: (i) => U.fecha(i.fecha_inscripcion) },
              { titulo: 'Pago', valor: (i) => UI.etiqueta(i.estado_pago, i.estado_pago === 'Confirmado' ? 'ok' : 'atencion') }
            ],
            acciones: (i) => `<div class="botones-fila">
              ${i.estado_pago === 'Confirmado' ? '' : `<button type="button" class="boton-texto" data-confirmar-pago="${i.id}">Confirmar pago</button>`}
              <button type="button" class="boton-icono" data-editar-inscripto="${i.id}" aria-label="Editar">✎</button>
              <button type="button" class="boton-icono boton-icono-peligro" data-borrar-inscripto="${i.id}" aria-label="Borrar">✕</button></div>`
          })}
        </section>`}
        <div class="grilla grilla-2 separado">
          <section class="tarjeta">
            <div class="tarjeta-cabecera"><h3 style="margin:0">Checklist</h3><span class="muted chico">${hechas} de ${e._tareas.length}</span></div>
            <ul class="lista-simple">${e._tareas.map((t) => `<li>
              <input type="checkbox" data-tarea="${t.id}" ${t.hecha ? 'checked' : ''} aria-label="Hecha">
              <button type="button" class="crece tarea-abrir ${t.hecha ? 'hecha' : ''}" data-abrir-tarea="${t.id}" title="Ver o escribir la descripción">
                <span class="tarea-nombre">${U.esc(t.tarea)}</span>${t.responsable ? `<small>${U.esc(t.responsable)}</small>` : ''}
                ${t.descripcion ? `<span class="tarea-desc">${U.esc(t.descripcion)}</span>` : '<span class="tarea-desc tarea-desc-vacia">+ Agregar descripción</span>'}
              </button>
              <button type="button" class="boton-icono boton-icono-peligro" data-borrar-tarea="${t.id}" aria-label="Borrar tarea">✕</button></li>`).join('') || '<li class="muted">Sin tareas todavía.</li>'}</ul>
            <form class="form-linea" data-nueva-tarea>
              <input name="tarea" placeholder="Nueva tarea" required aria-label="Nueva tarea">
              <input name="responsable" placeholder="Responsable" style="flex-basis:100px" aria-label="Responsable">
              <button class="boton boton-chico">Agregar</button>
            </form>
          </section>
          <section class="tarjeta">
            <h3>Colaboradores</h3>
            <ul class="lista-simple">${e._colabs.map((c) => `<li>
              <div class="crece"><b style="font-weight:500">${U.esc(c.nombre)}</b>${c.rol ? ' · ' + U.esc(c.rol) : ''}
                <small>${[c.aporte, c.contacto].filter(Boolean).map(U.esc).join(' · ')}</small></div>
              <button type="button" class="boton-icono boton-icono-peligro" data-borrar-colab="${c.id}" aria-label="Borrar colaborador">✕</button></li>`).join('') || '<li class="muted">Sin colaboradores todavía.</li>'}</ul>
            <form class="form-linea" data-nuevo-colab>
              <input name="nombre" placeholder="Nombre" required aria-label="Nombre">
              <input name="rol" placeholder="Rol" aria-label="Rol">
              <input name="aporte" placeholder="Qué aporta" aria-label="Qué aporta">
              <input name="contacto" placeholder="Contacto" aria-label="Contacto">
              <button class="boton boton-chico">Agregar</button>
            </form>
          </section>
        </div>
        <section class="tarjeta separado">
          <h3>Balance</h3>
          <div class="balance">
            <div><span>Ventas en el evento (${e._pedidos} pedidos)</span><span>${U.pesos(e._ventas)}</span></div>
            ${e._insc.length ? `<div><span>Entradas cobradas (inscriptos con pago confirmado)</span><span>${U.pesos(e._recaudado)}</span></div>` : ''}
            <div><span>Entradas y otros ingresos (cargados en Finanzas)</span><span>${U.pesos(e._otrosIngresos)}</span></div>
            <div><span>Gastos (cargados en Finanzas)</span><span>−${U.pesos(e._gasto)}</span></div>
            <div class="total"><span>Resultado</span><span>${U.pesos(e._resultado)}</span></div>
          </div>
          ${e._movs.length ? `<details class="ver-tabla"><summary>Ver detalle de gastos e ingresos</summary>
            <table class="tabla tabla-mini"><tbody>${e._movs.map((x) => `<tr><td>${U.fecha(x.fecha)}</td><td>${U.esc(x.descripcion || x.categoria)}</td><td class="num">${x.tipo === 'egreso' ? '−' : ''}${U.pesos(x.monto)}</td></tr>`).join('')}</tbody></table></details>` : ''}
          <p class="nota separado">Para sumar un gasto o un ingreso de este evento, cargalo en <a href="#/finanzas">Finanzas</a> y elegí el evento.</p>
          ${e.resultado ? `<h3 class="separado">Cómo salió</h3><p>${U.esc(e.resultado)}</p>` : ''}
        </section>`;
      if (!m) {
        m = UI.modal({ titulo: e.nombre, contenido: html, ancho: 'grande', alCerrar: recargarLista });
        activar(m.cuerpo);
      } else m.cuerpo.innerHTML = html;
    }

    // El número de inscriptos del evento se actualiza solo con la lista
    async function contarInscriptos() {
      const n = (await DB.listar('evento_inscriptos')).filter((i) => i.evento_id === id).length;
      await DB.actualizar('eventos', id, { inscriptos: n });
    }
    async function editarInscripto(insId) {
      const [i, clientes] = await Promise.all([DB.obtener('evento_inscriptos', insId), DB.listar('clientes', { orden: 'nombre' })]);
      const clienta = clientes.find((c) => c.id === i.cliente_id);
      UI.formularioModal({
        titulo: 'Editar inscripto', valores: { ...i, _email: clienta?.email || '' },
        campos: [
          { campo: 'nombre', etiqueta: 'Nombre y apellido', requerido: true, ancho: 'completo' },
          { campo: 'cliente_id', etiqueta: 'Es la clienta', tipo: 'select', numerico: true, vacio: 'Sin vincular', ancho: 'completo',
            opciones: clientes.map((c) => ({ valor: c.id, texto: c.nombre })), ayuda: 'Si ya te compró antes, elegí su ficha.' },
          { campo: '_email', etiqueta: 'Mail', tipo: 'email', ancho: 'completo', ayuda: 'Se guarda en su ficha de clienta.' },
          { campo: 'fecha_nacimiento', etiqueta: 'Fecha de nacimiento', tipo: 'fecha' },
          { campo: 'monto', etiqueta: 'Monto abonado', tipo: 'pesos', min: 0, requerido: true },
          { campo: 'fecha_inscripcion', etiqueta: 'Fecha de inscripción', tipo: 'fecha', requerido: true },
          { campo: 'estado_pago', etiqueta: 'Estado de pago', tipo: 'select', opciones: ['Pendiente', 'Confirmado'], vacio: false },
          { campo: 'notas', etiqueta: 'Notas', tipo: 'area', filas: 2 }
        ],
        alGuardar: async (d) => {
          const email = (d._email || '').trim().toLowerCase() || null;
          delete d._email;
          await DB.actualizar('evento_inscriptos', insId, d);
          if (d.cliente_id) await DB.actualizar('clientes', d.cliente_id, { email });
          UI.aviso('Cambios guardados'); dibujar();
        }
      });
    }

    // Cada tarea del checklist se abre para escribir una descripción (ej: las opciones de mini regalo)
    async function editarTarea(tareaId) {
      const t = await DB.obtener('evento_tareas', tareaId);
      UI.formularioModal({
        titulo: 'Tarea del checklist', valores: t,
        campos: [
          { campo: 'tarea', etiqueta: 'Tarea', requerido: true, ancho: 'completo' },
          { campo: 'responsable', etiqueta: 'Responsable' },
          { campo: 'hecha', etiqueta: 'Estado', tipo: 'si_no', textoSi: 'Ya está hecha' },
          { campo: 'descripcion', etiqueta: 'Descripción', tipo: 'area', filas: 8, placeholder: 'Ej: opciones de mini regalo, precios, dónde comprarlo, ideas…' }
        ],
        alGuardar: async (d) => { await DB.actualizar('evento_tareas', tareaId, d); UI.aviso('Tarea guardada'); dibujar(); }
      });
    }

    function activar(raiz) {
      raiz.addEventListener('click', (ev) => {
        const at = ev.target.closest('[data-abrir-tarea]');
        if (at) editarTarea(Number(at.dataset.abrirTarea));
        // "Ver y copiar sus mails": abre Clientes > Mails mostrando solo las inscriptas de este evento
        const vm = ev.target.closest('[data-ver-mails]');
        if (vm) { try { sessionStorage.setItem('pest-clientes', 'mails'); sessionStorage.setItem('filtro-mails', vm.dataset.verMails); } catch { /* nada */ } }
      });
      raiz.addEventListener('change', async (ev) => {
        const ch = ev.target.closest('[data-tarea]'); if (!ch) return;
        try { await DB.actualizar('evento_tareas', Number(ch.dataset.tarea), { hecha: ch.checked }); dibujar(); } catch (e) { UI.error(e); }
      });
      // Inscriptos: confirmar pago, editar y borrar
      raiz.addEventListener('click', async (ev) => {
        const cp = ev.target.closest('[data-confirmar-pago]');
        const ei = ev.target.closest('[data-editar-inscripto]');
        const bi = ev.target.closest('[data-borrar-inscripto]');
        try {
          if (cp) { await DB.actualizar('evento_inscriptos', Number(cp.dataset.confirmarPago), { estado_pago: 'Confirmado' }); UI.aviso('Pago confirmado'); dibujar(); }
          if (ei) editarInscripto(Number(ei.dataset.editarInscripto));
          if (bi && await UI.confirmar('Vas a borrar a esta persona de los inscriptos.')) {
            await DB.borrar('evento_inscriptos', Number(bi.dataset.borrarInscripto)); await contarInscriptos(); dibujar();
          }
        } catch (e) { UI.error(e); }
      });
      raiz.addEventListener('click', async (ev) => {
        const bt = ev.target.closest('[data-borrar-tarea]');
        const bc = ev.target.closest('[data-borrar-colab]');
        if (ev.target.closest('a')) { m.cerrar(); return; }
        if (!bt && !bc) return;
        if (!(await UI.confirmar(bt ? 'Vas a borrar esta tarea del checklist.' : 'Vas a quitar a este colaborador.'))) return;
        try { await DB.borrar(bt ? 'evento_tareas' : 'evento_colaboradores', Number((bt || bc).dataset[bt ? 'borrarTarea' : 'borrarColab'])); dibujar(); } catch (e) { UI.error(e); }
      });
      raiz.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const f = ev.target;
        try {
          if (f.matches('[data-nuevo-inscripto]')) {
            const nombre = f.nombre.value.trim();
            const nacimiento = f.fecha_nacimiento.value || null;
            // Queda también como clienta (si ya existe con ese nombre, se usa esa ficha)
            // Si eligió una clienta de la lista se usa esa; si no, se busca por nombre o se crea
            const clientes = await DB.listar('clientes');
            let clienta = f.cliente_id.value ? clientes.find((c) => c.id === Number(f.cliente_id.value))
              : clientes.find((c) => U.normalizar(c.nombre).trim() === U.normalizar(nombre));
            const email = f.email.value.trim().toLowerCase() || null;
            if (!clienta) clienta = await DB.crear('clientes', { nombre, fecha_nacimiento: nacimiento, email, canal_origen: 'Evento' });
            else {
              const cambios = {};
              if (nacimiento && !clienta.fecha_nacimiento) cambios.fecha_nacimiento = nacimiento;
              if (email) cambios.email = email;
              if (Object.keys(cambios).length) await DB.actualizar('clientes', clienta.id, cambios);
            }
            await DB.crear('evento_inscriptos', {
              evento_id: id, cliente_id: clienta.id, nombre, fecha_nacimiento: nacimiento,
              monto: Number(f.monto.value) || 0, fecha_inscripcion: f.fecha_inscripcion.value, estado_pago: f.estado_pago.value });
            await contarInscriptos(); UI.aviso('Inscripto agregado (y cargado en Clientes)'); dibujar(); return;
          }
          if (f.matches('[data-nueva-tarea]')) await DB.crear('evento_tareas', { evento_id: id, tarea: f.tarea.value.trim(), responsable: f.responsable.value.trim() || null });
          else await DB.crear('evento_colaboradores', { evento_id: id, nombre: f.nombre.value.trim(), rol: f.rol.value.trim() || null, aporte: f.aporte.value.trim() || null, contacto: f.contacto.value.trim() || null });
          dibujar();
        } catch (e) { UI.error(e); }
      });
    }
    dibujar().catch(UI.error);
  }

  // El costo del puesto de una feria queda como gasto en Finanzas (uno solo por evento)
  const CATEGORIA_PUESTO = 'Puesto de feria';
  async function sincronizarPuesto(ev) {
    const movs = (await DB.listar('movimientos_financieros')).filter((m) => m.evento_id === ev.id && m.categoria === CATEGORIA_PUESTO);
    const monto = ev.tipo === 'Feria' ? Number(ev.costo_puesto) || 0 : 0;
    if (!monto) { for (const m of movs) await DB.borrar('movimientos_financieros', m.id); return; }
    const datos = { fecha: ev.fecha, tipo: 'egreso', categoria: CATEGORIA_PUESTO, descripcion: `Puesto en ${ev.nombre}`, monto, evento_id: ev.id };
    if (movs.length) await DB.actualizar('movimientos_financieros', movs[0].id, datos);
    else await DB.crear('movimientos_financieros', datos);
  }

  App.registrar({
    id: 'eventos', titulo: 'Eventos y ferias', icono: 'eventos', grupo: 'marketing',
    descripcion: 'Encuentros, ferias y talleres: organización, presupuesto y resultado.',
    render(cont, param) {
      let abrir = param;
      const crud = Seccion.crud({
        contenedor: cont, tabla: 'eventos', nombre: 'evento',
        async cargar() {
          const r = await cargar();
          if (abrir) {
            const p = abrir; abrir = null;
            setTimeout(() => { if (p === 'nuevo') crud.nuevo(); else if (p.startsWith('ver-')) verDetalle(Number(p.slice(4)), crud.recargar); });
          }
          return r;
        },
        buscar: (e) => [e.nombre, e.tipo, e.lugar, e.descripcion, e.resultado].join(' '),
        resumen: (filas, x) => destacado(x.todos || filas),
        filtros: [
          { id: 'tipo', etiqueta: 'Tipo', opciones: N.TIPOS_EVENTO, valor: (e) => e.tipo || 'Encuentro' },
          { id: 'estado', etiqueta: 'Estado', opciones: N.ESTADOS_EVENTO, valor: (e) => e.estado },
          { id: 'cuando', etiqueta: 'Cuándo', opciones: [{ valor: 'proximos', texto: 'Próximos' }, { valor: 'pasados', texto: 'Pasados' }], valor: (e) => U.diasHasta(e.fecha) >= 0 ? 'proximos' : 'pasados' }
        ],
        columnas: [
          { titulo: 'Evento', valor: (e) => `<b style="font-weight:500">${U.esc(e.nombre)}</b> ${UI.etiqueta(e.tipo || 'Encuentro', e.tipo === 'Feria' ? 'info' : 'neutro')}<br><small class="muted">${U.esc(e.lugar || '')}</small>` },
          { titulo: 'Fecha', valor: (e) => U.fecha(e.fecha) + (e.hora ? `<br><small class="muted">${U.esc(e.hora)} h</small>` : '') },
          { titulo: 'Entrada / puesto', clase: 'num', valor: (e) => e.tipo === 'Feria'
            ? `${U.pesos(e.costo_puesto)}<br><small class="muted">puesto</small>`
            : (e.cupos ? `${e.inscriptos} / ${e.cupos}<br><small class="muted">${e.precio_entrada ? U.pesos(e.precio_entrada) : 'gratis'}</small>` : (e.precio_entrada ? U.pesos(e.precio_entrada) : '—')) },
          { titulo: 'Ventas', clase: 'num', valor: (e) => e._ventas ? `${U.pesos(e._ventas)}<br><small class="muted">${e._pedidos} ventas</small>` : '—' },
          { titulo: 'Gasto vs. presupuesto', valor: barraPresupuesto },
          { titulo: 'Checklist', valor: (e) => e._tareas.length ? `${e._tareas.filter((t) => t.hecha).length}/${e._tareas.length}` : '—' },
          { titulo: 'Resultado', clase: 'num', valor: (e) => (e._ingresos || e._gasto) ? `<b style="color:${e._resultado >= 0 ? 'var(--ok)' : 'var(--alerta)'}">${U.pesos(e._resultado)}</b>` : '—' },
          { titulo: 'Estado', valor: (e) => UI.etiqueta(e.estado, N.tonoEvento(e.estado)) }
        ],
        campos: [
          { campo: 'nombre', etiqueta: 'Nombre del evento', requerido: true },
          { campo: 'tipo', etiqueta: 'Tipo', tipo: 'select', opciones: N.TIPOS_EVENTO, vacio: false, defecto: 'Encuentro' },
          { campo: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', requerido: true },
          { campo: 'hora', etiqueta: 'Hora', tipo: 'hora' },
          { campo: 'lugar', etiqueta: 'Lugar' },
          { campo: 'estado', etiqueta: 'Estado', tipo: 'select', opciones: N.ESTADOS_EVENTO, vacio: false, defecto: 'Planificando' },
          { campo: 'costo_puesto', etiqueta: 'Valor de la entrada / puesto (lo que pagás vos)', tipo: 'pesos', min: 0, defecto: 0, requerido: true,
            ayuda: 'Se carga solo como gasto en Finanzas.' },
          { campo: 'precio_entrada', etiqueta: 'Precio de la entrada (lo que cobrás)', tipo: 'pesos', min: 0, defecto: 0, requerido: true },
          { campo: 'presupuesto', etiqueta: 'Presupuesto de gastos', tipo: 'pesos', min: 0, defecto: 0, requerido: true },
          { campo: 'cupos', etiqueta: 'Cupos', tipo: 'numero', min: 0, paso: 1, defecto: 0, requerido: true },
          { campo: 'inscriptos', etiqueta: 'Inscriptos', tipo: 'numero', min: 0, paso: 1, defecto: 0, requerido: true, ayuda: 'Si cargás la lista en "Ver", se cuenta solo.' },
          { campo: 'descripcion', etiqueta: 'Descripción', tipo: 'area' },
          { campo: 'resultado', etiqueta: 'Cómo salió (para después del evento)', tipo: 'area', placeholder: 'Qué funcionó, qué cambiarías…' }
        ],
        // En ferias se muestra el costo del puesto; en encuentros/talleres, entrada y cupos
        alArmar(form) {
          const mostrar = () => {
            const feria = form.tipo.value === 'Feria';
            form.querySelector('[data-campo="costo_puesto"]').hidden = !feria;
            ['precio_entrada', 'cupos', 'inscriptos'].forEach((c) => { form.querySelector(`[data-campo="${c}"]`).hidden = feria; });
          };
          form.tipo.addEventListener('change', mostrar); mostrar();
        },
        preparar: (d) => (d.tipo === 'Feria' ? { ...d, precio_entrada: 0, cupos: 0, inscriptos: 0 } : { ...d, costo_puesto: 0 }),
        despues: (ev) => sincronizarPuesto(ev),
        mensajeBorrar: () => 'Se borran también su checklist y colaboradores. Los gastos y ventas quedan pero sin evento.',
        accionesExtra: () => `<button type="button" class="boton-texto" data-accion="ver">Ver</button>`,
        alAccion: { ver: (e, x, recargar) => verDetalle(e.id, recargar) }
      });
      cont.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-ver-destacado]');
        if (b) verDetalle(Number(b.dataset.verDestacado), crud.recargar);
      });
    }
  });
})();
