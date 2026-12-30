/*
 * Tablero de convocatorias de alimentos 2027 (PNCM): pantalla.
 * Recibe los datos de boot.mjs (Firestore) y dibuja las seis pestañas. No conoce Firebase.
 */
(function () {
  'use strict';
  var L = window.Logica, esc = L.esc, num = L.num;
  /** Texto de datos dentro de data-tip: se escapa dos veces porque el tooltip vuelve a interpretar el atributo como HTML. */
  var et = function (s) { return esc(esc(s)); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var S = {
    meta: null, P: new Map(), PR: new Map(), vivo: [], vivoG: [], vivoUT: new Map(), estado: null,
    preciosPedidos: false, preciosListos: false, listo: false,
    f: { ut: '', sect: '', mod: '', est: '', q: '', paso: '', acto: '' },
    vista: 'res', orden: 'ut', diasAg: 14, agAgr: 'ut', abierto: null, abiertoPre: {}, abiertoPrv: {}, qPrv: '', recientes: new Map(), ultimoAviso: '', qPre: '',
    actCerradas: new Set(), actAbiertos: new Set(),
    r31: null, r31Listo: false, f31: {}   // herramienta 2.0.83: reporte semestral de la Ley N° 31071; f31: filtros por encabezado de su tabla
  };
  var H = {};      // acciones que entrega boot.mjs: pedirPrecios(), salir()
  var VISTAS = { res: ['#vRes', 'resumen'], pro: ['#vPro', 'procesos'], cro: ['#vCro', 'cronograma'], pre: ['#vPre', 'resultados'], prv: ['#vPrv', 'proveedores'], r31: ['#vR31', 'reporte-ley-31071'], act: ['#vAct', 'actividad'] };
  var NOMBRE_EST = { curso: 'en curso', alerta: 'con alerta de agricultura familiar', alta: 'con convocatoria pública iniciada sin AF culminada' };

  // ==================================================================== datos que llegan
  function setMeta(m) { S.meta = m; opcionesFiltros(); programar(); }
  function setProceso(id, doc, enVivo) {
    if (doc) S.P.set(id, doc); else S.P.delete(id);
    if (enVivo && S.listo) S.recientes.set(id, Date.now());
    programar();
  }
  function setPrecios(id, doc) { if (doc) S.PR.set(id, doc); else S.PR.delete(id); programar(); }
  function preciosListos() { S.preciosListos = true; programar(); }
  /** nuevo: true cuando el aviso llega en vivo (no en la carga inicial ni al reconectar). */
  function setVivo(lista, nuevo) { S.vivoG = lista || []; unirVivo(nuevo); }
  /**
   * Herramienta 2.0.72: últimos registros de cada UT/OCT (documentos conv2027/datos/vivo/{UT}); cambios: [[código, lista o null]…].
   * La pestaña Actividad y el aviso usan la unión de estas listas y la general (últimos de todas las UT/OCT), sin repetir registros.
   */
  function setVivoUT(cambios, nuevo) {
    (cambios || []).forEach(function (c) { if (c[1]) S.vivoUT.set(c[0], c[1]); else S.vivoUT.delete(c[0]); });
    unirVivo(nuevo);
  }
  function unirVivo(nuevo) {
    var vistos = new Set(), lista = [];
    [S.vivoG].concat(Array.from(S.vivoUT.values())).forEach(function (l) {
      (l || []).forEach(function (v) {
        if (!v || !v.t) return;
        var k = [v.id, v.t, v.a, v.u].join('|');
        if (!vistos.has(k)) { vistos.add(k); lista.push(v); }
      });
    });
    S.vivo = lista.sort(function (a, b) { return a.t < b.t ? 1 : a.t > b.t ? -1 : 0; });
    var u = S.vivo[0];
    if (u && nuevo && S.listo && u.t > S.ultimoAviso) aviso('<b>' + esc(u.ut) + ' · ' + esc(u.z) + '</b>: ' + esc(u.a) + (u.u ? ' <span class="muted">(' + esc(u.u) + ')</span>' : ''));
    if (u && u.t > S.ultimoAviso) S.ultimoAviso = u.t;
    pintarVivo(); if (S.vista === 'act') programar();
  }
  function setEstado(e) { S.estado = e; if (S.vista === 'act') programar(); }
  function setR31(d) { S.r31 = d; S.r31Listo = true; if (S.vista === 'r31') programar(); }
  function listo() { S.listo = true; $('#cargando').hidden = true; programar(); }
  function conexion(txt, nivel) { var e = $('#vivo'); if (!e) return; e.className = 'vivo ' + (nivel || ''); e.innerHTML = '<span class="pv"></span><span>' + txt + '</span>'; }

  // ==================================================================== procesos con datos derivados
  function sectoristaDe(ut) { var u = S.meta && S.meta.uts.find(function (x) { return x.c === ut; }); return u ? u.s : ''; }
  function utNombre(ut) { var u = S.meta && S.meta.uts.find(function (x) { return x.c === ut; }); return u ? u.n : ut; }
  function todos() {
    var hoy = L.hoyLima(), arr = Array.from(S.P.values()).map(function (p) {
      return Object.assign({}, p, { e: L.estadoHoy(p, hoy), acto: L.actoHoy(p, hoy), sect: sectoristaDe(p.ut) });
    });
    var al = L.alertasAF(arr, hoy), nivel = {};
    al.forEach(function (a) { nivel[a.id] = a.nivel; });
    arr.forEach(function (p) { p.alerta = nivel[p.id] || ''; });
    arr.alertas = al;
    return arr;
  }
  /** Acto del cronograma de hoy de un proceso en curso, como en el gráfico del resumen (null si ya tiene resultado o está cancelado). */
  var ACTO_TXT = { _antes: 'Entre actos o por iniciar', _fin: 'Cronograma concluido', _sin: 'Sin cronograma registrado' };
  function actoClave(p) {
    if (L.FINALES.test(p.e)) return null;
    var a = p.acto || {};
    if (a.tipo === 'curso') return a.i === 0 && p.mod === 'AF' ? 'Invitación directa' : a.nombre;
    return a.tipo === 'sin' ? '_sin' : a.tipo === 'fin' ? '_fin' : '_antes';
  }
  function actoTxt(k) { return ACTO_TXT[k] || k; }
  /** sinPaso: sin los filtros que se eligen en los gráficos del resumen (paso del registro y acto de hoy). */
  function filtrar(arr, sinEstado, sinPaso) {
    var f = S.f, q = L.norm(f.q);
    return arr.filter(function (p) {
      if (f.ut && p.ut !== f.ut) return false;
      if (f.sect && p.sect !== f.sect) return false;
      if (f.mod && !(f.mod === 'CP' ? p.mod !== 'AF' : p.mod === f.mod)) return false;
      if (q && L.norm([p.utn, p.zona, p.conv, p.prov, p.dist, p.esp, p.id].join(' ')).indexOf(q) < 0) return false;
      if (!sinEstado && f.est) {
        if (f.est === 'curso' ? !L.enCurso(p.e) : f.est === 'alerta' ? !p.alerta : f.est === 'alta' ? p.alerta !== 'alta' : p.e !== f.est) return false;
      }
      if (!sinPaso && f.paso && (p.paso !== f.paso || L.FINALES.test(p.e))) return false;
      if (!sinPaso && f.acto && actoClave(p) !== f.acto) return false;
      return true;
    });
  }
  function ordenar(arr) {
    var o = S.orden;
    return arr.slice().sort(function (a, b) {
      if (o === 'act') return a.act < b.act ? 1 : a.act > b.act ? -1 : 0;
      if (o === 'ini') return (a.ini || '9999') < (b.ini || '9999') ? -1 : (a.ini || '9999') > (b.ini || '9999') ? 1 : 0;
      if (o === 'avance') return b.pasosOk - a.pasosOk || String(a.utn).localeCompare(String(b.utn), 'es');
      return String(a.utn).localeCompare(String(b.utn), 'es') || (a.mod === 'AF' ? 0 : 1) - (b.mod === 'AF' ? 0 : 1) ||
        String(a.conv).localeCompare(String(b.conv)) || String(a.zona).localeCompare(String(b.zona), 'es', { numeric: true });
    });
  }

  // ==================================================================== piezas comunes
  function chipMod(m) { return '<span class="chip ' + (m === 'AF' ? 'af' : 'cp') + '" title="' + esc(L.MODALIDAD[m] || m) + '"><i></i>' + esc(L.MOD_CORTA[m] || m) + '</span>'; }
  var ICO_EST = { 'Adjudicado': '✓', 'Desierto': '○', 'Cancelado': '×', 'Convocado': '●', 'En evaluación': '●', 'En elaboración': '○' };
  function badgeEst(e) { return '<span class="est e-' + L.norm(e).replace(/[^a-z]/g, '') + '"><span aria-hidden="true">' + (ICO_EST[e] || '') + '</span>' + esc(e) + '</span>'; }
  function barraAvance(n) { return '<span class="av" role="img" aria-label="' + n + ' de 12 pasos completos"><span style="width:' + Math.round(100 * n / 12) + '%"></span></span>'; }
  function kpi(valor, texto, attrs, extra) {
    if (attrs === 'data-noop') return '<div class="kpi fijo"><b>' + valor + '</b><span>' + texto + '</span></div>';
    return '<button class="kpi' + (extra || '') + '" ' + (attrs || '') + '><b>' + valor + '</b><span>' + texto + '</span></button>';
  }
  function vacio(txt) { return '<div class="vacio">' + txt + '</div>'; }
  function resultadoTxt(p, sinCodigo) {
    var r = p.resPaq || {}, k = Object.keys(r);
    if (!k.length) return '<span class="muted">-</span>';
    return k.map(function (c) { return '<span class="rp r-' + L.norm(r[c]).replace(/[^a-z]/g, '') + '">' + (sinCodigo ? '' : esc(c) + ': ') + esc(r[c]) + '</span>'; }).join(' ');
  }
  /** Proveedores adjudicados en un paquete: en AF, los que tienen alimentos con precio adjudicado (se adjudica por alimento); en CP, el que suscribe el acta. */
  function ganadores(p, k) {
    if (p.mod === 'AF') {
      var pr = S.PR.get(p.id), c = {};
      (pr ? pr.f : []).forEach(function (f) { if (f[0] === k) c[f[7]] = (c[f[7]] || 0) + 1; });
      return Object.keys(c).sort().map(function (n) { return { nom: n, k: c[n] }; });
    }
    return (p.res || []).filter(function (r) { return r.p === k && r.s; }).map(function (r) { return { nom: r.nom, pf: r.pf }; });
  }
  /** Regularización de un proceso realizado manualmente (herramienta 2.0.55; se publica desde la 2.0.59). */
  function tagReg(p) { return p.reg ? ' <span class="tag reg" title="Regularización de un proceso realizado manualmente">Regularización</span>' : ''; }
  function tituloProc(p) { return esc(p.zona || '(sin zona)') + ' <span class="muted">· ' + esc(String(p.conv || '').toLowerCase()) + '</span>'; }
  function filtroActivoTxt() {
    var f = S.f, t = [];
    if (f.ut) t.push(utNombre(f.ut)); else if (f.sect) t.push('UT/OCT de ' + f.sect);
    if (f.mod) t.push(f.mod === 'CP' ? 'convocatorias públicas' : (L.MODALIDAD[f.mod] || f.mod).toLowerCase());
    if (f.est) t.push(NOMBRE_EST[f.est] || f.est.toLowerCase());
    if (f.paso) t.push('paso ' + L.PASO_CORTO[f.paso]);
    if (f.acto) t.push('acto de hoy: ' + actoTxt(f.acto).toLowerCase());
    if (f.q) t.push('búsqueda “' + f.q + '”');
    return t.length ? t.join(' · ') : 'todas las UT/OCT';
  }

  // ==================================================================== RESUMEN
  /** v2.0.99: CG de los procesos (sin repetir) y cuántos tienen adjudicados paquetes de no perecibles y de perecibles.
   *  Un CG tiene un tipo adjudicado si algún proceso suyo tiene adjudicado un paquete de ese tipo (en la modalidad excepcional, el paquete único cuenta para los dos). */
  // v2.1.0: cada paquete (NP, P1, P2...) cuenta por separado: el CG es completo si tiene NP y P y todos sus paquetes adjudicados;
  // si solo algunos están adjudicados (p. ej., P1 adjudicado y P2 desierto), es parcial. Un paquete adjudicado en otra convocatoria cuenta.
  function coberturaCG(ps) {
    var cg = {}, sinDato = 0;
    ps.forEach(function (p) {
      if (!p.cgs || !p.cgs.length) { if (p.ncg) sinDato++; return; }
      var paqs = Object.keys(p.resPaq || {});
      p.cgs.forEach(function (c) {
        var o = cg[p.ut + '|' + c] = cg[p.ut + '|' + c] || {};
        paqs.forEach(function (k) {
          var cod = String(k).toUpperCase(), q = o[cod] = o[cod] || { t: tipoPaq(p.mod, k), adj: false };
          if (p.resPaq[k] === 'adjudicado') q.adj = true;
        });
      });
    });
    var n = 0, ambos = 0, parcial = 0;
    Object.keys(cg).forEach(function (k) {
      n++;
      var q = cg[k], cods = Object.keys(q), hayNP = false, hayP = false, alguno = false, todos = cods.length > 0;
      cods.forEach(function (c) { var x = q[c]; if (x.t !== 'p') hayNP = true; if (x.t !== 'np') hayP = true; if (x.adj) alguno = true; else todos = false; });
      if (hayNP && hayP && todos) ambos++; else if (alguno) parcial++;
    });
    return { n: n, ambos: ambos, parcial: parcial, sinDato: sinDato };
  }
  function vistaResumen(arr) {
    var base = filtrar(arr, true, true), sel = filtrar(arr);
    var cuenta = function (fn) { return base.filter(fn).length; };
    var nAlta = cuenta(function (p) { return p.alerta === 'alta'; }), nAl = cuenta(function (p) { return !!p.alerta; });
    var f = S.f, act = function (e) { return f.est === e ? ' activo' : ''; };
    var h = '<div class="kpis">' +
      kpi(num(base.length), 'procesos registrados', 'data-est=""', f.est ? '' : ' activo') +
      kpi(num(cuenta(function (p) { return L.enCurso(p.e); })), 'en curso', 'data-est="curso"', act('curso')) +
      kpi(num(cuenta(function (p) { return p.e === 'Convocado'; })), 'convocados hoy', 'data-est="Convocado"', act('Convocado')) +
      kpi(num(cuenta(function (p) { return p.e === 'Adjudicado'; })), 'adjudicados', 'data-est="Adjudicado"', act('Adjudicado')) +
      kpi(num(cuenta(function (p) { return p.e === 'Desierto'; })), 'desiertos', 'data-est="Desierto"', act('Desierto')) +
      kpi(num(nAl), 'con alerta de agricultura familiar' + (nAlta ? ' <em class="crit">(' + nAlta + ' iniciada' + (nAlta > 1 ? 's' : '') + ')</em>' : ''), 'data-est="alerta"', act('alerta')) +
      '</div>' +
      (function () {   // v2.0.99: cobertura de los CG con proveedores adjudicados
        var c = coberturaCG(base), pc = function (x) { return c.n ? L.pct(x, c.n) : '-'; }, de = function (x) { return '<br><span class="muted">' + num(x) + ' de ' + num(c.n) + ' CG de los procesos registrados</span>'; };
        return '<div class="kpis kpis-cg">' + kpi(pc(c.ambos), 'de CG con proveedores adjudicados (perecibles y no perecibles)' + de(c.ambos), 'data-noop') +
          kpi(pc(c.parcial), 'de CG con adjudicación parcial (perecibles o no perecibles)' + de(c.parcial), 'data-noop') + '</div>';
      })();
    // cobertura de los procesos filtrados
    var nin = sel.reduce(function (s, p) { return s + (p.nin || 0); }, 0), nsa = sel.reduce(function (s, p) { return s + (p.nsa || 0); }, 0), ncg = sel.reduce(function (s, p) { return s + (p.ncg || 0); }, 0);
    h += '<p class="cobertura">Los ' + num(sel.length) + ' procesos de ' + esc(filtroActivoTxt()) + ' abarcan <b>' + num(ncg) + '</b> CG, <b>' + num(nsa) + '</b> servicios alimentarios y <b>' + num(nin) +
      '</b> niñas y niños (referencial, del Anexo 1).</p>';

    // gráficos: paso del registro y acto del cronograma
    var conPaso = filtrar(arr, false, true), enProc = conPaso.filter(function (p) { return !L.FINALES.test(p.e); });
    var filasPaso = L.PASOS.map(function (k) { return { k: k, t: L.PASO_CORTO[k], n: enProc.filter(function (p) { return p.paso === k; }).length }; });
    ['Adjudicado', 'Desierto', 'Cancelado'].forEach(function (e) { var n = conPaso.filter(function (p) { return p.e === e; }).length; if (n) filasPaso.push({ est: e, t: e, n: n }); });
    var max = Math.max.apply(null, filasPaso.map(function (x) { return x.n; }).concat([1]));
    var barras = filasPaso.map(function (x, i) {
      var sepa = x.est && !filasPaso[i - 1].est ? '<div class="hb-sep">Con resultado</div>' : (i === 0 ? '<div class="hb-sep">7.1 Actos previos</div>' : i === 4 ? '<div class="hb-sep">7.2 Selección de proveedores</div>' : '');
      var on = x.k ? S.f.paso === x.k : S.f.est === x.est;
      return sepa + '<button class="hb' + (on ? ' on' : '') + (x.n ? '' : ' cero') + '" ' + (x.k ? 'data-paso="' + x.k + '"' : 'data-est="' + esc(x.est) + '"') +
        ' data-tip="<b>' + num(x.n) + '</b> proceso' + (x.n === 1 ? '' : 's') + ' · ' + et(x.t) + '"><span class="hb-l">' + esc(x.t) + '</span><span class="hb-t"><span class="hb-f" style="width:' +
        (x.n ? Math.max(2, 100 * x.n / max) : 0) + '%"></span></span><span class="hb-v">' + num(x.n) + '</span></button>';
    }).join('');
    var nombres = {}, cnt = { antes: 0, sin: 0, fin: 0 };
    conPaso.forEach(function (p) {
      var k = actoClave(p); if (k === null) return;
      if (k === '_sin') cnt.sin++; else if (k === '_fin') cnt.fin++; else if (k === '_antes') cnt.antes++; else nombres[k] = (nombres[k] || 0) + 1;
    });
    var ordenActos = ['Invitación directa'].concat(L.ACTOS_CP);
    var filasActo = ordenActos.map(function (n) { return { t: n, n: nombres[n] || 0 }; }).filter(function (x, i) { return x.n || i > 0; })
      .map(function (x) { x.k = x.t; return x; })
      .concat([{ k: '_antes', t: ACTO_TXT._antes, n: cnt.antes, gris: 1 }, { k: '_fin', t: ACTO_TXT._fin, n: cnt.fin, gris: 1 }, { k: '_sin', t: ACTO_TXT._sin, n: cnt.sin, gris: 1 }]);
    var maxA = Math.max.apply(null, filasActo.map(function (x) { return x.n; }).concat([1]));
    var barrasA = filasActo.map(function (x) {
      // v2: clic → filtro por ese acto y pestaña Cronograma
      return '<button class="hb' + (x.gris ? ' gris' : '') + (S.f.acto === x.k ? ' on' : '') + (x.n ? '' : ' cero') + '" data-acto="' + esc(x.k) + '" data-tip="<b>' + num(x.n) + '</b> proceso' + (x.n === 1 ? '' : 's') + ' · ' + et(x.t) +
        '<br><i>Clic: ver en el cronograma</i>"><span class="hb-l">' + esc(x.t) + '</span><span class="hb-t"><span class="hb-f" style="width:' + (x.n ? Math.max(2, 100 * x.n / maxA) : 0) + '%"></span></span><span class="hb-v">' + num(x.n) + '</span></button>';
    }).join('');
    h += '<div class="g2"><div class="card"><h2>¿En qué paso está el registro?</h2><p class="nota">Paso vigente de cada proceso en la herramienta (los 12 pasos del numeral 7 de la Directiva). Haga clic en una barra para ver esos procesos.</p><div class="hbars">' + barras + '</div></div>' +
      '<div class="card"><h2>¿Qué acto del cronograma se realiza hoy?</h2><p class="nota">Según las fechas del cronograma (Anexo 3) de cada proceso en curso, al ' + L.fecha(L.hoyLima()) + '. Haga clic en una barra para ver esos procesos en el cronograma.</p><div class="hbars">' + barrasA + '</div></div></div>';

    // alertas de agricultura familiar
    var al = arr.alertas.filter(function (a) { return base.some(function (p) { return p.id === a.id; }); });
    if (al.length) {
      h += '<div class="card alerta"><h2><span class="ico-crit" aria-hidden="true">!</span>Convocatoria pública sin invitación a la agricultura familiar culminada</h2>' +
        '<p class="nota">La Directiva v8 empieza el año por la invitación directa a la agricultura familiar (Ley N° 31071, Ley de Compras Estatales de Alimentos de Origen en la Agricultura Familiar). ' +
        'Se lista cada convocatoria pública que empezó o está programada sin que una invitación AF de la misma UT/OCT haya culminado antes de su inicio, sea cual sea su resultado: con resultado registrado (adjudicada o desierta) o con la fecha de resultados de su cronograma anterior (Memorando Múltiple N° 000784-2026-MIDIS/PNCM-UTAI).</p><ul class="lista-al">' +
        al.map(function (a) {
          return '<li><span class="tag ' + (a.nivel === 'alta' ? 'crit' : 'warn') + '">' + (a.nivel === 'alta' ? 'Iniciada' : 'Programada') + '</span> <button class="lnk" data-abrir="' + esc(a.id) + '">' +
            esc(a.utn) + ' · ' + esc(a.zona) + '</button>: ' + (a.nivel === 'alta' ? 'empezó' : 'empieza') + ' el ' + L.fecha(a.inicio) +
            (a.af ? '; su invitación AF ' + esc(a.af.zona) + (a.af.inicio > a.inicio ? ' empieza el ' + L.fecha(a.af.inicio) : ' tiene sus resultados programados para el ' + L.fecha(a.af.resultados || a.af.fin)) : a.nAF ? '; su invitación AF aún no tiene cronograma' : '; no registra invitaciones AF') + '.</li>';
        }).join('') + '</ul></div>';
    }

    // avance por UT/OCT
    var uts = (S.meta ? S.meta.uts : []).filter(function (u) { return (!S.f.ut || u.c === S.f.ut) && (!S.f.sect || u.s === S.f.sect); });
    var filas = uts.map(function (u) {
      var ps = sel.filter(function (p) { return p.ut === u.c; });
      var prom = ps.length ? ps.reduce(function (s, p) { return s + (p.pasosOk || 0); }, 0) / ps.length : 0;
      var prox = ps.map(function (p) { return p.acto; }).filter(function (a) { return a.tipo === 'curso' || a.tipo === 'antes' || a.tipo === 'entre'; })
        .sort(function (a, b) { return (a.tipo === 'curso' ? a.hasta : a.desde) < (b.tipo === 'curso' ? b.hasta : b.desde) ? -1 : 1; })[0];
      return { u: u, ps: ps, prom: prom, prox: prox };
    }).filter(function (x) { return x.ps.length || (!S.f.est && !S.f.paso && !S.f.q && !S.f.mod); });
    h += '<div class="card"><div class="cab"><h2>Avance por UT/OCT</h2><span class="nota">' + esc(filtroActivoTxt()) + '</span></div><div class="scroll"><table class="tb"><thead><tr>' +
      '<th>UT/OCT</th><th>Sectorista</th><th class="n">Procesos</th><th class="n">AF</th><th class="n">CP</th><th class="n">En curso</th><th class="n">Adjudicados</th><th class="n">Desiertos</th><th>Avance promedio del registro</th><th>Acto vigente o próximo</th></tr></thead><tbody>' +
      filas.map(function (x) {
        var ps = x.ps, c = function (fn) { var n = ps.filter(fn).length; return n ? num(n) : '<span class="muted">0</span>'; };
        if (!ps.length) return '<tr class="sinp"><td><button class="lnk" data-ut="' + esc(x.u.c) + '">' + esc(x.u.n) + '</button></td><td>' + esc(x.u.s) + '</td><td class="n muted">0</td><td colspan="7" class="muted">Sin procesos registrados</td></tr>';
        return '<tr><td><button class="lnk" data-ut="' + esc(x.u.c) + '">' + esc(x.u.n) + '</button></td><td>' + esc(x.u.s) + '</td><td class="n">' + num(ps.length) + '</td><td class="n">' + c(function (p) { return p.mod === 'AF'; }) +
          '</td><td class="n">' + c(function (p) { return p.mod !== 'AF'; }) + '</td><td class="n">' + c(function (p) { return L.enCurso(p.e); }) + '</td><td class="n">' + c(function (p) { return p.e === 'Adjudicado'; }) +
          '</td><td class="n">' + c(function (p) { return p.e === 'Desierto'; }) + '</td><td class="avc">' + barraAvance(x.prom) + ' <span class="tn">' + num(x.prom, 1) + ' de 12</span></td><td class="sm">' +
          (x.prox ? esc(x.prox.tipo === 'curso' ? x.prox.nombre + ', hasta el ' + L.fechaCorta(x.prox.hasta) : x.prox.nombre + ', desde el ' + L.fechaCorta(x.prox.desde)) : '<span class="muted">Sin cronograma registrado</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';
    return h;
  }

  // ==================================================================== PROCESOS
  function vistaProcesos(arr) {
    var ps = ordenar(filtrar(arr));
    var h = '<div class="card"><div class="cab"><h2>' + num(ps.length) + ' proceso' + (ps.length === 1 ? '' : 's') + '</h2><span class="nota">' + esc(filtroActivoTxt()) + '</span>' +
      '<span class="der"><label class="sel">Ordenar por <select id="orden"><option value="ut">UT/OCT</option><option value="act">Última actualización</option><option value="ini">Inicio del cronograma</option><option value="avance">Avance del registro</option></select></label>' +
      '<button class="btn" id="csv">Descargar CSV</button></span></div>';
    if (!ps.length) return h + vacio('No hay procesos con estos filtros.') + '</div>';
    var ahora = Date.now();
    h += '<div class="scroll"><table class="tb procs"><thead><tr><th class="nro">N°</th><th>UT/OCT · Zona o CG</th><th>Estado a la fecha</th><th>Avance del registro</th><th>Cronograma</th><th class="n">CG</th><th class="n">SA</th><th class="n">Niñas y niños</th><th>Resultado</th><th>Actualizado</th></tr></thead><tbody>' +
      ps.map(function (p, i) {
        var rec = S.recientes.get(p.id), nuevo = rec && ahora - rec < 8000;
        return '<tr class="fila' + (nuevo ? ' nuevo' : '') + '" data-abrir="' + esc(p.id) + '" tabindex="0"><td class="nro">' + (i + 1) + '</td><td><div class="t1">' + esc(p.utn) + ' ' + chipMod(p.mod) + tagReg(p) + '</div><div class="t2">' + tituloProc(p) + '</div>' +
          (p.alerta ? '<div class="t3"><span class="tag ' + (p.alerta === 'alta' ? 'crit' : 'warn') + '">' + (p.alerta === 'alta' ? 'Iniciada sin AF culminada' : 'Programada sin AF culminada') + '</span></div>' : '') +
          '</td><td>' + badgeEst(p.e) + (p.reprog ? '<div class="t3">Reprogramado</div>' : '') + '</td><td class="avt"><div class="t2">' + esc(L.PASO_CORTO[p.paso] || '') + '</div>' + barraAvance(p.pasosOk) +
          ' <span class="tn">' + p.pasosOk + '/12</span>' + (p.pend && !L.FINALES.test(p.e) ? '<div class="t3">Pendiente: ' + esc(p.pend) + '</div>' : '') + '</td><td class="sm act-' + p.acto.tipo + '">' + esc(p.acto.texto) + '</td>' +
          '<td class="n">' + num(p.ncg) + '</td><td class="n">' + num(p.nsa) + '</td><td class="n">' + num(p.nin) + '</td><td class="sm">' + resultadoTxt(p) + '</td><td class="sm"><div>' + esc(L.haceCuanto(p.act)) + '</div><div class="t3">' + esc(p.esp || '') + '</div></td></tr>';
      }).join('') + '</tbody></table></div></div>';
    return h;
  }
  function descargarCSV() {
    var ps = ordenar(filtrar(todos()));
    var cab = ['UT/OCT', 'Sectorista', 'Modalidad', 'Convocatoria', 'Zona o CG', 'Provincias', 'Distritos', 'Estado a la fecha', 'Paso vigente', 'Pasos completos (de 12)', 'Pendiente', 'Inicio del cronograma',
      'Fin del cronograma', 'Acto a la fecha', 'Reprogramado', 'N° de CG', 'N° de SA', 'N° de niñas y niños', 'N° de alimentos', 'N° de propuestas', 'Resultado por paquete', 'Alerta AF', 'Regularización', 'Especialista', 'Actualizado', 'ID'];
    var filas = ps.map(function (p) {
      return [p.utn, p.sect, L.MODALIDAD[p.mod] || p.mod, p.conv, p.zona, p.prov, p.dist, p.e, L.nombrePaso(p.mod, p.paso), p.pasosOk, p.pend, L.fecha(p.ini), L.fecha(p.fin), p.acto.texto, p.reprog ? 'Sí' : '',
        p.ncg, p.nsa, p.nin, p.nali, p.npos, Object.keys(p.resPaq || {}).map(function (k) { return k + ': ' + p.resPaq[k]; }).join('; '),
        p.alerta === 'alta' ? 'Iniciada sin AF culminada' : p.alerta === 'previa' ? 'Programada sin AF culminada' : '', p.reg ? 'Sí' : '', p.esp, L.fechaHora(p.act), p.id];
    });
    var csv = '﻿' + [cab].concat(filas).map(function (r) { return r.map(function (v) { v = v === null || v === undefined ? '' : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'convocatorias-2027_' + L.hoyLima() + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ==================================================================== CRONOGRAMA
  function vistaCronograma(arr) {
    var hoy = L.hoyLima(), ps = filtrar(arr), con = ps.filter(function (p) { return p.actos && p.actos.length; }), sin = ps.length - con.length;
    var ag = L.agenda(con, hoy, S.diasAg), h = '';
    // agenda
    var dias = {}; ag.forEach(function (x) { (dias[x.fecha] = dias[x.fecha] || []).push(x); });
    var DSEM = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    h += '<div class="card"><div class="cab"><h2>Agenda de los próximos ' + S.diasAg + ' días</h2><span class="nota">Actos del cronograma de ' + esc(filtroActivoTxt()) + '</span>' +
      '<span class="der"><span class="sel">Agrupar por <span class="seg" role="group" aria-label="Agrupar la agenda por">' +
      [['ut', 'UT/OCT'], ['acto', 'Etapa del proceso']].map(function (o) { return '<button type="button" data-agagr="' + o[0] + '" aria-pressed="' + (S.agAgr === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</span></span>' +
      '<label class="sel">Mostrar <select id="diasAg">' + [7, 14, 30].map(function (n) { return '<option value="' + n + '"' + (n === S.diasAg ? ' selected' : '') + '>' + n + ' días</option>'; }).join('') + '</select></label></span></div>' +
      (ag.length ? '<div class="agenda">' + Object.keys(dias).sort().map(function (d) {
        var dt = new Date(L.diaUTC(d)), nom = d === hoy ? 'Hoy' : d === L.sumarDias(hoy, 1) ? 'Mañana' : DSEM[dt.getUTCDay()];
        // cada día, agrupado por UT/OCT (y en cada una, sus zonas o CG con el acto del día) o por etapa del proceso (y en cada una, las UT/OCT y zonas)
        var porActo = S.agAgr === 'acto';
        return '<div class="ag-dia"><div class="ag-f"><b>' + nom.charAt(0).toUpperCase() + nom.slice(1) + '</b><span>' + L.fecha(d) + '</span></div>' + (porActo ? L.agendaPorActo(dias[d]) : L.agendaPorUT(dias[d])).map(function (g) {
          // por UT/OCT, el nombre filtra todo el tablero por esa UT/OCT (otro clic quita el filtro)
          var tit = !porActo && g.ut ? '<button class="lnk" data-utag="' + esc(g.ut) + '" title="' + (S.f.ut === g.ut ? 'Quitar el filtro de esta UT/OCT' : 'Ver solo esta UT/OCT en todo el tablero') + '">' + esc(g.titulo) + '</button>' : esc(g.titulo);
          return '<div class="ag-ut"><div class="ag-utn">' + tit + (g.nProc > 1 ? ' <span class="muted">· ' + g.nProc + ' procesos</span>' : '') + '</div><ul>' + g.xs.map(function (x) {
            var cierra = x.hasta === d, empieza = x.desde === d;
            var est = '<span class="muted">' + (empieza && cierra ? '(un día)' : empieza ? '(empieza; hasta el ' + L.fechaCorta(x.hasta) + ')' : cierra ? '(último día)' : '(en curso; hasta el ' + L.fechaCorta(x.hasta) + ')') + '</span>';
            return '<li><div><button class="lnk" data-abrir="' + esc(x.p.id) + '">' + (porActo ? esc(x.p.utn) + ' · ' : '') + esc(x.p.zona) + '</button> ' + chipMod(x.p.mod) + '</div><div class="ag-l2">' +
              (porActo ? est : '<span class="ag-a">' + esc(x.acto) + '</span> ' + est) + '</div></li>';
          }).join('') + '</ul></div>';
        }).join('') + '</div>';
      }).join('') + '</div>' : vacio('No hay actos programados en los próximos ' + S.diasAg + ' días.')) + '</div>';

    // diagrama de Gantt
    h += '<div class="card"><div class="cab"><h2>Cronogramas de los procesos</h2><span class="ley"><span><i class="sw af"></i>Invitación directa AF</span><span><i class="sw cp"></i>Convocatoria pública</span><span><i class="sw hoy"></i>Hoy</span></span></div>' +
      '<p class="nota">Cada barra es un proceso y cada tramo, un acto de su cronograma (Anexo 3). Los tramos ya realizados y el acto en curso van en color pleno; los siguientes, en tono claro. ' +
      (sin ? num(sin) + ' proceso' + (sin === 1 ? '' : 's') + ' de este filtro aún no registra' + (sin === 1 ? '' : 'n') + ' cronograma.' : '') + '</p>';
    var sinCro = ps.filter(function (p) { return !(p.actos && p.actos.length); });
    var listaSin = sinCro.length ? '<ul class="sin-cro">' + sinCro.sort(function (a, b) { return String(a.utn).localeCompare(String(b.utn), 'es') || String(a.zona).localeCompare(String(b.zona), 'es'); }).map(function (p) {
      return '<li><button class="lnk" data-abrir="' + esc(p.id) + '">' + esc(p.utn) + ' · ' + esc(p.zona) + '</button> ' + chipMod(p.mod) + ' <span class="muted">' + esc(L.PASO_CORTO[p.paso] || '') + '</span></li>';
    }).join('') + '</ul>' : '';
    if (!con.length) return h + vacio('Ningún proceso de este filtro tiene cronograma registrado.') + listaSin + '</div>';
    con.sort(function (a, b) { return a.actos[0][0] < b.actos[0][0] ? -1 : a.actos[0][0] > b.actos[0][0] ? 1 : String(a.utn).localeCompare(String(b.utn), 'es'); });
    var ini = con.reduce(function (m, p) { return p.actos[0][0] < m ? p.actos[0][0] : m; }, hoy), fin = con.reduce(function (m, p) { var f = p.actos[p.actos.length - 1][1]; return f > m ? f : m; }, hoy);
    ini = L.sumarDias(ini, -2); fin = L.sumarDias(fin, 3);
    var D = L.diasEntre(ini, fin) + 1, x = function (d) { return 100 * L.diasEntre(ini, d) / D; }, w = function (a, b) { return 100 * (L.diasEntre(a, b) + 1) / D; };
    // marcas de semana (lunes)
    var marcas = '', d0 = ini, dow = new Date(L.diaUTC(d0)).getUTCDay(), lunes = L.sumarDias(d0, (8 - dow) % 7), paso = D > 120 ? 14 : 7;
    for (var d = lunes; d <= fin; d = L.sumarDias(d, paso)) marcas += '<span class="gx" style="left:' + x(d) + '%">' + (Math.abs(x(d) - x(hoy)) < 3.5 ? '' : '<span>' + L.fechaCorta(d) + '</span>') + '</span>';
    var nAct = function (p) { return L.actos(p.mod); };
    h += '<div class="scroll"><div class="gantt" style="--hoy:' + x(hoy).toFixed(3) + '"><div class="g-ej"><div class="g-l"></div><div class="g-t">' + marcas + '<span class="g-hoy-l" style="left:' + x(hoy) + '%">Hoy</span></div></div>' +
      con.map(function (p) {
        var segs = p.actos.map(function (a, i) {
          var est = a[1] < hoy ? 'pas' : a[0] <= hoy ? 'cur' : 'fut';
          return '<span class="sg ' + est + '" style="left:' + x(a[0]) + '%;width:' + w(a[0], a[1]) + '%" data-tip="<b>' + et(nAct(p)[i]) + '</b><br>' + L.fecha(a[0]) + (a[1] !== a[0] ? ' al ' + L.fecha(a[1]) : '') +
            '<br>' + et(p.utn) + ' · ' + et(p.zona) + (est === 'cur' ? '<br><i>En curso</i>' : '') + '"></span>';
        }).join('');
        return '<div class="g-f ' + (p.mod === 'AF' ? 'af' : 'cp') + '" data-abrir="' + esc(p.id) + '" tabindex="0"><div class="g-l"><b>' + esc(p.utn.replace(/^(UT|OCT) /, '')) + '</b> ' + esc(p.zona) +
          (p.reprog ? ' <span class="tag info" title="Cronograma reprogramado">R</span>' : '') + '</div><div class="g-t">' + segs + '</div></div>';
      }).join('') + '<div class="g-linea" aria-hidden="true"></div></div></div>' +
      (listaSin ? '<details class="sin-cro-d"><summary>Ver los ' + num(sinCro.length) + ' proceso' + (sinCro.length === 1 ? '' : 's') + ' sin cronograma</summary>' + listaSin + '</details>' : '') + '</div>';
    return h;
  }

  // ==================================================================== RESULTADOS Y PRECIOS
  function vistaPrecios(arr) {
    if (!S.preciosPedidos && H.pedirPrecios) { S.preciosPedidos = true; H.pedirPrecios(); }
    var ps = filtrar(arr), ids = {}; ps.forEach(function (p) { ids[p.id] = p; });
    var h = '';
    var conRes = ps.filter(function (p) { return Object.keys(p.resPaq || {}).length; });
    var paqs = []; conRes.forEach(function (p) { Object.keys(p.resPaq).forEach(function (k) { paqs.push({ p: p, k: k, r: p.resPaq[k] }); }); });
    var filas = [];
    S.PR.forEach(function (d, id) {
      var p = ids[id]; if (!p) return;
      (d.f || []).forEach(function (r) { filas.push({ id: id, ut: p.ut, utn: p.utn, zona: p.zona, mod: p.mod, paq: r[0], ali: r[1], eq: r[2], env: r[3], pres: r[4], u: r[5], precio: r[6], prov: r[7], ruc: r[8] }); });
    });
    var provs = {}; filas.forEach(function (f) { provs[f.ruc || f.prov] = true; });
    var nAF = filas.filter(function (f) { return f.mod === 'AF'; }).length;
    h += '<div class="kpis">' + kpi(num(conRes.length), 'procesos con resultado registrado', 'data-noop') +
      kpi(num(paqs.filter(function (x) { return x.r === 'adjudicado'; }).length), 'paquetes adjudicados', 'data-noop') +
      kpi(num(paqs.filter(function (x) { return x.r === 'desierto'; }).length), 'paquetes desiertos', 'data-noop') +
      kpi(S.preciosListos ? num(filas.length) : '…', 'alimentos con precio adjudicado', 'data-noop') +
      kpi(S.preciosListos ? num(Object.keys(provs).length) : '…', 'proveedores adjudicados', 'data-noop') +
      kpi(S.preciosListos ? (filas.length ? L.pct(nAF, filas.length) : '-') : '…', 'de los alimentos adjudicados, por invitación AF', 'data-noop') + '</div>';
    if (!S.preciosListos) return h + '<div class="card">' + vacio('Cargando los precios adjudicados…') + '</div>';
    if (!conRes.length && !filas.length) return h + '<div class="card">' + vacio('Aún no hay resultados registrados en ' + esc(filtroActivoTxt()) + '. Aparecerán aquí en cuanto una UT/OCT registre la evaluación de cotizaciones.') + '</div>';

    // alimentos adjudicados a la AF por UT/OCT
    var porUT = {};
    filas.forEach(function (f) { var u = porUT[f.ut] = porUT[f.ut] || { ut: f.ut, n: f.utn, t: 0, af: 0 }; u.t++; if (f.mod === 'AF') u.af++; });
    var lu = Object.keys(porUT).map(function (k) { return porUT[k]; }).sort(function (a, b) { return a.n.localeCompare(b.n, 'es'); });
    if (lu.length) h += '<div class="card"><h2>Alimentos adjudicados por invitación directa a la agricultura familiar, por UT/OCT</h2>' +
      '<p class="nota">Proporción de los alimentos con precio adjudicado (líneas de los paquetes) que provienen de procesos de invitación directa AF. Es un indicador de seguimiento: el cumplimiento de la Ley N° 31071, Ley de Compras Estatales de Alimentos de Origen en la Agricultura Familiar, se mide sobre el presupuesto.</p><div class="hbars">' +
      lu.map(function (u) {
        var v = 100 * u.af / u.t;
        return '<div class="hb fija" tabindex="0" data-tip="<b>' + L.pct(u.af, u.t) + '</b> · ' + et(u.n) + '<br>' + num(u.af) + ' de ' + num(u.t) + ' alimentos adjudicados"><span class="hb-l">' + esc(u.n) +
          '</span><span class="hb-t"><span class="hb-f afc" style="width:' + (u.af ? Math.max(1.5, v) : 0) + '%"></span></span><span class="hb-v">' + L.pct(u.af, u.t) + ' <span class="muted">(' + num(u.af) + '/' + num(u.t) + ')</span></span></div>';
      }).join('') + '</div></div>';

    // precios por alimento
    var lista = L.preciosPorAlimento(filas), q = L.norm(S.qPre);
    var vis = lista.filter(function (x) { return !q || L.norm(x.alimento).indexOf(q) >= 0; });
    h += '<div class="card"><div class="cab"><h2>Precios adjudicados por alimento</h2><span class="nota">Precio por presentación (S/), agrupado por la equivalencia en la herramienta de menú. Haga clic en un alimento para ver cada adjudicación.</span>' +
      '<span class="der"><input id="qPre" type="search" placeholder="Buscar alimento" value="' + esc(S.qPre) + '"></span></div>';
    h += vis.length ? '<div class="scroll"><table class="tb"><thead><tr><th>Alimento</th><th>Unidad</th><th class="n">Adjudicaciones</th><th class="n">UT/OCT</th><th class="n">Mínimo</th><th class="n">Mediana</th><th class="n">Máximo</th><th>Rango</th></tr></thead><tbody>' +
      vis.map(function (x) {
        var abierto = !!S.abiertoPre[x.alimento], r = x.max - x.min, pos = r > 0 ? 100 * (x.mediana - x.min) / r : 50;
        var main = '<tr class="fila' + (abierto ? ' abierta' : '') + '" data-ali="' + esc(x.alimento) + '" tabindex="0"><td><span class="flecha" aria-hidden="true">' + (abierto ? '▾' : '▸') + '</span> ' + esc(x.alimento) + '</td><td>' + esc(x.unidad) +
          '</td><td class="n">' + num(x.n) + (x.af ? ' <span class="muted">(' + num(x.af) + ' AF)</span>' : '') + '</td><td class="n">' + num(x.nUT) + '</td><td class="n">' + L.soles(x.min) + '</td><td class="n"><b>' + L.soles(x.mediana) +
          '</b></td><td class="n">' + L.soles(x.max) + '</td><td><span class="rango' + (r > 0 ? '' : ' uno') + '" data-tip="Mínimo ' + L.soles(x.min) + ' · mediana ' + L.soles(x.mediana) + ' · máximo ' + L.soles(x.max) + '"><span class="rg-l"></span><span class="rg-m" style="left:' + pos + '%"></span></span>' +
          (x.min > 0 && x.max / x.min >= 1.5 ? ' <span class="tn muted">×' + num(x.max / x.min, 1) + '</span>' : '') + '</td></tr>';
        if (!abierto) return main;
        return main + '<tr class="det"><td colspan="8"><table class="tb in"><thead><tr><th>UT/OCT · Zona o CG</th><th>Modalidad</th><th>Paq.</th><th>Alimento en la convocatoria</th><th>Presentación</th><th>Proveedor</th><th>RUC</th><th class="n">Precio</th></tr></thead><tbody>' +
          x.filas.map(function (f) {
            return '<tr><td><button class="lnk" data-abrir="' + esc(f.id) + '">' + esc(f.utn) + ' · ' + esc(f.zona) + '</button></td><td>' + chipMod(f.mod) + '</td><td>' + esc(f.paq) + '</td><td>' + esc(f.ali) + '</td><td>' + esc(f.env) + ' ' +
              esc(f.pres) + ' ' + esc(f.u) + '</td><td>' + esc(f.prov) + '</td><td class="tn">' + esc(f.ruc) + '</td><td class="n">' + L.soles(f.precio) + '</td></tr>';
          }).join('') + '</tbody></table></td></tr>';
      }).join('') + '</tbody></table></div>' : vacio(lista.length ? 'Ningún alimento coincide con la búsqueda.' : 'Aún no hay precios adjudicados en este filtro.');
    h += '</div>';

    // resultados por paquete
    if (paqs.length) {
      h += '<div class="card"><h2>Resultados por paquete</h2><div class="scroll"><table class="tb"><thead><tr><th>UT/OCT · Zona o CG</th><th>Modalidad</th><th>Paquete</th><th>Resultado</th><th>Proveedor(es) adjudicado(s) o motivo del desierto</th><th class="n">Precio final ofertado</th><th class="n">Propuestas</th></tr></thead><tbody>' +
        ordenar(conRes).map(function (p) {
          return Object.keys(p.resPaq).map(function (k) {
            var rs = (p.res || []).filter(function (r) { return r.p === k; }), gan = ganadores(p, k), o = {}; o[k] = p.resPaq[k];
            var mot = p.resPaq[k] === 'desierto' && p.md && p.md[k] ? p.md[k] : '';   // v2.0.49: qué pasó con cada propuesta
            return '<tr><td><button class="lnk" data-abrir="' + esc(p.id) + '">' + esc(p.utn) + ' · ' + esc(p.zona) + '</button></td><td>' + chipMod(p.mod) + '</td><td>' + esc(k) + ' <span class="muted">' + esc((rs[0] || {}).np || '') + '</span></td><td>' +
              resultadoTxt({ resPaq: o }, true) + '</td><td class="sm">' + (gan.length ? gan.map(function (g) { return esc(g.nom) + (g.k ? ' <span class="muted">(' + num(g.k) + ' alimento' + (g.k === 1 ? '' : 's') + ')</span>' : ''); }).join('<br>') : (mot ? '<div class="md"><b>Motivo:</b> ' + esc(mot) + '</div>' : '<span class="muted">-</span>')) +
              '</td><td class="n">' + (p.mod !== 'AF' && gan.length === 1 && gan[0].pf !== null && gan[0].pf !== undefined ? L.soles(gan[0].pf) : '<span class="muted">-</span>') + '</td><td class="n">' + num(p.npq && p.npq[k] !== undefined ? p.npq[k] : rs.length) + '</td></tr>';   // v2.0.49: npq cuenta también las que no llegaron a cotización
          }).join('');
        }).join('') + '</tbody></table></div></div>';
    }
    return h;
  }

  // ==================================================================== PROVEEDORES ADJUDICADOS
  /** Proveedores con al menos un alimento adjudicado (precios publicados), agrupados por RUC o, si no se publica (persona natural), por nombre. */
  function proveedoresAdjudicados(arr) {
    var ps = filtrar(arr), ids = {}; ps.forEach(function (p) { ids[p.id] = p; });
    var M = {};
    S.PR.forEach(function (d, id) {
      var p = ids[id]; if (!p) return;
      (d.f || []).forEach(function (r) {
        var nom = String(r[7] || '').trim(), ruc = String(r[8] || '').trim();
        if (!nom && !ruc) return;
        var k = ruc || 'n:' + L.norm(nom), x = M[k] = M[k] || { k: k, ruc: ruc, noms: {}, uts: {}, procs: {}, paqs: {}, mods: {}, n: 0, af: 0 };
        x.noms[nom] = (x.noms[nom] || 0) + 1; x.uts[p.ut] = p.utn; x.mods[p.mod] = true; x.n++; if (p.mod === 'AF') x.af++;
        x.procs[id] = true;
        var kp = id + '|' + r[0], q = x.paqs[kp] = x.paqs[kp] || { p: p, paq: r[0], n: 0 };
        q.n++;
      });
    });
    return Object.keys(M).map(function (k) {
      var x = M[k];
      x.nom = Object.keys(x.noms).sort(function (a, b) { return x.noms[b] - x.noms[a] || a.localeCompare(b, 'es'); })[0] || '(sin nombre)';
      x.otros = Object.keys(x.noms).filter(function (n) { return n !== x.nom; });
      x.nUT = Object.keys(x.uts).length; x.nProc = Object.keys(x.procs).length;
      x.lPaq = Object.keys(x.paqs).map(function (kp) { return x.paqs[kp]; })
        .sort(function (a, b) { return String(a.p.utn).localeCompare(String(b.p.utn), 'es') || String(a.p.zona).localeCompare(String(b.p.zona), 'es') || String(a.paq).localeCompare(String(b.paq), 'es'); });
      return x;
    }).sort(function (a, b) { return b.nProc - a.nProc || b.n - a.n || a.nom.localeCompare(b.nom, 'es'); });
  }
  /** Precio final ofertado por el ganador del paquete (solo convocatoria pública con un solo ganador). */
  function precioFinalPaq(p, k) {
    if (p.mod === 'AF') return null;
    var g = (p.res || []).filter(function (r) { return r.p === k && r.s; });
    return g.length === 1 && g[0].pf !== null && g[0].pf !== undefined ? g[0].pf : null;
  }
  function nombrePaq(p, k) { var r = (p.res || []).find(function (x) { return x.p === k && x.np; }); if (r) return r.np; var q = (p.paqs || []).find(function (x) { return x.c === k; }); return q ? q.n : ''; }
  /** ¿El paquete es de alimentos no perecibles, perecibles o de ambos (modalidad excepcional: un solo paquete NP con los dos)? */
  function tipoPaq(mod, cod) { return mod === 'EXC' ? 'ambos' : String(cod || '').toUpperCase() === 'NP' ? 'np' : 'p'; }
  /** Listado de proveedores: una fila por UT/OCT y proveedor, con los CG atendidos con alimentos no perecibles y perecibles.
   *  El N° de CG suma los CG de cada proceso en que el proveedor tiene adjudicado un paquete de ese tipo. */
  function listadoProveedores(arr) {
    var M = {};
    proveedoresAdjudicados(arr).forEach(function (x) {
      var porUT = {};
      x.lPaq.forEach(function (q) {
        var u = porUT[q.p.ut] = porUT[q.p.ut] || { np: {}, pe: {} }, t = tipoPaq(q.p.mod, q.paq);
        // v2.0.99: con la lista de CG del proceso, cada CG se cuenta una sola vez; sin ella, se suma el N° de CG del proceso
        var cgs = q.p.cgs && q.p.cgs.length ? q.p.cgs : null;
        [[t !== 'p', u.np], [t !== 'np', u.pe]].forEach(function (z) {
          if (!z[0]) return;
          if (cgs) cgs.forEach(function (c) { z[1]['c:' + c] = 1; }); else z[1]['p:' + q.p.id] = q.p.ncg || 0;
        });
      });
      Object.keys(porUT).forEach(function (ut) {
        var u = porUT[ut], suma = function (o) { return Object.keys(o).reduce(function (s, k) { return s + o[k]; }, 0); };
        M[ut + '|' + x.k] = { ut: ut, utn: String(x.uts[ut] || ut).toUpperCase(), nom: x.nom, ruc: x.ruc, np: suma(u.np), pe: suma(u.pe) };
      });
    });
    return Object.keys(M).map(function (k) { return M[k]; }).sort(function (a, b) { return a.utn.localeCompare(b.utn, 'es') || a.nom.localeCompare(b.nom, 'es'); });
  }
  function tituloListado() { return 'Listado de proveedores del rubro de Adquisición de Alimentos Periodo 2027 - Corte al ' + L.fecha(L.hoyLima()); }
  function htmlListado(arr) {
    var base = listadoProveedores(arr); S._baseLP = base;
    var sel = base.filter(function (y) { return pasaLP(y); });
    var activos = COLLP.filter(function (c) { return S.f31[c.k]; }).map(function (c) { return c.f; });
    var tot = function (k) { return sel.reduce(function (s, y) { return s + (y[k] || 0); }, 0); };
    return '<div class="card"><div class="cab"><h2>' + esc(tituloListado()) + '</h2><span class="der"><button class="btn" id="csvLP">Descargar CSV</button></span></div>' +
      '<p class="nota">Una fila por Unidad Territorial y proveedor. El N° de CG cuenta, sin repetir, los CG de los procesos en que el proveedor tiene adjudicado el paquete de alimentos no perecibles o perecibles (en la modalidad excepcional, el paquete único cuenta en ambas columnas). Use el embudo de cada encabezado para filtrar, como en una hoja de cálculo.' +
      (activos.length ? ' Filtrada por ' + esc(listaY31(activos)) + ' · <button class="lnk" data-flpclear>Quitar filtros de la tabla</button>' : '') + '</p>' +
      (sel.length || activos.length ? '<div class="scroll"><table class="tb lp"><thead><tr>' + COLLP.map(th31).join('') + '</tr></thead><tbody>' +
        sel.map(function (y) {
          return '<tr><td>' + esc(y.utn) + '</td><td>' + esc(y.nom) + '</td><td class="n tn">' + esc(y.ruc) + '</td><td class="n">' + (y.np ? num(y.np) : '') + '</td><td class="n">' + (y.pe ? num(y.pe) : '') + '</td></tr>';
        }).join('') + (sel.length ? '' : '<tr><td colspan="5">' + vacio('Ninguna fila coincide con los filtros de la tabla.') + '</td></tr>') +
        '</tbody><tfoot><tr><td colspan="3"><b>Total</b> <span class="muted">(' + num(sel.length) + ' fila' + (sel.length === 1 ? '' : 's') + ')</span></td><td class="n"><b>' + num(tot('np')) + '</b></td><td class="n"><b>' + num(tot('pe')) + '</b></td></tr></tfoot></table></div>' : vacio('Sin proveedores adjudicados.')) + '</div>';
  }
  function descargarCSVListado() {
    var filas = listadoProveedores(todos()).filter(function (y) { return pasaLP(y); });
    var cab = ['Unidad Territorial', 'Nombre o razón social del proveedor', 'N° DNI / RUC', 'N° CG alimentos no perecibles', 'N° CG alimentos perecibles'];
    var csv = '﻿' + [[tituloListado()], cab].concat(filas.map(function (y) { return [y.utn, y.nom, y.ruc, y.np || '', y.pe || '']; })).map(function (r) { return r.map(function (v) { v = v === null || v === undefined ? '' : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'listado-proveedores-2027_' + L.hoyLima() + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function vistaProveedores(arr) {
    if (!S.preciosPedidos && H.pedirPrecios) { S.preciosPedidos = true; H.pedirPrecios(); }
    if (!S.preciosListos) return '<div class="card">' + vacio('Cargando los proveedores adjudicados…') + '</div>';
    var lista = proveedoresAdjudicados(arr), q = L.norm(S.qPrv);
    var vis = lista.filter(function (x) { return !q || L.norm(x.nom + ' ' + x.otros.join(' ') + ' ' + x.ruc).indexOf(q) >= 0; });
    var procs = {}; lista.forEach(function (x) { Object.keys(x.procs).forEach(function (id) { procs[id] = true; }); });
    var h = '<div class="kpis">' + kpi(num(lista.length), 'proveedores adjudicados', 'data-noop') +
      kpi(num(lista.filter(function (x) { return x.af; }).length), 'con adjudicaciones por invitación AF', 'data-noop') +
      kpi(num(lista.filter(function (x) { return x.nProc > 1; }).length), 'adjudicados en más de un proceso', 'data-noop') +
      kpi(num(lista.filter(function (x) { return x.nUT > 1; }).length), 'adjudicados en más de una UT/OCT', 'data-noop') +
      kpi(num(Object.keys(procs).length), 'procesos con proveedor adjudicado', 'data-noop') + '</div>';
    if (!lista.length) return h + '<div class="card">' + vacio('Aún no hay proveedores adjudicados en ' + esc(filtroActivoTxt()) + '. Aparecerán aquí en cuanto una UT/OCT registre la evaluación de cotizaciones con precios adjudicados.') + '</div>';
    h += '<div class="card"><div class="cab"><h2>Proveedores adjudicados</h2><span class="nota">Proveedores con al menos un alimento adjudicado, según los precios registrados en la herramienta. Haga clic en un proveedor para ver sus paquetes adjudicados.</span>' +
      '<span class="der"><input id="qPrv" type="search" placeholder="Buscar proveedor o RUC" value="' + esc(S.qPrv) + '"> <button class="btn" id="csvPrv">Descargar CSV</button></span></div>';
    h += vis.length ? '<div class="scroll"><table class="tb"><thead><tr><th>Proveedor</th><th>RUC</th><th>UT/OCT</th><th class="n">Procesos</th><th class="n">Paquetes</th><th class="n">Alimentos adjudicados</th><th>Modalidad</th></tr></thead><tbody>' +
      vis.map(function (x) {
        var ab = !!S.abiertoPrv[x.k], uts = Object.keys(x.uts).map(function (c) { return x.uts[c]; }).sort(function (a, b) { return a.localeCompare(b, 'es'); });
        var mods = ['AF', 'CP_ZONA', 'CP_CG', 'EXC'].concat(Object.keys(x.mods)).filter(function (m, i, a) { return x.mods[m] && a.indexOf(m) === i; }).map(chipMod).join(' ');
        var main = '<tr class="fila' + (ab ? ' abierta' : '') + '" data-prv="' + esc(x.k) + '" tabindex="0"><td><span class="flecha" aria-hidden="true">' + (ab ? '▾' : '▸') + '</span> ' + esc(x.nom) +
          (x.otros.length ? ' <span class="muted" title="' + esc('También registrado como: ' + x.otros.join('; ')) + '">(+' + x.otros.length + ' nombre' + (x.otros.length === 1 ? '' : 's') + ')</span>' : '') +
          '</td><td class="tn">' + (x.ruc ? esc(x.ruc) : '<span class="muted">-</span>') + '</td><td class="sm">' + esc(uts.join(', ')) + '</td><td class="n">' + num(x.nProc) + '</td><td class="n">' + num(x.lPaq.length) +
          '</td><td class="n">' + num(x.n) + (x.af && x.af < x.n ? ' <span class="muted">(' + num(x.af) + ' AF)</span>' : '') + '</td><td>' + mods + '</td></tr>';
        if (!ab) return main;
        return main + '<tr class="det"><td colspan="7"><table class="tb in"><thead><tr><th>UT/OCT · Zona o CG</th><th>Modalidad</th><th>Paquete</th><th>Estado del proceso</th><th class="n">Alimentos adjudicados</th><th class="n">Precio final ofertado</th></tr></thead><tbody>' +
          x.lPaq.map(function (q) {
            var pf = precioFinalPaq(q.p, q.paq);
            return '<tr><td><button class="lnk" data-abrir="' + esc(q.p.id) + '">' + esc(q.p.utn) + ' · ' + esc(q.p.zona) + '</button></td><td>' + chipMod(q.p.mod) + '</td><td>' + esc(q.paq) + ' <span class="muted">' + esc(nombrePaq(q.p, q.paq)) +
              '</span></td><td>' + badgeEst(q.p.e) + '</td><td class="n">' + num(q.n) + '</td><td class="n">' + (pf !== null ? L.soles(pf) : '<span class="muted">-</span>') + '</td></tr>';
          }).join('') + '</tbody></table></td></tr>';
      }).join('') + '</tbody></table></div>' : vacio('Ningún proveedor coincide con la búsqueda.');
    return h + '</div>' + htmlListado(arr);
  }
  function descargarCSVProveedores() {
    var lista = proveedoresAdjudicados(todos()), q = L.norm(S.qPrv);
    lista = lista.filter(function (x) { return !q || L.norm(x.nom + ' ' + x.otros.join(' ') + ' ' + x.ruc).indexOf(q) >= 0; });
    var cab = ['Proveedor', 'Otros nombres registrados', 'RUC', 'UT/OCT', 'Zona o CG', 'Modalidad', 'Convocatoria', 'Paquete', 'Nombre del paquete', 'Estado del proceso', 'N° de alimentos adjudicados', 'Precio final ofertado (S/)', 'ID del proceso'];
    var filas = [];
    lista.forEach(function (x) {
      x.lPaq.forEach(function (p) {
        var pf = precioFinalPaq(p.p, p.paq);
        filas.push([x.nom, x.otros.join('; '), x.ruc, p.p.utn, p.p.zona, L.MODALIDAD[p.p.mod] || p.p.mod, p.p.conv, p.paq, nombrePaq(p.p, p.paq), p.p.e, p.n, pf === null ? '' : pf, p.p.id]);
      });
    });
    var csv = '﻿' + [cab].concat(filas).map(function (r) { return r.map(function (v) { v = v === null || v === undefined ? '' : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'proveedores-adjudicados-2027_' + L.hoyLima() + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ==================================================================== ACTIVIDAD
  /** Hora de un registro: «13:40» si es de hoy; si no, «21/11 13:40». */
  function horaRegistro(t) { var s = String(t || ''); return s.slice(0, 10) === L.hoyLima() ? s.slice(11, 16) : L.fechaCorta(s) + ' ' + s.slice(11, 16); }
  /** Lo que cambió un registro en un paquete (c) o en toda la zona (c = ''); los registros anteriores a la versión 2.0.46 no lo traen. */
  function detalleRegistro(v, c) {
    if (/^(Registró|Eliminó) el proceso/.test(v.a || '')) return '<span class="muted">' + esc(v.a) + '</span>';
    if (!Array.isArray(v.d) || c === '?') return '<span class="muted">Sin detalle del cambio (registro anterior a esta función)</span>';
    var xs = v.d.filter(function (x) { return x && x[0] === c; });
    if (xs.length) return '<ul class="cambios">' + xs.map(function (x) { return '<li>' + esc(x[1]) + '</li>'; }).join('') + '</ul>';
    return '<span class="muted">' + (c ? 'Cambió otros datos de este paquete' : v.d.length ? 'Sin cambios de la zona' : 'Guardó sin cambios en los datos') + '</span>';
  }
  /** Una fila por paso del registro (p. ej. «7.1.2 Paquete de alimentos»), que se despliega con cada guardado y lo que cambió. */
  function filaPaso(z, q, g) {
    var clave = z.id + '|' + q.c + '|' + g.k, varios = g.regs.length > 1, etq = g.k.replace(/^Actualizó: /, '');
    return '<details class="act-g" data-actg="' + esc(clave) + '"' + (S.actAbiertos.has(clave) ? ' open' : '') + '><summary>' +
      '<span class="hora" title="' + esc(varios ? 'Del ' + L.fechaHora(g.t0) + ' al ' + L.fechaHora(g.t) : L.fechaHora(g.t)) + '">' + esc(L.haceCuanto(g.t)) + '</span>' +
      '<span class="act-gt"><b>' + esc(etq) + '</b>' + (g.n !== null ? ' <span class="muted">· ' + g.n + ' de 12 pasos</span>' : '') +
      (varios ? ' <span class="cnt">' + g.regs.length + ' registros</span>' : '') + (g.usuarios.length ? ' <span class="muted">· ' + esc(g.usuarios.join(', ')) + '</span>' : '') + '</span></summary>' +
      '<ul class="act-det">' + g.regs.map(function (v) {
        return '<li><span class="hora" title="' + esc(L.fechaHora(v.t)) + '">' + esc(horaRegistro(v.t)) + '</span><div>' +
          (g.usuarios.length > 1 && v.u ? '<div class="muted">' + esc(v.u) + '</div>' : '') + detalleRegistro(v, q.c) + '</div></li>';
      }).join('') + '</ul></details>';
  }
  var VIVO_UT = 20;   // registros que conserva cada UT/OCT (TC.VIVO_UT_MAX de la herramienta 2.0.72)
  /** Modalidad (código) de un registro: los registros de procesos eliminados pueden traer el nombre de la modalidad. */
  function modRegistro(m) {
    if (L.MODALIDAD[m]) return m;
    var s = L.norm(m);
    return /agricultura/.test(s) ? 'AF' : /excepcional/.test(s) ? 'EXC' : /comite|\bcg\b/.test(s) ? 'CP_CG' : 'CP_ZONA';
  }
  /** UT/OCT de la lista de meta por su nombre (o código), para los registros de procesos que ya no están en el tablero. */
  function utDeRegistro(ut) {
    var k = L.norm(ut);
    return (S.meta ? S.meta.uts : []).find(function (u) { return u.c === ut || L.norm(u.n) === k; }) || null;
  }
  /**
   * Registros de actividad que pasan los filtros del tablero (sectorista, UT/OCT, modalidad, búsqueda y, si están puestos, estado, paso
   * o acto de hoy): los de un proceso que está en el tablero, con el mismo filtro de las demás pestañas; los de un proceso que ya no está
   * (eliminado o pasado a prueba), con los datos del propio registro, y no aparecen si hay un filtro de estado, paso o acto.
   */
  function vivoFiltrado(arr) {
    var f = S.f, extra = f.est || f.paso || f.acto;
    if (!f.ut && !f.sect && !f.mod && !f.q && !extra) return S.vivo;
    var ids = new Set(filtrar(arr).map(function (p) { return p.id; })), q = L.norm(f.q);
    return S.vivo.filter(function (v) {
      if (S.P.has(v.id)) return ids.has(v.id);
      if (extra) return false;
      var u = utDeRegistro(v.ut), m = modRegistro(v.m);
      if (f.ut && (!u || u.c !== f.ut)) return false;
      if (f.sect && (!u || u.s !== f.sect)) return false;
      if (f.mod && !(f.mod === 'CP' ? m !== 'AF' : m === f.mod)) return false;
      if (q && L.norm([v.ut, v.z, v.c, v.u, v.id].join(' ')).indexOf(q) < 0) return false;
      return true;
    });
  }
  /** Últimos registros por UT/OCT y, dentro, por zona, paquete y paso (lo que cambió cada guardado). Se recuerda qué se plegó o desplegó. */
  function vistaActividad(arr) {
    var e = S.estado, vivo = vivoFiltrado(arr), filtrado = vivo !== S.vivo;
    var h = '<div class="card"><div class="cab"><h2>Últimos registros en la herramienta</h2><span class="nota">Por UT/OCT, zona, paquete y paso: haga clic en una fila para ver cada guardado y lo que cambió. Cada vez que una especialista guarda un proceso, aparece aquí y el tablero se actualiza. Se conservan los ' + VIVO_UT + ' registros más recientes de cada UT/OCT.' +
      (e && e.sinc ? ' Revisión completa de todos los procesos: ' + esc(L.fechaHora(e.sinc)) + '.' : '') +
      (filtrado ? ' Con el filtro (' + esc(filtroActivoTxt()) + '): ' + num(vivo.length) + ' registro' + (vivo.length === 1 ? '' : 's') + '.' : '') + '</span></div>';
    if (!S.vivo.length) return h + vacio('Todavía no hay registros desde que se activó el tablero.') + '</div>';
    if (!vivo.length) return h + vacio('Ningún registro guardado corresponde al filtro (' + esc(filtroActivoTxt()) + ').') + '</div>';
    var hoy = L.hoyLima(), uts = L.agruparVivo(vivo, function (id) { return S.P.get(id); });
    return h + uts.map(function (u) {
      return '<details class="act-ut" data-actut="' + esc(u.ut) + '"' + (S.actCerradas.has(u.ut) ? '' : ' open') + '><summary><span class="act-utn">' + esc(u.ut) + '</span>' +
        '<span class="muted">' + num(u.zonas.length) + ' zona' + (u.zonas.length === 1 ? '' : 's') + ' · ' + num(u.n) + ' registro' + (u.n === 1 ? '' : 's') + ' · último ' + esc(L.haceCuanto(u.t)) + '</span></summary>' +
        u.zonas.map(function (z) {
          var p = S.P.get(z.id);
          return '<div class="act-zona"><div class="act-zc"><button class="lnk" data-abrir="' + esc(z.id) + '">' + esc(z.z) + '</button> ' + chipMod(z.m) +
            ' <span class="muted">' + esc(String(z.c || '').toLowerCase()) + '</span>' + (p ? ' ' + badgeEst(L.estadoHoy(p, hoy)) : ' <span class="muted">· ya no está en el tablero</span>') + '</div>' +
            z.paquetes.map(function (q) {
              var paq = q.c && q.c !== '?';
              return '<div class="act-paq' + (paq ? '' : ' gen') + '"><div class="act-pt">' + (paq ? '<span class="pq">' + esc(q.c) + '</span> ' + esc(q.n) : esc(q.n)) + '</div>' +
                q.pasos.map(function (g) { return filaPaso(z, q, g); }).join('') + '</div>';
            }).join('') + '</div>';
        }).join('') + '</details>';
    }).join('') + '</div>';
  }

  // ==================================================================== REPORTE LEY 31071 (herramienta 2.0.83)
  var SIT31 = {
    // v2.3.1: remisión a la UTAI según el SGD (hoja R31071_SGD) y su revisión; manda la última remisión
    conf: { t: 'Conforme (UTAI)', k: 'conformes por la UTAI', c: 'ok', d: 'Remitió el reporte por el SGD y la UTAI lo dio por conforme' },
    obs: { t: 'Observado por la UTAI', k: 'observados por la UTAI', c: 'crit', d: 'La UTAI observó el último reporte remitido; falta que la UT/OCT lo subsane' },
    env: { t: 'Enviado a la UTAI (en revisión)', k: 'enviados a la UTAI, en revisión', c: 'reg', d: 'Remitió el reporte (o su subsanación) por el SGD y la UTAI aún no lo revisa' },
    gen: { t: 'Word generado', k: 'con el Word generado', c: 'ok', d: 'Generó el Word del reporte en la herramienta con sus respuestas guardadas' },
    regen: { t: 'Generar de nuevo', k: 'deben generar de nuevo el Word', c: 'warn', d: 'Guardó respuestas después del último Word: ese Word no las incluye' },
    resp: { t: 'Respuestas guardadas, sin Word', k: 'con respuestas guardadas, sin Word', c: 'info', d: 'Respondió el formulario y aún no genera el Word' },
    listo: { t: 'Puede generarlo, sin respuestas', k: 'pueden generarlo, sin respuestas', c: 'gris', d: 'Cumple la condición para emitir y aún no guarda respuestas' },
    pend: { t: 'Invitaciones AF por culminar', k: 'con invitaciones AF por culminar', c: 'gris', d: 'Tiene invitaciones directas a la agricultura familiar del semestre que aún no están adjudicadas ni desiertas' }
  };
  var ORDEN31 = ['conf', 'obs', 'env', 'gen', 'regen', 'resp', 'listo', 'pend'];
  /** Situación del reporte de una UT/OCT: horas del último guardado (r) y del último Word (w), invitaciones AF por culminar (pend). */
  function sitR31(x) {
    var sg = x.sgd || [], u = sg[sg.length - 1];
    if (u) return u[2] === 'conf' ? 'conf' : u[2] === 'obs' ? 'obs' : 'env';
    if (x.w && x.r && x.r > x.w) return 'regen';
    if (x.w) return 'gen';
    if (x.pend && x.pend.length) return 'pend';
    return x.r ? 'resp' : 'listo';
  }

  // ---- filtros por encabezado de la tabla del reporte, como en una hoja de cálculo
  var ICO_F31 = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path d="M2 3h12l-4.6 5.4V13l-2.8 1.4V8.4z" fill="currentColor"/></svg>';
  function listaY31(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1]; }
  var COL31 = [
    { k: 'ut', t: 'UT/OCT', f: 'UT/OCT', o: 'filas', v: function (y) { return [y.u.n]; } },
    { k: 'sect', t: 'Sectorista', f: 'sectorista', v: function (y) { return [y.u.s || 'Sin sectorista']; } },
    { k: 'sit', t: 'Situación', f: 'situación', o: ORDEN31, v: function (y) { return [y.s]; }, txt: function (v) { return SIT31[v] ? SIT31[v].t : v; } },
    { k: 'af', t: 'Invitaciones AF', f: 'invitaciones AF', n: true, o: 'num', tip: 'Invitaciones directas a la agricultura familiar del semestre', v: function (y) { return [String(y.x.af || 0)]; } },
    { k: 'pend', t: 'Por culminar', f: 'invitaciones por culminar', v: function (y) {
      var p = y.x.pend || [], e = [];
      if (!p.length) return [y.x.af ? 'Ninguna' : 'Sin invitaciones AF registradas'];
      p.forEach(function (q) { var s = 'Invitaciones ' + String(q[2] || 'sin estado').toLowerCase(); if (e.indexOf(s) < 0) e.push(s); });
      return e;
    } },
    { k: 'r', t: 'Respuestas guardadas', f: 'respuestas guardadas', o: 'fecha', v: function (y) { return [y.x.r ? L.fecha(y.x.r.slice(0, 10)) : 'Sin respuestas']; } },
    { k: 'w', t: 'Word generado', f: 'Word generado', o: 'fecha', v: function (y) { return [y.x.w ? L.fecha(y.x.w.slice(0, 10)) : 'No generado']; } },
    // v2.3.1: documento con el que la UT/OCT remitió el reporte a la UTAI, según el SGD (el más reciente; los anteriores debajo)
    { k: 'sgd', t: 'Remisión a la UTAI (SGD)', f: 'remisión a la UTAI', o: ['Remitido', 'Remitido más de una vez', 'Sin dato del SGD'], tip: 'Documento con el que la UT/OCT remitió el reporte a la UTAI, con la fecha y hora de registro en el SGD',
      v: function (y) { var n = (y.x.sgd || []).length; return [!n ? 'Sin dato del SGD' : n > 1 ? 'Remitido más de una vez' : 'Remitido']; } }
  ];
  function celdaSgd31(x) {
    var a = x.sgd || [];
    if (!a.length) return '<span class="muted">Sin dato del SGD</span>';
    var u = a[a.length - 1], dt = function (d) { return d[1] ? L.fechaHora(d[1]) : 'sin fecha'; };
    var rv = function (d) { return d[2] === 'obs' ? ' (observado)' : d[2] === 'conf' ? ' (conforme)' : ''; };
    return esc(u[0]) + '<br><span class="muted">' + esc(dt(u)) + '</span>' +
      a.slice(0, -1).reverse().map(function (d) { return '<br><span class="muted">Antes: ' + esc(d[0]) + ' · ' + esc(dt(d)) + esc(rv(d)) + '</span>'; }).join('');
  }
  // listado de proveedores (pestaña Proveedores adjudicados): mismas listas por encabezado que el reporte de la Ley 31071, con claves «lp_»
  var vacia = function (v) { return v === '' ? '(Vacías)' : v; };
  var COLLP = [
    { k: 'lp_ut', t: 'Unidad Territorial', f: 'Unidad Territorial', v: function (y) { return [y.utn]; } },
    { k: 'lp_nom', t: 'Nombre o razón social del proveedor', f: 'nombre o razón social', v: function (y) { return [y.nom]; } },
    { k: 'lp_ruc', t: 'N° DNI / RUC', f: 'N° DNI / RUC', v: function (y) { return [y.ruc]; }, txt: vacia },
    { k: 'lp_np', t: 'N° CG alimentos no perecibles', f: 'N° de CG de alimentos no perecibles', n: true, o: 'num', v: function (y) { return [y.np ? String(y.np) : '']; }, txt: vacia },
    { k: 'lp_p', t: 'N° CG alimentos perecibles', f: 'N° de CG de alimentos perecibles', n: true, o: 'num', v: function (y) { return [y.pe ? String(y.pe) : '']; }, txt: vacia }
  ];
  function esLP(k) { return /^lp_/.test(k); }
  function col31(k) { return COL31.concat(COLLP).filter(function (c) { return c.k === k; })[0]; }
  function pasaLP(y, excepto) {
    return COLLP.every(function (c) { var sel = S.f31[c.k]; return !sel || c.k === excepto || c.v(y).some(function (v) { return sel.indexOf(v) >= 0; }); });
  }
  /** ¿La fila pasa los filtros por encabezado? Sin contar el de la columna «excepto». Una fila pasa si alguno de sus valores está marcado. */
  function pasaF31(y, excepto) {
    return COL31.every(function (c) { var sel = S.f31[c.k]; return !sel || c.k === excepto || c.v(y).some(function (v) { return sel.indexOf(v) >= 0; }); });
  }
  function ordenValores31(c, vals) {
    if (c.o === 'filas') return vals;
    var a = vals.slice();
    if (Array.isArray(c.o)) return a.sort(function (x, y) { return c.o.indexOf(x) - c.o.indexOf(y); });
    if (c.o === 'num') return a.sort(function (x, y) { return x === '' ? -1 : y === '' ? 1 : Number(x) - Number(y); });
    if (c.o === 'fecha') {   // primero «Sin respuestas» / «No generado», luego las fechas de la más antigua a la más reciente
      var cl = function (v) { var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v); return m ? m[3] + m[2] + m[1] : ''; };
      return a.sort(function (x, y) { var p = cl(x), q = cl(y); return p === q ? 0 : !p ? -1 : !q ? 1 : p < q ? -1 : 1; });
    }
    return a.sort(function (x, y) { return x.localeCompare(y, 'es'); });
  }
  function th31(c) {
    var act = !!S.f31[c.k], et31 = 'Filtrar por ' + c.f;
    return '<th' + (c.n ? ' class="n"' : '') + (c.tip ? ' title="' + esc(c.tip) + '"' : '') + '><span class="thc">' + esc(c.t) +
      '<button type="button" class="thf' + (act ? ' act' : '') + '" data-f31="' + c.k + '" aria-haspopup="dialog" aria-expanded="' + (abierto31() === c.k ? 'true' : 'false') + '" aria-label="' + esc(et31 + (act ? ' (filtro activo)' : '')) + '" title="' + esc(et31) + '">' + ICO_F31 + '</button></span></th>';
  }
  // PNG de la tabla "Situación por UT/OCT" tal como se ve (filtros incluidos), dibujada en un canvas
  function descargarPNG31() {
    var tb = document.querySelector('.tb31'); if (!tb) return;
    var info = S._png31 || {}, F = 'Arial, Helvetica, sans-serif', E = 2, PAD = 16;
    var ANCHO = [170, 160, 165, 78, 270, 120, 120, 260];
    var cab = COL31.map(function (c) { return c.t; });
    var filas = Array.prototype.slice.call(tb.querySelectorAll('tbody tr')).map(function (tr) {
      return Array.prototype.slice.call(tr.cells).map(function (td) {
        var tag = td.querySelector('.tag'), st = tag ? getComputedStyle(tag) : null;
        return { t: (td.innerText || '').replace(/\u00a0/g, ' ').trim(), tag: tag ? { bg: st.backgroundColor, fg: st.color } : null, span: td.colSpan || 1 };
      });
    });
    var cv = document.createElement('canvas'), cx = cv.getContext('2d');
    function partir(txt, w, font) {
      cx.font = font; var out = [];
      String(txt).split('\n').forEach(function (par) {
        var pal = par.split(/\s+/), lin = '';
        pal.forEach(function (p) { var pr = lin ? lin + ' ' + p : p; if (cx.measureText(pr).width > w && lin) { out.push(lin); lin = p; } else lin = pr; });
        out.push(lin);
      });
      return out;
    }
    var W = ANCHO.reduce(function (a, b) { return a + b; }, 0) + PAD * 2, LH = 15, FN = '12px ' + F, FB = 'bold 12px ' + F;
    var tit = 'Situación por UT/OCT · Reporte semestral de la Ley N° 31071' + (info.sem ? ' · ' + info.sem : '');
    var sub = (info.ambito || '') + ' · ' + num(info.n || filas.length) + (info.n !== info.de ? ' de ' + num(info.de) : '') + ' UT/OCT' + (info.filtros && info.filtros.length ? ' · filtrada por ' + listaY31(info.filtros) : '');
    var subL = partir(sub, W - PAD * 2, '12px ' + F);
    var hCab = Math.max.apply(null, cab.map(function (t, i) { return partir(t, ANCHO[i] - 12, FB).length; })) * LH + 12;
    var alt = filas.map(function (f) {
      if (f.length === 1) return LH + 12;
      return Math.max.apply(null, f.map(function (c, i) { return partir(c.t, ANCHO[i] - 12, c.tag ? 'bold 11.5px ' + F : FN).length; })) * LH + 12;
    });
    var top = PAD + 26 + subL.length * 16 + 10;
    var H = top + hCab + alt.reduce(function (a, b) { return a + b; }, 0) + 40;
    cv.width = W * E; cv.height = H * E; cx.scale(E, E);
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H); cx.textBaseline = 'top';
    cx.fillStyle = '#1a1a1a'; cx.font = 'bold 16px ' + F; cx.fillText(tit, PAD, PAD);
    cx.fillStyle = '#555'; cx.font = '12px ' + F; subL.forEach(function (l, i) { cx.fillText(l, PAD, PAD + 26 + i * 16); });
    var y = top;
    cx.fillStyle = '#F3F4F6'; cx.fillRect(PAD, y, W - PAD * 2, hCab);
    var x = PAD; cx.fillStyle = '#1a1a1a';
    cab.forEach(function (t, i) { partir(t, ANCHO[i] - 12, FB).forEach(function (l, k) { cx.font = FB; cx.fillText(l, x + 6, y + 6 + k * LH); }); x += ANCHO[i]; });
    y += hCab;
    filas.forEach(function (f, r) {
      cx.strokeStyle = '#E5E7EB'; cx.beginPath(); cx.moveTo(PAD, y); cx.lineTo(W - PAD, y); cx.stroke();
      var x = PAD;
      f.forEach(function (c, i) {
        var w = f.length === 1 ? W - PAD * 2 : ANCHO[i];
        if (c.tag) {
          cx.font = 'bold 11.5px ' + F; var ls = partir(c.t, w - 12, cx.font), tw = Math.max.apply(null, ls.map(function (l) { return cx.measureText(l).width; }));
          cx.fillStyle = c.tag.bg; cx.fillRect(x + 4, y + 4, tw + 6, ls.length * LH + 4);
          cx.fillStyle = c.tag.fg; ls.forEach(function (l, k) { cx.fillText(l, x + 7, y + 6 + k * LH); });
        } else {
          cx.fillStyle = '#1a1a1a'; partir(c.t, w - 12, FN).forEach(function (l, k) { cx.font = FN; cx.fillText(l, x + 6, y + 6 + k * LH); });
        }
        x += w;
      });
      y += alt[r];
    });
    cx.strokeStyle = '#E5E7EB'; cx.beginPath(); cx.moveTo(PAD, y); cx.lineTo(W - PAD, y); cx.stroke();
    cx.fillStyle = '#777'; cx.font = '11px ' + F;
    var ahora = L.hoyLima ? L.fecha(L.hoyLima()) + (L.horaLima ? ' ' + L.horaLima() : '') : '';
    cx.fillText('Fuente: herramienta Convocatorias de alimentos 2027 y SGD (remisiones). Imagen generada el ' + ahora + '.', PAD, y + 12);
    cv.toBlob(function (b) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(b);
      a.download = 'situacion-reporte-31071' + (info.sem ? '-' + String(info.sem).replace(/[^\w-]+/g, '-') : '') + '.png';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }, 'image/png');
  }
  function abierto31() { var p = document.getElementById('f31pop'); return p ? p.getAttribute('data-col') : ''; }
  function cerrarF31(volver) {
    var p = document.getElementById('f31pop'); if (!p) return;
    var k = p.getAttribute('data-col'); p.remove();
    document.removeEventListener('mousedown', fueraF31, true); window.removeEventListener('scroll', scrollF31, true); window.removeEventListener('resize', posF31);
    var b = document.querySelector('[data-f31="' + k + '"]'); if (b) { b.setAttribute('aria-expanded', 'false'); if (volver) b.focus(); }
    if (volver) S._foco31 = k;   // si la tabla se vuelve a dibujar, el foco regresa al embudo nuevo
  }
  /** Coloca la lista debajo de su embudo (o encima, si no cabe) sin salirse de la pantalla; si el embudo ya no se ve, la cierra. */
  function posF31() {
    var p = document.getElementById('f31pop'); if (!p) return;
    var b = document.querySelector('[data-f31="' + p.getAttribute('data-col') + '"]');
    if (!b || !b.offsetParent) { cerrarF31(); return; }
    var r = b.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
    var top = r.bottom + 4; if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 4);
    p.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px'; p.style.top = top + 'px';
  }
  function fueraF31(ev) { var p = document.getElementById('f31pop'); if (p && !p.contains(ev.target) && !(ev.target.closest && ev.target.closest('[data-f31]'))) cerrarF31(); }
  function scrollF31(ev) { var p = document.getElementById('f31pop'); if (p && !(ev.target.nodeType === 1 && p.contains(ev.target))) posF31(); }
  /** Abre (o cierra, si ya está abierta) la lista de valores de una columna para marcar los que se muestran. */
  function abrirF31(k, btn) {
    var abierto = document.getElementById('f31pop');
    if (abierto && abierto.getAttribute('data-col') === k) { cerrarF31(true); return; }
    cerrarF31();
    var c = col31(k); if (!c) return;
    var filas = esLP(k) ? (S._baseLP || []).filter(function (y) { return pasaLP(y, k); }) : (S._base31 || []).filter(function (y) { return pasaF31(y, k); }), cuenta = {}, vals = [];
    filas.forEach(function (y) { c.v(y).forEach(function (v) { if (!(v in cuenta)) { cuenta[v] = 0; vals.push(v); } cuenta[v]++; }); });
    (S.f31[k] || []).forEach(function (v) { if (!(v in cuenta)) { cuenta[v] = 0; vals.push(v); } });
    vals = ordenValores31(c, vals);
    var sel = S.f31[k] || null, txt = c.txt || function (v) { return v; };
    var p = document.createElement('div');
    p.id = 'f31pop'; p.className = 'f31pop'; p.setAttribute('role', 'dialog'); p.setAttribute('data-col', k); p.setAttribute('aria-label', 'Filtrar por ' + c.f);
    p.innerHTML = '<div class="f31cab">Filtrar por ' + esc(c.f) + '</div>' +
      (vals.length > 8 ? '<input type="search" class="f31q" placeholder="Buscar" aria-label="Buscar entre los valores">' : '') +
      '<label class="f31op f31todo"><input type="checkbox" data-todo> <span>Seleccionar todo</span></label>' +
      '<div class="f31lista">' + vals.map(function (v) {
        return '<label class="f31op" data-txt="' + esc(L.norm(txt(v))) + '"><input type="checkbox" value="' + esc(v) + '"' + (!sel || sel.indexOf(v) >= 0 ? ' checked' : '') + '> <span>' + esc(txt(v)) + '</span><span class="muted tn">' + num(cuenta[v]) + '</span></label>';
      }).join('') + '</div>' +
      '<div class="f31pie"><button type="button" class="f31b" data-quitar31' + (sel ? '' : ' disabled') + '>Quitar filtro</button><button type="button" class="btn" data-aplicar31>Aplicar</button></div>';
    document.body.appendChild(p);
    var cajas = function () { return Array.prototype.slice.call(p.querySelectorAll('.f31lista input')); };
    var visibles = function () { return cajas().filter(function (i) { return !i.closest('label').hidden; }); };
    var todo = p.querySelector('[data-todo]'), aplicar = p.querySelector('[data-aplicar31]'), qq = p.querySelector('.f31q');
    var estado = function () {
      var v = visibles(), n = v.filter(function (i) { return i.checked; }).length;
      todo.checked = v.length > 0 && n === v.length; todo.indeterminate = n > 0 && n < v.length;
      aplicar.disabled = !cajas().some(function (i) { return i.checked; });
    };
    p.addEventListener('change', function (ev) { if (ev.target === todo) visibles().forEach(function (i) { i.checked = todo.checked; }); estado(); });
    if (qq) qq.addEventListener('input', function () { var q = L.norm(qq.value); cajas().forEach(function (i) { var l = i.closest('label'); l.hidden = !!q && l.getAttribute('data-txt').indexOf(q) < 0; }); estado(); });
    p.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-quitar31]')) { delete S.f31[k]; cerrarF31(true); programar(); return; }
      if (ev.target.closest('[data-aplicar31]')) {
        var marc = cajas().filter(function (i) { return i.checked; }).map(function (i) { return i.value; });
        if (!marc.length) return;
        if (marc.length === vals.length) delete S.f31[k]; else S.f31[k] = marc;
        cerrarF31(true); programar();
      }
    });
    p.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.stopPropagation(); cerrarF31(true); }
      else if (ev.key === 'Enter' && ev.target.matches('input')) { ev.preventDefault(); aplicar.click(); }
    });
    posF31();
    btn.setAttribute('aria-expanded', 'true');
    estado();
    // en el celular no se enfoca la búsqueda, para no abrir el teclado
    var fino = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    ((fino && qq) || p.querySelector('.f31lista input') || todo).focus({ preventScroll: true });
    document.addEventListener('mousedown', fueraF31, true); window.addEventListener('scroll', scrollF31, true); window.addEventListener('resize', posF31);
  }

  function vistaR31() {
    var r = S.r31;
    if (!r) return '<div class="card"><h2>Reporte semestral de la Ley N° 31071</h2>' + vacio(S.r31Listo ? 'La herramienta aún no publica la situación del reporte. Aparecerá en la próxima revisión completa (cada hora) o cuando una UT/OCT guarde o genere su reporte.' : 'Cargando la situación del reporte…') + '</div>';
    var hoy = L.hoyLima(), f = S.f, q = L.norm(f.q);
    var base = (S.meta ? S.meta.uts : []).filter(function (u) { return (!f.ut || u.c === f.ut) && (!f.sect || u.s === f.sect) && (!q || L.norm(u.n + ' ' + u.c).indexOf(q) >= 0); })
      .map(function (u) { var x = (r.uts || {})[u.c] || { af: 0, pend: [], r: '', w: '' }; return { u: u, x: x, s: sitR31(x) }; });
    S._base31 = base;
    // las cifras respetan los filtros por encabezado, salvo el de situación (que es el que marcan)
    var baseSit = base.filter(function (y) { return pasaF31(y, 'sit'); });
    var cnt = {}; ORDEN31.forEach(function (k) { cnt[k] = 0; }); baseSit.forEach(function (y) { cnt[y.s]++; });
    var sel = base.filter(function (y) { return pasaF31(y); });
    var sitSel = S.f31.sit && S.f31.sit.length === 1 ? S.f31.sit[0] : '';
    var activos = COL31.filter(function (c) { return S.f31[c.k]; }).map(function (c) { return c.f; });
    var ambito = f.ut ? utNombre(f.ut) : f.sect ? 'UT/OCT de ' + f.sect : 'todas las UT/OCT';
    if (q) ambito += ' · búsqueda “' + f.q + '”';
    var dias = r.plazo ? L.diasEntre(hoy, r.plazo) : null;
    var plazoTxt = !r.plazo ? '' : L.fecha(r.plazo) + (dias > 1 ? ' (faltan ' + num(dias) + ' días)' : dias === 1 ? ' (falta 1 día)' : dias === 0 ? ' (vence hoy)' : ' (venció hace ' + num(-dias) + (dias === -1 ? ' día)' : ' días)'));
    var h = '<div class="card"><div class="cab"><h2>Reporte semestral de la Ley N° 31071 · ' + esc(r.semTxt || r.sem || '') + '</h2><span class="nota">' + esc(ambito) + '</span></div>' +
      '<p class="nota">Reporte de las acciones para implementar la Ley N° 31071, Ley de Compras Estatales de Alimentos de Origen en la Agricultura Familiar, que cada UT/OCT genera en la herramienta de convocatorias como un reporte consolidado. ' +
      (r.mm ? 'Lo requirió el Memorando Múltiple N° ' + esc(r.mm) + (r.mmF ? ', del ' + L.fecha(r.mmF) : '') + '. ' : '') +
      (plazoTxt ? 'Plazo de remisión a la UTAI: <b>' + esc(plazoTxt) + '</b>. ' : '') +
      'Se emite cuando todas las invitaciones directas a la agricultura familiar del semestre están culminadas (adjudicadas o desiertas). El tablero muestra lo registrado en la herramienta y, en la última columna, el documento con el que cada UT/OCT remitió el reporte a la UTAI según el SGD.</p>' +
      (r.hab === false ? '<p class="nota"><span class="tag warn">Generación no habilitada</span> La UTAI aún no habilita la generación del Word por las UT/OCT.</p>' : '') + '</div>';
    h += '<div class="kpis">' + kpi(num(baseSit.length), 'UT/OCT', 'data-sit=""', S.f31.sit ? '' : ' activo') +
      ORDEN31.map(function (k) { return kpi(num(cnt[k]), SIT31[k].k, 'data-sit="' + k + '"', sitSel === k ? ' activo' : ''); }).join('') + '</div>';
    S._png31 = { sem: r.semTxt || r.sem || '', ambito: ambito, n: sel.length, de: base.length, filtros: activos.slice() };
    h += '<div class="card"><div class="cab"><h2>Situación por UT/OCT</h2><span class="nota">' + num(sel.length) + (sel.length === base.length ? '' : ' de ' + num(base.length)) + ' UT/OCT' +
      (activos.length ? ' · filtrada por ' + esc(listaY31(activos)) + ' · <button class="lnk" data-f31clear>Quitar filtros de la tabla</button>' : '') + '</span>' +
      '<span class="der"><button class="btn" id="png31" title="Descarga una imagen PNG de la tabla tal como se ve, con los filtros aplicados">Descargar PNG</button></span></div>';
    h += '<div class="scroll"><table class="tb tb31"><thead><tr>' + COL31.map(th31).join('') + '</tr></thead><tbody>' +
      (sel.length ? '' : '<tr><td colspan="' + COL31.length + '" class="muted">Ninguna UT/OCT de ' + esc(ambito) + ' cumple estos filtros.</td></tr>') +
      sel.map(function (y) {
        var x = y.x, st = SIT31[y.s];
        // por estado: «ZONA I/APU, ZONA II/APU y ZONA III/APU (en elaboración)»
        var grupos = [], porEst = {};
        (x.pend || []).forEach(function (p) { var e = String(p[2] || '').toLowerCase(); if (!porEst[e]) { porEst[e] = []; grupos.push(e); } porEst[e].push(p); });
        var pend = grupos.length ? grupos.map(function (e) {
          return listaY31(porEst[e].map(function (p) { return S.P.has(p[0]) ? '<button class="lnk" data-abrir="' + esc(p[0]) + '">' + esc(p[1]) + '</button>' : esc(p[1]); })) + ' <span class="muted">(' + esc(e) + ')</span>';
        }).join('; ') : '<span class="muted">' + (x.af ? 'Ninguna' : 'Sin invitaciones AF registradas') + '</span>';
        return '<tr><td><button class="lnk" data-ut="' + esc(y.u.c) + '">' + esc(y.u.n) + '</button></td><td>' + esc(y.u.s) + '</td>' +
          '<td><span class="tag ' + st.c + '" data-tip="' + et(st.d) + '">' + esc(st.t) + '</span></td><td class="n">' + num(x.af || 0) + '</td><td class="sm">' + pend + '</td>' +
          '<td class="sm">' + (x.r ? esc(L.fechaHora(x.r)) : '<span class="muted">Sin respuestas</span>') + '</td>' +
          '<td class="sm">' + (x.w ? esc(L.fechaHora(x.w)) : '<span class="muted">No generado</span>') + '</td><td class="sm">' + celdaSgd31(x) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="nota" style="margin-top:10px">La situación toma primero la remisión a la UTAI: “Enviado a la UTAI (en revisión)” (también cuando subsana una observación), “Observado por la UTAI” o “Conforme (UTAI)”, según la última remisión registrada. “Generar de nuevo”: la UT/OCT guardó respuestas después de generar el Word, por lo que ese Word no las incluye. En la remisión a la UTAI se muestra el documento más reciente y, debajo, los anteriores (por ejemplo, una subsanación); “Sin dato del SGD” indica que su remisión aún no se ha cargado en el tablero, no que no la haya enviado. Las invitaciones AF son las directas a la agricultura familiar del semestre que no son de prueba ni están canceladas. Use el embudo de cada encabezado para filtrar la tabla. Haga clic en una UT/OCT para ver sus procesos.</p></div>';
    return h;
  }

  // ==================================================================== DETALLE DE UN PROCESO
  function abrir(id) { S.abierto = id; pintarModal(); var m = $('#modal'); m.hidden = false; document.body.classList.add('con-modal'); setTimeout(function () { var c = $('#modal .cerrar'); if (c) c.focus(); }, 0); if (!S.preciosPedidos && H.pedirPrecios) { S.preciosPedidos = true; H.pedirPrecios(); } }
  function cerrar() { S.abierto = null; $('#modal').hidden = true; document.body.classList.remove('con-modal'); }
  function pintarModal() {
    var m = $('#modal .caja'); if (!m || !S.abierto) return;
    var p0 = S.P.get(S.abierto), y = m.scrollTop;
    if (!p0) { m.innerHTML = '<button class="cerrar" aria-label="Cerrar">×</button>' + vacio('Este proceso ya no está en el tablero (se eliminó o se marcó como proceso de prueba).'); return; }
    var hoy = L.hoyLima(), p = Object.assign({}, p0, { e: L.estadoHoy(p0, hoy), acto: L.actoHoy(p0, hoy), sect: sectoristaDe(p0.ut) });
    var h = '<button class="cerrar" aria-label="Cerrar">×</button><div class="m-cab"><div class="eyebrow">' + esc(p.utn) + ' · ' + esc(L.MODALIDAD[p.mod] || p.mod) + '</div><h2>' + esc(p.zona) + ' <span class="muted">' + esc(String(p.conv).toLowerCase()) + '</span>' + tagReg(p) + '</h2>' +
      '<div class="m-est">' + badgeEst(p.e) + ' <span class="muted">' + esc(p.acto.texto) + '</span></div>' +
      '<div class="m-dat"><span>Especialista: <b>' + esc(p.esp || 'sin dato') + '</b></span><span>Sectorista: <b>' + esc(p.sect || '') + '</b></span><span title="' + esc(L.fechaHora(p.act)) + '">Actualizado ' + esc(L.haceCuanto(p.act)) + '</span></div>' +
      (p.estM ? '<div class="m-nota">Motivo del estado: ' + esc(p.estM) + '</div>' : '') + '</div>';
    // pasos
    h += '<section><h3>Avance del registro: ' + p.pasosOk + ' de 12 pasos completos</h3><div class="pasos">' + L.etapas(p.mod).map(function (e) {
      return '<div class="etapa"><div class="et-t">' + esc(e.n + ' ' + e.t) + '</div><ol>' + e.pasos.map(function (s) {
        var x = (p.pasos || {})[s.k] || [0, 0], vig = p.paso === s.k && !L.FINALES.test(p.e);
        var cls = x[0] ? 'ok' : vig ? 'vig' : x[1] ? 'dat' : 'pen', ico = x[0] ? '✓' : vig ? '●' : x[1] ? '' : '○';
        var txt = x[0] ? 'Completo' : vig ? 'Paso vigente' : x[1] ? 'Con registro, incompleto' : 'Pendiente';
        return '<li class="' + cls + '"><span class="pi" aria-hidden="true">' + ico + '</span><span class="ptx"><span class="pn">' + esc(s.n) + '</span> ' + esc(s.t) + '</span><span class="pe">' + txt + '</span>' +
          (vig && p.pend ? '<div class="t3">Falta: ' + esc(p.pend) + '</div>' : '') + '</li>';
      }).join('') + '</ol></div>';
    }).join('') + '</div></section>';
    // cronograma
    var n = L.actos(p.mod);
    h += '<section><h3>Cronograma (Anexo ' + (p.mod === 'AF' ? '3-B' : '3-A') + ')' + (p.reprog ? ' <span class="tag info">Reprogramado</span>' : '') + '</h3>' +
      (p.reprog && p.reprogM ? '<p class="m-nota">Motivo de la reprogramación: ' + esc(p.reprogM) + (p.reprogF ? ' (' + esc(L.fecha(p.reprogF)) + ')' : '') + '</p>' : '') +
      ((p.actos || []).length ? '<table class="tb"><thead><tr><th>Acto</th><th>Desde</th><th>Hasta</th><th>A la fecha</th></tr></thead><tbody>' + p.actos.map(function (a, i) {
        var e = a[1] < hoy ? 'Realizado' : a[0] <= hoy ? 'En curso' : 'Por realizar';
        return '<tr class="' + (e === 'En curso' ? 'cur' : '') + '"><td>' + esc(n[i]) + '</td><td>' + L.fecha(a[0]) + '</td><td>' + L.fecha(a[1]) + '</td><td>' + e + '</td></tr>';
      }).join('') + '</tbody></table>' : '<p class="muted">Aún no tiene cronograma registrado.</p>') + '</section>';
    // ámbito
    h += '<section><h3>Ámbito y paquetes</h3><div class="m-amb"><span><b>' + num(p.ncg) + '</b> CG</span><span><b>' + num(p.nsa) + '</b> SA</span><span><b>' + num(p.nin) + '</b> niñas y niños</span><span><b>' + num(p.nali) + '</b> alimentos</span><span><b>' + num(p.npos) + '</b> propuestas</span></div>' +
      (p.prov ? '<p><span class="muted">Provincias:</span> ' + esc(p.prov) + '</p>' : '') + (p.dist ? '<p><span class="muted">Distritos:</span> ' + esc(p.dist) + '</p>' : '') +
      ((p.paqs || []).length ? '<ul class="paqs">' + p.paqs.map(function (q) { return '<li><b>' + esc(q.c) + '</b> ' + esc(q.n) + (p.resPaq && p.resPaq[q.c] ? ' · ' + resultadoTxt({ resPaq: (function () { var o = {}; o[q.c] = p.resPaq[q.c]; return o; })() }) : '') +
        (p.resPaq && p.resPaq[q.c] === 'desierto' && p.md && p.md[q.c] ? '<div class="md"><b>Motivo del desierto:</b> ' + esc(p.md[q.c]) + '</div>' : '') + '</li>'; }).join('') + '</ul>' : '') + '</section>';
    // resultados
    if ((p.res || []).length) {
      var g = {}; p.res.forEach(function (r) { (g[r.p] = g[r.p] || []).push(r); });
      h += '<section><h3>Postores y resultados</h3>' + Object.keys(g).map(function (k) {
        var af = p.mod === 'AF';
        var adj = {}; ganadores(p, k).forEach(function (x) { if (x.k) adj[x.nom] = x.k; });
        return '<h4>' + esc(k) + ' <span class="muted">' + esc(g[k][0].np || '') + '</span></h4><div class="scroll"><table class="tb"><thead><tr>' + (af ? '' : '<th class="n">Orden</th>') + '<th>Postor</th><th>RUC</th>' + (af ? '' : '<th class="n">Precio final ofertado</th>') +
          '<th>Resultado</th>' + (af ? '<th class="n">Alimentos adjudicados</th>' : '<th>Suscribe el acta</th>') + '</tr></thead><tbody>' + g[k].slice().sort(function (a, b) { return (a.o || 99) - (b.o || 99) || (adj[b.nom] || 0) - (adj[a.nom] || 0) || a.n - b.n; }).map(function (r) {
            return '<tr class="' + (r.s || (af && adj[r.nom]) ? 'cur' : '') + '">' + (af ? '' : '<td class="n">' + (r.o === null ? '' : num(r.o)) + '</td>') + '<td>' + esc(r.nom) + '</td><td class="tn">' + esc(r.ruc) + '</td>' + (af ? '' : '<td class="n">' + L.soles(r.pf) + '</td>') +
              '<td>' + esc(r.r) + '</td>' + (af ? '<td class="n">' + (adj[r.nom] ? num(adj[r.nom]) : '<span class="muted">-</span>') + '</td>' : '<td>' + (r.s ? '✓ Sí' : '') + '</td>') + '</tr>';
          }).join('') + '</tbody></table></div>';
      }).join('') + '</section>';
    }
    // precios
    var pr = S.PR.get(p.id);
    if (p.nAdj) {
      h += '<section><h3>Precios adjudicados (' + num(p.nAdj) + ' alimentos)</h3>' + (!pr ? '<p class="muted">' + (S.preciosListos ? 'Sin precios publicados.' : 'Cargando…') + '</p>' :
        '<div class="scroll"><table class="tb"><thead><tr><th>Paq.</th><th>Alimento en la convocatoria</th><th>Equivalencia en la herramienta</th><th>Presentación</th><th>Proveedor</th><th class="n">Precio</th></tr></thead><tbody>' +
        pr.f.map(function (f) { return '<tr><td>' + esc(f[0]) + '</td><td>' + esc(f[1]) + '</td><td class="sm">' + esc(f[2]) + '</td><td>' + esc(f[3]) + ' ' + esc(f[4]) + ' ' + esc(f[5]) + '</td><td class="sm">' + esc(f[7]) + '</td><td class="n">' + L.soles(f[6]) + '</td></tr>'; }).join('') +
        '</tbody></table></div>') + '</section>';
    }
    h += '<p class="m-pie muted">ID del proceso: ' + esc(p.id) + ' · versión ' + num(p.ver) + ' · creado ' + esc(L.fechaHora(p.cre)) + '</p>';
    m.innerHTML = h; m.scrollTop = y;
  }

  // ==================================================================== pintar
  var pend = 0;
  function programar() { if (pend) return; pend = requestAnimationFrame(function () { pend = 0; pintar(); }); }
  function pintar() {
    if (!S.listo || !S.meta) return;
    var arr = todos();
    var html = S.vista === 'res' ? vistaResumen(arr) : S.vista === 'pro' ? vistaProcesos(arr) : S.vista === 'cro' ? vistaCronograma(arr) : S.vista === 'pre' ? vistaPrecios(arr) : S.vista === 'prv' ? vistaProveedores(arr) : S.vista === 'r31' ? vistaR31() : vistaActividad(arr);
    var cont = $(VISTAS[S.vista][0]), foco = document.activeElement && document.activeElement.id;
    cont.innerHTML = html;
    var o = $('#orden'); if (o) o.value = S.orden;
    if (foco === 'qPre') { var q = $('#qPre'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    if (foco === 'qPrv') { var q2 = $('#qPrv'); q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length); }
    if (S._foco31) { var bf = document.querySelector('[data-f31="' + S._foco31 + '"]'); S._foco31 = ''; if (bf) bf.focus({ preventScroll: true }); }
    if (abierto31()) posF31();   // la tabla se volvió a dibujar con la lista de un filtro abierta
    if (S.abierto) pintarModal();
    pintarChips();
    var e = $('#hFiltro'); if (e) e.textContent = filtroActivoTxt();
    // las filas recién actualizadas pierden el resaltado después de unos segundos
    if (S.recientes.size) setTimeout(function () { var t = Date.now(), cambio = false; S.recientes.forEach(function (v, k) { if (t - v >= 8000) { S.recientes.delete(k); cambio = true; } }); if (cambio) programar(); }, 8200);
  }
  function pintarVivo() {
    var u = S.vivo[0];
    conexion(u ? 'En vivo · último registro ' + esc(L.haceCuanto(u.t)) + ': ' + esc(u.ut) : 'En vivo: se actualiza solo con cada registro', 'ok');
  }
  function pintarChips() {
    var c = $('#chips'), f = S.f, t = [];
    if (f.est) t.push(['est', 'Estado: ' + (NOMBRE_EST[f.est] || f.est)]);
    if (f.paso) t.push(['paso', 'Paso: ' + L.PASO_CORTO[f.paso]]);
    if (f.acto) t.push(['acto', 'Acto de hoy: ' + actoTxt(f.acto)]);
    c.innerHTML = t.map(function (x) { return '<button class="fchip" data-quitar="' + x[0] + '">' + esc(x[1]) + ' <span aria-hidden="true">×</span><span class="sr">Quitar filtro</span></button>'; }).join('');
    c.hidden = !t.length;
    var hay = f.ut || f.sect || f.mod || f.est || f.q || f.paso || f.acto;
    $('#limpiar').disabled = !hay;
  }
  function opcionesFiltros() {
    if (!S.meta) return;
    var sects = []; S.meta.uts.forEach(function (u) { if (u.s && sects.indexOf(u.s) < 0) sects.push(u.s); });
    sects.sort(function (a, b) { return a.localeCompare(b, 'es'); });
    var fs = $('#fSect'); fs.innerHTML = '<option value="">Todos</option>' + sects.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join(''); fs.value = S.f.sect;
    var fu = $('#fUT'), lista = S.meta.uts.filter(function (u) { return !S.f.sect || u.s === S.f.sect; }).slice().sort(function (a, b) { return a.n.localeCompare(b.n, 'es'); });
    fu.innerHTML = '<option value="">Todas</option>' + lista.map(function (u) { return '<option value="' + esc(u.c) + '">' + esc(u.n) + '</option>'; }).join('');
    if (S.f.ut && !lista.some(function (u) { return u.c === S.f.ut; })) S.f.ut = '';
    fu.value = S.f.ut; $('#fMod').value = S.f.mod; $('#fQ').value = S.f.q;
  }
  function guardarFiltros() { try { localStorage.setItem('conv2027_f', JSON.stringify(S.f)); } catch (e) { } }

  // ==================================================================== interacción
  function cambiarVista(v, sinHash) {
    if (!VISTAS[v]) v = 'res';
    S.vista = v;
    cerrarF31();
    Object.keys(VISTAS).forEach(function (k) { $(VISTAS[k][0]).hidden = k !== v; var t = $('[data-vista="' + k + '"]'); t.setAttribute('aria-selected', k === v ? 'true' : 'false'); t.classList.toggle('on', k === v); });
    if (!sinHash) try { history.replaceState(null, '', '#' + VISTAS[v][1]); } catch (e) { }
    programar();
  }
  function vistaDeHash() { var h = (location.hash || '').slice(1); var k = Object.keys(VISTAS).find(function (x) { return VISTAS[x][1] === h; }); return k || 'res'; }
  function aviso(html) {
    var t = $('#toast'); t.innerHTML = '<span class="pv nuevo"></span><span>' + html + '</span>'; t.hidden = false; t.classList.remove('sale'); void t.offsetWidth; t.classList.add('entra');
    clearTimeout(aviso._t); aviso._t = setTimeout(function () { t.classList.add('sale'); setTimeout(function () { t.hidden = true; }, 400); }, 6000);
  }

  function iniciar(acciones) {
    H = acciones || {};
    try { var g = JSON.parse(localStorage.getItem('conv2027_f') || 'null'); if (g) Object.keys(S.f).forEach(function (k) { if (typeof g[k] === 'string') S.f[k] = g[k]; }); } catch (e) { }
    try { if (localStorage.getItem('conv2027_agagr') === 'acto') S.agAgr = 'acto'; } catch (e) { }
    $$('[data-vista]').forEach(function (b) { b.onclick = function () { cambiarVista(b.getAttribute('data-vista')); window.scrollTo({ top: 0 }); }; });
    $('#fUT').onchange = function () { S.f.ut = this.value; guardarFiltros(); programar(); };
    $('#fSect').onchange = function () { S.f.sect = this.value; opcionesFiltros(); guardarFiltros(); programar(); };
    $('#fMod').onchange = function () { S.f.mod = this.value; guardarFiltros(); programar(); };
    var tq = 0; $('#fQ').oninput = function () { var v = this.value; clearTimeout(tq); tq = setTimeout(function () { S.f.q = v.trim(); guardarFiltros(); programar(); }, 200); };
    $('#limpiar').onclick = function () { S.f = { ut: '', sect: '', mod: '', est: '', q: '', paso: '', acto: '' }; S.f31 = {}; cerrarF31(); opcionesFiltros(); guardarFiltros(); programar(); };
    $('#btnSalir').onclick = function () { if (H.salir) H.salir(); };
    // delegación de clics
    // últimos registros: se recuerda qué UT/OCT plegó el usuario (el evento toggle no burbujea: se escucha en captura)
    document.addEventListener('toggle', function (ev) {
      var d = ev.target; if (!d || !d.matches) return;
      if (d.matches('details[data-actut]')) { if (d.open) S.actCerradas.delete(d.getAttribute('data-actut')); else S.actCerradas.add(d.getAttribute('data-actut')); }
      if (d.matches('details[data-actg]')) { if (d.open) S.actAbiertos.add(d.getAttribute('data-actg')); else S.actAbiertos.delete(d.getAttribute('data-actg')); }
    }, true);
    document.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-abrir],[data-est],[data-paso],[data-acto],[data-ut],[data-quitar],[data-ali],[data-prv],[data-agagr],[data-utag],[data-sit],[data-f31],[data-f31clear],[data-flpclear],#csv,#csvPrv,#csvLP,#png31,.cerrar,#modal');
      if (!t) return;
      if (t.id === 'modal') { if (ev.target === t) cerrar(); return; }
      if (t.classList.contains('cerrar')) { cerrar(); return; }
      if (t.id === 'csv') { descargarCSV(); return; }
      if (t.id === 'csvPrv') { descargarCSVProveedores(); return; }
      if (t.id === 'csvLP') { descargarCSVListado(); return; }
      if (t.id === 'png31') { descargarPNG31(); return; }
      if (t.hasAttribute('data-abrir')) { abrir(t.getAttribute('data-abrir')); return; }
      if (t.hasAttribute('data-sit')) {   // cifra del reporte: equivale al filtro de la columna Situación
        var sv = t.getAttribute('data-sit');
        if (!sv || (S.f31.sit && S.f31.sit.length === 1 && S.f31.sit[0] === sv)) delete S.f31.sit; else S.f31.sit = [sv];
        cerrarF31(); programar(); return;
      }
      if (t.hasAttribute('data-f31')) { abrirF31(t.getAttribute('data-f31'), t); return; }
      if (t.hasAttribute('data-f31clear')) { Object.keys(S.f31).forEach(function (k) { if (!esLP(k)) delete S.f31[k]; }); cerrarF31(); programar(); return; }
      if (t.hasAttribute('data-flpclear')) { Object.keys(S.f31).forEach(function (k) { if (esLP(k)) delete S.f31[k]; }); cerrarF31(); programar(); return; }
      if (t.hasAttribute('data-utag')) { var cu = t.getAttribute('data-utag'); S.f.ut = S.f.ut === cu ? '' : cu; opcionesFiltros(); guardarFiltros(); programar(); window.scrollTo({ top: 0 }); return; }
      if (t.hasAttribute('data-agagr')) { S.agAgr = t.getAttribute('data-agagr') === 'acto' ? 'acto' : 'ut'; try { localStorage.setItem('conv2027_agagr', S.agAgr); } catch (e) { } programar(); return; }
      if (t.hasAttribute('data-quitar')) { S.f[t.getAttribute('data-quitar')] = ''; guardarFiltros(); programar(); return; }
      if (t.hasAttribute('data-ut')) { S.f.ut = t.getAttribute('data-ut'); opcionesFiltros(); guardarFiltros(); cambiarVista('pro'); window.scrollTo({ top: 0 }); return; }
      if (t.hasAttribute('data-ali')) { var k = t.getAttribute('data-ali'); S.abiertoPre[k] = !S.abiertoPre[k]; programar(); return; }
      if (t.hasAttribute('data-prv')) { var kv = t.getAttribute('data-prv'); S.abiertoPrv[kv] = !S.abiertoPrv[kv]; programar(); return; }
      if (t.hasAttribute('data-paso')) { var p = t.getAttribute('data-paso'); S.f.paso = S.f.paso === p ? '' : p; if (S.f.paso) { S.f.est = ''; S.f.acto = ''; } guardarFiltros(); if (S.f.paso) cambiarVista('pro'); else programar(); return; }
      if (t.hasAttribute('data-acto')) { var ak = t.getAttribute('data-acto'); S.f.acto = S.f.acto === ak ? '' : ak; if (S.f.acto) { S.f.est = ''; S.f.paso = ''; } guardarFiltros(); if (S.f.acto) { cambiarVista('cro'); window.scrollTo({ top: 0 }); } else programar(); return; }
      if (t.hasAttribute('data-est')) { var e = t.getAttribute('data-est'); S.f.est = S.f.est === e ? '' : e; if (e) { S.f.paso = ''; S.f.acto = ''; } guardarFiltros(); programar(); }
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && S.abierto) { cerrar(); return; }
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('tr[data-abrir],div[data-abrir],tr[data-ali],tr[data-prv]')) { ev.preventDefault(); ev.target.click(); }
    });
    document.addEventListener('change', function (ev) {
      if (ev.target.id === 'orden') { S.orden = ev.target.value; programar(); }
      if (ev.target.id === 'diasAg') { S.diasAg = Number(ev.target.value) || 14; programar(); }
    });
    document.addEventListener('input', function (ev) { if (ev.target.id === 'qPre') { S.qPre = ev.target.value; programar(); }
      if (ev.target.id === 'qPrv') { S.qPrv = ev.target.value; programar(); } });
    // tooltip
    var tip = $('#tip');
    var mostrar = function (el, x, y) { tip.innerHTML = el.getAttribute('data-tip'); tip.hidden = false; var r = tip.getBoundingClientRect(), W = window.innerWidth;
      var left = Math.min(W - r.width - 8, Math.max(8, x + 14)), top = y + 16 + r.height > window.innerHeight ? y - r.height - 12 : y + 16; tip.style.left = left + 'px'; tip.style.top = top + 'px'; };
    document.addEventListener('pointermove', function (ev) { var el = ev.target.closest && ev.target.closest('[data-tip]'); if (el) mostrar(el, ev.clientX, ev.clientY); else tip.hidden = true; });
    document.addEventListener('focusin', function (ev) { var el = ev.target.closest && ev.target.closest('[data-tip]'); if (el) { var r = el.getBoundingClientRect(); mostrar(el, r.left + r.width / 2, r.bottom); } else tip.hidden = true; });
    window.addEventListener('scroll', function () { tip.hidden = true; }, { passive: true });
    // la hora relativa y el estado a la fecha se refrescan cada minuto
    setInterval(function () { pintarVivo(); programar(); }, 60000);
    cambiarVista(vistaDeHash(), true);
    opcionesFiltros();
  }

  window.Tablero = { iniciar: iniciar, setMeta: setMeta, setProceso: setProceso, setPrecios: setPrecios, preciosListos: preciosListos, setVivo: setVivo, setVivoUT: setVivoUT, setEstado: setEstado, setR31: setR31, listo: listo, conexion: conexion, abrir: abrir };
})();
