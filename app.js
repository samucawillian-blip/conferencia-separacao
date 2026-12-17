"use strict";
/* Conferência de Separação v2
   - câmera fora de iframe (hospedagem própria), leitor ZXing local, funciona offline
   - código de fábrica (EAN) × SKU do pedido: o app aprende o vínculo
   - trava em tela cheia que sobrevive a recarregar a página
   - conferir sem bipar exige motivo e aparece na prova
   - duas fotos tiradas na hora (aberta e fechada), com carimbo de data/hora/pedido
   - histórico de provas no aparelho (IndexedDB) */

(function () {
  /* ================= utilitários ================= */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function normCod(c) { return String(c || "").trim().toUpperCase().replace(/^\*+|\*+$/g, "").replace(/\s+/g, ""); }
  function normNome(n) { return String(n || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function dataHora(d, comSeg) {
    d = new Date(d);
    var o = { hour: "2-digit", minute: "2-digit" };
    if (comSeg) o.second = "2-digit";
    return d.toLocaleDateString("pt-BR") + " às " + d.toLocaleTimeString("pt-BR", o);
  }
  function lsGet(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  /* ================= som e vibração ================= */
  var audioCtx = null;
  function garantirAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch (e) {}
  }
  function bipe(freq, dur, delay, tipo) {
    if (!audioCtx) return;
    try {
      var t = audioCtx.currentTime + (delay || 0);
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = tipo || "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(.2, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
      o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + dur + .02);
    } catch (e) {}
  }
  function somCerto() { garantirAudio(); bipe(1320, .12, 0); bipe(1760, .16, .1); }
  function somErro() { garantirAudio(); bipe(220, .32, 0, "square"); bipe(185, .36, .14, "square"); }
  function somPergunta() { garantirAudio(); bipe(880, .14, 0); bipe(660, .18, .14); }
  function vibrar(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

  /* ================= mapa código de barras → item ================= */
  /* mapa[codigoDeBarras] = { sku, nome } */
  var mapa = lsGet("cs.mapa", {});
  /* produtos conhecidos do treino (não ficam salvos no mapa do usuário) */
  var CATALOGO_TREINO = {
    "CAM-PRETA-M": { sku: "CAM-PRETA-M", nome: "Camiseta Preta M" },
    "CAM-AZUL-G": { sku: "CAM-AZUL-G", nome: "Camiseta Azul G" },
    "MEIA-BRANCA": { sku: "MEIA-BRANCA", nome: "Meia Branca (par)" }
  };
  function salvarMapa() { lsSet("cs.mapa", mapa); }

  /* ================= estado da conferência ================= */
  var state = null;
  function novoEstado() {
    return {
      id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      pedido: "", quem: "", itens: [], travado: null, erros: [], historico: [],
      inicio: null, fim: null, exemplo: false, etapa: 1
    };
  }
  state = novoEstado();
  var fotos = { aberta: null, fechada: null }; /* dataURL carimbada; não vai pro localStorage */

  function persistir() {
    if (state && state.itens.length && state.etapa >= 2 && state.etapa <= 3) lsSet("cs.andamento", state);
    else lsSet("cs.andamento", null);
  }

  var EXEMPLO = {
    pedido: "Pedido #1042 (treino)",
    itens: [
      { codigo: "CAM-PRETA-M", nome: "Camiseta Preta M", qtd: 1 },
      { codigo: "MEIA-BRANCA", nome: "Meia Branca (par)", qtd: 1 }
    ]
  };

  /* ================= navegação ================= */
  var secaoAtual = "conferir";
  function irSecao(s) {
    if (state.travado) return;
    secaoAtual = s;
    $("fluxo").classList.toggle("hidden", s !== "conferir");
    $("view-historico").classList.toggle("hidden", s !== "historico");
    $("view-codigos").classList.toggle("hidden", s !== "codigos");
    ["conferir", "historico", "codigos"].forEach(function (n) { $("nav-" + n).classList.toggle("on", n === s); });
    if (s !== "conferir") { pararCamera(); soltarTela(); }
    else if (state.etapa === 2) manterTela();
    if (s === "historico") abrirHistorico();
    if (s === "codigos") abrirCodigos();
    window.scrollTo(0, 0);
  }
  $("nav-conferir").addEventListener("click", function () { irSecao("conferir"); });
  $("nav-historico").addEventListener("click", function () { irSecao("historico"); });
  $("nav-codigos").addEventListener("click", function () { irSecao("codigos"); });

  function irEtapa(n) {
    state.etapa = n;
    ["view-setup", "view-check", "view-photo", "view-proof"].forEach(function (id, i) {
      $(id).classList.toggle("hidden", i !== n - 1);
    });
    document.body.classList.toggle("compacto", n === 2 || n === 3);
    for (var i = 1; i <= 4; i++) $("step" + i).className = "step" + (i === n ? " on" : (i < n ? " done" : ""));
    if (n !== 2) { pararCamera(); soltarTela(); } else manterTela();
    persistir();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* tela acesa durante a conferência */
  var wakeLock = null;
  function manterTela() {
    try { if (navigator.wakeLock && !wakeLock) navigator.wakeLock.request("screen").then(function (w) { wakeLock = w; w.addEventListener("release", function () { wakeLock = null; }); }).catch(function () {}); } catch (e) {}
  }
  function soltarTela() { try { if (wakeLock) wakeLock.release(); } catch (e) {} wakeLock = null; }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && state.etapa === 2 && secaoAtual === "conferir") manterTela();
  });

  /* ================= leitura do pedido ================= */
  function parseItens(texto) {
    var itens = [], erros = [];
    String(texto || "").split(/\r?\n/).forEach(function (bruta, idx) {
      var linha = bruta.trim();
      if (!linha) return;
      var sep = linha.indexOf(";") >= 0 ? ";" : (linha.indexOf("\t") >= 0 ? "\t" : (linha.indexOf(",") >= 0 ? "," : null));
      var partes = sep ? linha.split(sep).map(function (p) { return p.trim().replace(/^"|"$/g, ""); }).filter(function (p) { return p !== ""; }) : [linha];
      var junto = normNome(linha);
      if ((junto.indexOf("quantidade") >= 0 || junto.indexOf("qtd") >= 0) && (junto.indexOf("sku") >= 0 || junto.indexOf("codigo") >= 0 || junto.indexOf("nome") >= 0 || junto.indexOf("produto") >= 0)) return;
      var codigo = "", nome = "", qtd = 1;
      if (partes.length >= 3) {
        codigo = partes[0];
        nome = partes.slice(1, -1).join(", ");
        qtd = parseInt(partes[partes.length - 1].replace(/[^\d]/g, ""), 10);
        if (isNaN(qtd)) { nome = partes.slice(1).join(", "); qtd = 1; }
      } else if (partes.length === 2) {
        if (/^\d+$/.test(partes[1].replace(/\s/g, "")) && partes[1].replace(/\s/g, "").length <= 4) { nome = partes[0]; qtd = parseInt(partes[1], 10); }
        else { codigo = partes[0]; nome = partes[1]; }
      } else {
        var m = linha.match(/^(\d+)\s*[xX]\s+(.+)$/);
        if (m) { qtd = parseInt(m[1], 10); nome = m[2].trim(); } else nome = linha;
      }
      if (!nome) { erros.push("Linha " + (idx + 1) + ": falta o nome do produto."); return; }
      if (isNaN(qtd) || qtd < 1) qtd = 1;
      if (qtd > 999) qtd = 999;
      itens.push({ codigo: normCod(codigo), nome: nome, qtd: qtd });
    });
    var mp = {}, ordem = [];
    itens.forEach(function (it) {
      var k = it.codigo ? "C:" + it.codigo : "N:" + normNome(it.nome);
      if (mp[k]) mp[k].qtd = Math.min(999, mp[k].qtd + it.qtd); else { mp[k] = it; ordem.push(it); }
    });
    return { itens: ordem, erros: erros };
  }

  function comecarConferencia(pedido, quem, lista, exemplo) {
    state = novoEstado();
    state.pedido = pedido || "Pedido sem número";
    state.quem = quem || "";
    state.itens = lista.map(function (it) {
      return { codigo: it.codigo || "", nome: it.nome, qtd: it.qtd, conferidos: 0, bipados: 0, digitados: 0, vinculados: 0, testes: 0, manuais: [] };
    });
    state.inicio = Date.now();
    state.exemplo = !!exemplo;
    fotos = { aberta: null, fechada: null };
    limparFotosUI();
    esconderFeedback();
    renderCheck();
    irEtapa(2);
  }

  $("btn-exemplo").addEventListener("click", function () {
    garantirAudio();
    $("in-pedido").value = EXEMPLO.pedido;
    $("in-itens").value = EXEMPLO.itens.map(function (i) { return i.codigo + "; " + i.nome + "; " + i.qtd; }).join("\n");
    $("erro-setup").classList.add("hidden");
    comecarConferencia(EXEMPLO.pedido, $("in-quem").value.trim(), EXEMPLO.itens, true);
  });
  $("btn-comecar").addEventListener("click", function () {
    garantirAudio();
    var r = parseItens($("in-itens").value), caixa = $("erro-setup");
    var msg = !r.itens.length ? "Cole pelo menos um item do pedido, ou toque em “Treinar com pedido de exemplo”." : r.erros.join(" ");
    if (msg) { caixa.textContent = msg; caixa.classList.remove("hidden"); return; }
    caixa.classList.add("hidden");
    lsSet("cs.quem", $("in-quem").value.trim());
    comecarConferencia($("in-pedido").value.trim(), $("in-quem").value.trim(), r.itens, false);
  });
  $("in-csv").addEventListener("change", function (ev) {
    var f = ev.target.files && ev.target.files[0];
    if (!f) return;
    var leitor = new FileReader();
    leitor.onload = function () {
      $("in-itens").value = String(leitor.result || "");
      if (!$("in-pedido").value.trim()) $("in-pedido").value = f.name.replace(/\.[^.]+$/, "");
      $("erro-setup").classList.add("hidden");
    };
    leitor.readAsText(f);
    ev.target.value = "";
  });

  /* ================= conferência ================= */
  function totalQtd() { return state.itens.reduce(function (s, i) { return s + i.qtd; }, 0); }
  function totalConf() { return state.itens.reduce(function (s, i) { return s + i.conferidos; }, 0); }
  function tudoConferido() { return state.itens.length > 0 && state.itens.every(function (i) { return i.conferidos >= i.qtd; }); }
  function proximoIdx() { for (var i = 0; i < state.itens.length; i++) if (state.itens[i].conferidos < state.itens[i].qtd) return i; return -1; }
  function semBipagem(it) { return it.digitados + it.manuais.length + it.testes; }
  function totalSemBipagem() { return state.itens.reduce(function (s, i) { return s + semBipagem(i); }, 0); }

  function contar(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function badgesItem(it) {
    var b = [];
    if (it.bipados) b.push('<span class="badge bipado">✓ Bipado' + (it.bipados > 1 ? " ×" + it.bipados : "") + "</span>");
    if (it.vinculados) b.push('<span class="badge manual">Código vinculado agora' + (it.vinculados > 1 ? " ×" + it.vinculados : "") + "</span>");
    if (it.digitados) b.push('<span class="badge manual">Digitado' + (it.digitados > 1 ? " ×" + it.digitados : "") + "</span>");
    it.manuais.forEach(function (m) { b.push('<span class="badge manual">⚠ Sem bipar: ' + esc(m) + "</span>"); });
    if (it.testes) b.push('<span class="badge manual">Simulação' + (it.testes > 1 ? " ×" + it.testes : "") + "</span>");
    return b.length ? '<div class="badges">' + b.join("") + "</div>" : "";
  }

  function renderCheck() {
    $("check-pedido").textContent = state.pedido;
    $("check-quem").textContent = state.quem ? "Conferindo: " + state.quem : "";
    $("flag-treino").classList.toggle("hidden", !state.exemplo);
    var tot = totalQtd(), conf = totalConf(), pi = proximoIdx();
    $("progresso-fill").style.width = (tot ? Math.round(conf / tot * 100) : 0) + "%";
    $("progresso-txt").innerHTML = conf + " de " + tot + " conferido" + (tot === 1 ? "" : "s") +
      (pi >= 0 ? " <span>· próximo: " + esc(state.itens[pi].nome) + "</span>" : " <span>· tudo conferido ✓</span>");
    $("btn-desfazer").disabled = !state.historico.length;
    $("simulacao").classList.toggle("hidden", !state.exemplo);

    $("lista-itens").innerHTML = state.itens.map(function (it, idx) {
      var feito = it.conferidos >= it.qtd, ehProx = idx === pi;
      return '<div class="item' + (feito ? " feito" : ehProx ? " proximo" : "") + '"><div class="topo">' +
        '<div class="bola">' + (feito ? "✓" : idx + 1) + "</div>" +
        '<div style="min-width:0"><div class="nome">' + esc(it.nome) + "</div>" +
        '<div class="cod">' + (it.codigo ? esc(it.codigo) : "sem código") + "</div>" +
        (ehProx ? '<div class="badges"><span class="badge proximo-tag">Bipe este agora</span></div>' : "") +
        badgesItem(it) + "</div>" +
        '<div class="qtd"><div class="n">' + it.conferidos + "/" + it.qtd + '</div><div class="falta">' + (feito ? "completo ✓" : "falta " + (it.qtd - it.conferidos)) + "</div></div></div>" +
        (!feito ? '<button class="btn fantasma btn-manual" type="button" data-manual="' + idx + '">Não deu pra bipar? Confirmar com motivo</button>' : "") +
        "</div>";
    }).join("");

    var btnFoto = $("btn-foto"), motivo = $("motivo-foto");
    if (!tudoConferido()) {
      btnFoto.disabled = true;
      var f = tot - conf;
      motivo.textContent = "Falta conferir " + contar(f, "unidade", "unidades") + " pra liberar as fotos.";
    } else {
      btnFoto.disabled = false;
      motivo.textContent = "Tudo certo. Agora as fotos da caixa.";
    }
    $("sticky-bar").classList.toggle("ativa", tudoConferido());
    renderTrava();
    persistir();
  }
  $("lista-itens").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-manual]");
    if (b) abrirManual(parseInt(b.getAttribute("data-manual"), 10));
  });

  function mostrarFeedback(tipo, titulo, detalheHtml) {
    var fb = $("feedback");
    fb.className = tipo;
    fb.innerHTML = '<div class="titulo">' + titulo + '</div><div class="detalhe">' + detalheHtml + "</div>";
    var vf = $("video-feedback");
    vf.className = "video-feedback " + tipo;
    vf.textContent = titulo;
  }
  function esconderFeedback() {
    $("feedback").className = "hidden"; $("feedback").innerHTML = "";
    $("video-feedback").className = "video-feedback hidden";
  }

  /* ---------- trava ---------- */
  var cameraAntesDaTrava = false;
  function travar(tipo, cod, nome, extra) {
    if (state.travado) return;
    state.travado = { tipo: tipo, codigo: cod, nome: nome || "", extra: extra || "" };
    state.erros.push({ tipo: tipo, codigo: cod, nome: nome || "", quando: Date.now() });
    cameraAntesDaTrava = cameraLigada;
    pararCamera();
    somErro();
    vibrar([160, 70, 260]);
    renderCheck();
  }
  function renderTrava() {
    var t = state.travado, el = $("trava");
    document.body.classList.toggle("locked", !!t);
    if (!t) { el.classList.add("hidden"); return; }
    $("trava-t").textContent = t.tipo === "quantidade" ? "✕ Unidade a mais" : "✕ Item errado";
    $("trava-bipou").textContent = (t.nome || t.codigo) + (t.nome && t.codigo ? " (" + t.codigo + ")" : "") + (t.extra ? " · " + t.extra : "");
    var falt = state.itens.filter(function (i) { return i.conferidos < i.qtd; });
    $("trava-espera").innerHTML = falt.length ? falt.map(function (i) {
      return "<div>• " + esc(i.nome) + (i.codigo ? " (" + esc(i.codigo) + ")" : "") + " · falta " + (i.qtd - i.conferidos) + "</div>";
    }).join("") : "Todos os itens já estão completos: esse é sobra.";
    el.classList.remove("hidden");
    $("btn-tirei").focus();
  }
  $("btn-tirei").addEventListener("click", function () {
    garantirAudio();
    state.travado = null;
    mostrarFeedback("ok", "✓ Liberado", "Item fora da caixa. Continue bipando os itens do pedido.");
    renderCheck();
    if (cameraAntesDaTrava) ligarCamera();
  });

  /* ---------- registrar ---------- */
  /* fonte: camera | digitado | vinculado | manual | teste */
  function registrarCerto(idx, fonte, motivo) {
    if (state.travado) return;
    var it = state.itens[idx];
    it.conferidos++;
    if (fonte === "camera") it.bipados++;
    else if (fonte === "digitado") it.digitados++;
    else if (fonte === "vinculado") it.vinculados++;
    else if (fonte === "manual") it.manuais.push(motivo || "sem motivo");
    else if (fonte === "teste") it.testes++;
    state.historico.push({ idx: idx, fonte: fonte });
    somCerto(); vibrar(60);
    var pi = proximoIdx();
    var como = { camera: "Bipado ✓", digitado: "Digitado", vinculado: "Código vinculado ✓", manual: "Sem bipar (" + esc(motivo) + ")", teste: "Simulação" }[fonte];
    var maisUm = it.conferidos < it.qtd && fonte === "camera" ? '<br><span style="color:var(--muted)">Tire da frente da câmera e bipe a próxima unidade.</span>' : "";
    mostrarFeedback("ok", "✓ Certo", esc(it.nome) + " · " + it.conferidos + " de " + it.qtd + " · " + como + maisUm +
      (pi >= 0 ? (maisUm ? "" : '<br><span style="color:var(--muted)">Próximo: ' + esc(state.itens[pi].nome) + "</span>") : "<br><b>Tudo conferido.</b> Agora as fotos da caixa."));
    renderCheck();
  }

  function itemDoPedido(cod) {
    for (var i = 0; i < state.itens.length; i++) if (state.itens[i].codigo && state.itens[i].codigo === cod) return i;
    var m = mapa[cod] || (state.exemplo ? CATALOGO_TREINO[cod] : null);
    if (!m) return -2; /* desconhecido */
    for (var j = 0; j < state.itens.length; j++) {
      var it = state.itens[j];
      if (m.sku && it.codigo && it.codigo === normCod(m.sku)) return j;
      if ((!m.sku || !it.codigo) && normNome(it.nome) === normNome(m.nome)) return j;
    }
    return -1; /* conhecido, mas não é deste pedido */
  }
  function nomeConhecido(cod) {
    var m = mapa[cod] || CATALOGO_TREINO[cod];
    return m ? m.nome : "";
  }

  function conferirCodigo(bruto, fonte) {
    if (state.travado || modalAberto) return;
    var cod = normCod(bruto);
    if (!cod) return;
    var idx = itemDoPedido(cod);
    if (idx === -2) { abrirVinculo(cod, fonte); return; }
    if (idx === -1) { travar("errado", cod, nomeConhecido(cod), "não está neste pedido"); return; }
    var it = state.itens[idx];
    if (it.conferidos >= it.qtd) { travar("quantidade", cod, it.nome, "o pedido pede " + it.qtd + " e já está completo"); return; }
    registrarCerto(idx, fonte);
  }

  $("btn-codigo").addEventListener("click", function () {
    garantirAudio();
    var v = $("in-codigo").value;
    if (!v.trim()) { $("in-codigo").focus(); return; }
    conferirCodigo(v, "digitado");
    $("in-codigo").value = "";
  });
  $("in-codigo").addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); $("btn-codigo").click(); } });
  document.querySelectorAll("[data-simula]").forEach(function (btn) {
    btn.addEventListener("click", function () { garantirAudio(); conferirCodigo(btn.getAttribute("data-simula"), "teste"); });
  });
  $("btn-desfazer").addEventListener("click", function () {
    if (state.travado) return;
    var u = state.historico.pop();
    if (!u) return;
    var it = state.itens[u.idx];
    it.conferidos = Math.max(0, it.conferidos - 1);
    if (u.fonte === "camera") it.bipados--; else if (u.fonte === "digitado") it.digitados--;
    else if (u.fonte === "vinculado") it.vinculados--; else if (u.fonte === "manual") it.manuais.pop(); else if (u.fonte === "teste") it.testes--;
    mostrarFeedback("ok", "↩ Desfeito", esc(it.nome) + " voltou pra " + it.conferidos + " de " + it.qtd + ".");
    renderCheck();
  });

  /* ---------- modal: código novo ---------- */
  var modalAberto = false, vinculoPend = null;
  function abrirVinculo(cod, fonte) {
    var pend = state.itens.map(function (it, i) { return { it: it, i: i }; }).filter(function (x) { return x.it.conferidos < x.it.qtd; });
    if (!pend.length) { travar("quantidade", cod, "", "todos os itens já estão completos"); return; }
    vinculoPend = { cod: cod, fonte: fonte };
    modalAberto = true;
    somPergunta(); vibrar([60, 60, 60]);
    $("mv-codigo").textContent = cod;
    $("mv-opcoes").innerHTML = pend.map(function (x) {
      return '<button type="button" class="opcao" data-vinc="' + x.i + '"><span>' + esc(x.it.nome) +
        "<small>" + (x.it.codigo ? esc(x.it.codigo) + " · " : "") + "falta " + (x.it.qtd - x.it.conferidos) + "</small></span></button>";
    }).join("");
    $("modal-vinculo").classList.remove("hidden");
  }
  function fecharVinculo() { modalAberto = false; vinculoPend = null; $("modal-vinculo").classList.add("hidden"); }
  $("mv-opcoes").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-vinc]");
    if (!b || !vinculoPend) return;
    var idx = parseInt(b.getAttribute("data-vinc"), 10), it = state.itens[idx], p = vinculoPend;
    mapa[p.cod] = { sku: it.codigo, nome: it.nome };
    salvarMapa();
    fecharVinculo();
    registrarCerto(idx, p.fonte === "teste" ? "teste" : "vinculado");
  });
  $("mv-nenhum").addEventListener("click", function () {
    var p = vinculoPend;
    fecharVinculo();
    if (p) travar("errado", p.cod, "", "produto fora do pedido");
  });

  /* ---------- modal: confirmar sem bipar ---------- */
  var MOTIVOS = ["Produto sem etiqueta", "Etiqueta rasgada ou ilegível", "Câmera não lê este código"];
  var manualIdx = -1, manualMotivo = "";
  function abrirManual(idx) {
    if (state.travado) return;
    var it = state.itens[idx];
    if (!it || it.conferidos >= it.qtd) return;
    garantirAudio();
    manualIdx = idx; manualMotivo = "";
    modalAberto = true;
    $("mm-item").innerHTML = "<b>" + esc(it.nome) + "</b> · 1 unidade. Confira com os olhos que é o produto certo antes de confirmar.";
    $("mm-motivos").innerHTML = MOTIVOS.map(function (m, i) { return '<button type="button" class="opcao" data-mot="' + i + '">' + esc(m) + "</button>"; }).join("");
    $("mm-ok").disabled = true;
    $("modal-manual").classList.remove("hidden");
  }
  function fecharManual() { modalAberto = false; manualIdx = -1; $("modal-manual").classList.add("hidden"); }
  $("mm-motivos").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-mot]");
    if (!b) return;
    manualMotivo = MOTIVOS[parseInt(b.getAttribute("data-mot"), 10)];
    document.querySelectorAll("#mm-motivos .opcao").forEach(function (o) { o.classList.toggle("sel", o === b); });
    $("mm-ok").disabled = false;
  });
  $("mm-cancelar").addEventListener("click", fecharManual);
  $("mm-ok").addEventListener("click", function () {
    var idx = manualIdx, mot = manualMotivo;
    fecharManual();
    if (idx >= 0 && mot) registrarCerto(idx, "manual", mot);
  });

  /* ================= câmera ================= */
  var cameraLigada = false, streamAtual = null, detector = null, timer = null, leitorZXing = null;
  var ultimoCod = "", ultimoVisto = 0;
  function codigoDaCamera(cod) {
    var agora = Date.now(), n = normCod(cod);
    if (n === ultimoCod && agora - ultimoVisto < 1300) { ultimoVisto = agora; return; }
    ultimoCod = n; ultimoVisto = agora;
    conferirCodigo(n, "camera");
  }
  function statusCamera(msg) { var el = $("camera-status"); el.textContent = msg || ""; el.classList.toggle("hidden", !msg); }
  function pararCamera() {
    cameraLigada = false;
    if (timer) clearTimeout(timer); timer = null;
    if (leitorZXing) { try { leitorZXing.reset(); } catch (e) {} leitorZXing = null; }
    if (streamAtual) { streamAtual.getTracks().forEach(function (t) { t.stop(); }); streamAtual = null; }
    var v = $("video"); if (v) v.srcObject = null;
    $("video-box").classList.add("hidden");
    $("btn-camera").textContent = "📷 Bipar com a câmera";
    statusCamera("");
  }
  var MSG_LIGADA = "Câmera ligada. Certo fica verde; errado trava a tela em vermelho. Pra 2 unidades iguais, tire da frente da câmera entre uma e outra.";
  async function ligarCamera() {
    if (state.travado || cameraLigada) return;
    garantirAudio();
    var video = $("video");
    $("btn-camera").textContent = "⏹ Parar câmera";
    $("video-box").classList.remove("hidden");
    statusCamera("Abrindo a câmera…");
    ultimoCod = ""; ultimoVisto = 0;
    var constraints = { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false };
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("sem-camera");
      var usarNativo = false;
      if ("BarcodeDetector" in window) {
        try {
          var sup = await window.BarcodeDetector.getSupportedFormats();
          var fmts = ["code_39", "code_128", "ean_13", "ean_8", "upc_a", "upc_e", "qr_code", "itf", "codabar"].filter(function (f) { return sup.indexOf(f) >= 0; });
          if (fmts.length) { detector = new window.BarcodeDetector({ formats: fmts }); usarNativo = true; }
        } catch (e) { usarNativo = false; }
      }
      if (usarNativo) {
        streamAtual = await navigator.mediaDevices.getUserMedia(constraints);
        video.srcObject = streamAtual;
        await video.play();
        cameraLigada = true;
        statusCamera(MSG_LIGADA);
        var loop = async function () {
          if (!cameraLigada) return;
          try {
            if (!modalAberto && video.readyState >= 2) {
              var achados = await detector.detect(video);
              if (achados && achados.length && achados[0].rawValue) codigoDaCamera(achados[0].rawValue);
            }
          } catch (e) {}
          if (cameraLigada) timer = setTimeout(loop, 120);
        };
        loop();
      } else if (window.ZXing && window.ZXing.BrowserMultiFormatReader) {
        leitorZXing = new window.ZXing.BrowserMultiFormatReader(null, 150);
        cameraLigada = true;
        await leitorZXing.decodeFromConstraints(constraints, video, function (res) {
          if (res && cameraLigada && !modalAberto) codigoDaCamera(res.getText());
        });
        statusCamera(MSG_LIGADA);
      } else throw new Error("sem-leitor");
    } catch (err) {
      pararCamera();
      var nome = err && err.name;
      statusCamera(err && err.message === "sem-leitor" ? "Este navegador não lê código de barras. Use Chrome (Android) ou Safari (iPhone) atualizados, ou digite o código abaixo." :
        nome === "NotAllowedError" ? "A câmera foi bloqueada. Libere a câmera pra este site nas configurações do navegador e toque de novo." :
        "Não consegui abrir a câmera. Feche outros apps que usam a câmera e tente de novo, ou digite o código abaixo.");
      $("det-digitar").open = true;
    }
  }
  $("btn-camera").addEventListener("click", function () { if (cameraLigada) pararCamera(); else ligarCamera(); });

  /* ================= fotos ================= */
  var FOTO_MAX_IDADE = 5 * 60 * 1000;
  function limparFotosUI() {
    ["aberta", "fechada"].forEach(function (k) {
      $("prev-" + k).classList.add("hidden"); $("prev-" + k).removeAttribute("src");
      $("slot-" + k).classList.remove("ok"); $("erro-" + k).classList.add("hidden");
    });
    atualizarBotaoProva();
  }
  function atualizarBotaoProva() {
    var falta = !fotos.aberta ? "Falta a foto da caixa aberta." : !fotos.fechada ? "Falta a foto da caixa fechada." : "";
    $("btn-prova").disabled = !!falta;
    $("motivo-prova").textContent = falta || "Fotos guardadas. Pode fechar o pedido.";
  }
  function receberFoto(tipo, file) {
    if (!file) return;
    var erro = $("erro-" + tipo);
    erro.classList.add("hidden");
    var idade = file.lastModified ? Date.now() - file.lastModified : 0;
    if (idade > FOTO_MAX_IDADE) {
      erro.textContent = "Essa foto é de " + dataHora(file.lastModified) + ". A prova só aceita foto tirada agora: toque de novo e use a câmera.";
      erro.classList.remove("hidden");
      return;
    }
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var max = 1280, e = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      var c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * e); c.height = Math.round(img.naturalHeight * e);
      var x = c.getContext("2d");
      x.drawImage(img, 0, 0, c.width, c.height);
      /* carimbo */
      var faixa = Math.max(44, Math.round(c.width * 0.07)), fs = Math.round(faixa * 0.42);
      x.fillStyle = "rgba(21,25,27,.82)"; x.fillRect(0, c.height - faixa, c.width, faixa);
      x.fillStyle = "#f2c200"; x.font = "800 " + fs + "px Arial";
      var rot = tipo === "aberta" ? "CAIXA ABERTA" : "CAIXA FECHADA";
      x.fillText(rot, 12, c.height - faixa / 2 + fs * 0.36);
      var w = x.measureText(rot).width;
      x.fillStyle = "#fff"; x.font = "600 " + fs + "px Arial";
      var txt = " · " + state.pedido + " · " + dataHora(Date.now(), true);
      while (x.measureText(txt).width > c.width - w - 24 && txt.length > 10) txt = txt.slice(0, -2);
      x.fillText(txt, 12 + w, c.height - faixa / 2 + fs * 0.36);
      fotos[tipo] = c.toDataURL("image/jpeg", 0.82);
      URL.revokeObjectURL(url);
      $("prev-" + tipo).src = fotos[tipo];
      $("prev-" + tipo).classList.remove("hidden");
      $("slot-" + tipo).classList.add("ok");
      atualizarBotaoProva();
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      erro.textContent = "Não consegui ler essa foto. Tente de novo.";
      erro.classList.remove("hidden");
    };
    img.src = url;
  }
  ["aberta", "fechada"].forEach(function (k) {
    $("in-foto-" + k).addEventListener("change", function (ev) { receberFoto(k, ev.target.files && ev.target.files[0]); ev.target.value = ""; });
  });
  $("btn-foto").addEventListener("click", function () {
    if (state.travado || !tudoConferido()) return;
    $("in-quem-2").value = state.quem || lsGet("cs.quem", "");
    atualizarBotaoProva();
    irEtapa(3);
  });
  $("btn-voltar-check").addEventListener("click", function () { renderCheck(); irEtapa(2); });

  /* ================= prova ================= */
  function metodosItem(it) {
    var m = [];
    if (it.bipados) m.push("bipado" + (it.bipados > 1 ? " ×" + it.bipados : ""));
    if (it.vinculados) m.push("código vinculado na hora" + (it.vinculados > 1 ? " ×" + it.vinculados : ""));
    if (it.digitados) m.push("digitado" + (it.digitados > 1 ? " ×" + it.digitados : ""));
    it.manuais.forEach(function (x) { m.push("sem bipar: " + x.toLowerCase()); });
    if (it.testes) m.push("simulação" + (it.testes > 1 ? " ×" + it.testes : ""));
    return m.join(" · ") || "—";
  }
  /* texto pro cliente: sem registro interno de erros */
  function resumoCliente(reg) {
    var l = ["✓ Pedido conferido: " + reg.pedido, "Conferido em " + dataHora(reg.fim) + (reg.quem ? " por " + reg.quem : ""), ""];
    reg.itens.forEach(function (it) { l.push("✓ " + it.qtd + " × " + it.nome); });
    l.push("", "Fotos da caixa aberta e fechada registradas.");
    if (reg.treino) l.unshift("[TREINO: não vale como prova]");
    return l.join("\n");
  }

  function carregarImg(src) {
    return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = src; });
  }
  function quebrar(ctx, texto, max) {
    var pal = String(texto).split(/\s+/), linhas = [], at = "";
    pal.forEach(function (p) { var t = at ? at + " " + p : p; if (ctx.measureText(t).width > max && at) { linhas.push(at); at = p; } else at = t; });
    if (at) linhas.push(at);
    return linhas;
  }
  async function gerarProva(reg) {
    var W = 1080, M = 56, L = W - M * 2;
    var imgs = await Promise.all([carregarImg(reg.fotos.aberta), carregarImg(reg.fotos.fechada)]);
    var c = document.createElement("canvas");
    c.width = W; c.height = 900 + reg.itens.length * 160 + 2 * (L * 0.8 + 80);
    var x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, c.height);
    var topo = reg.treino ? "#f2c200" : "#15191b";
    x.fillStyle = topo; x.fillRect(0, 0, W, 180);
    x.fillStyle = reg.treino ? "#1a1600" : "#f2c200"; x.font = "800 32px Arial";
    x.fillText(reg.treino ? "TREINO · NÃO VALE COMO PROVA" : "CONFERÊNCIA DE SEPARAÇÃO", M, 66);
    x.fillStyle = reg.treino ? "#1a1600" : "#fff"; x.font = "800 56px Arial";
    x.fillText("✓ Pedido conferido", M, 138);
    var y = 250;
    x.fillStyle = "#15191b"; x.font = "700 40px Arial";
    quebrar(x, reg.pedido, L).forEach(function (l) { x.fillText(l, M, y); y += 50; });
    x.font = "400 31px Arial"; x.fillStyle = "#444c47";
    x.fillText(dataHora(reg.fim) + (reg.quem ? " · por " + reg.quem : ""), M, y); y += 64;
    x.fillStyle = "#15191b"; x.font = "800 34px Arial"; x.fillText("Itens", M, y); y += 14;
    reg.itens.forEach(function (it) {
      y += 46;
      var ok = semBipagem(it) === 0;
      x.fillStyle = ok ? "#0e7c4a" : "#9a6200"; x.font = "800 38px Arial"; x.fillText(ok ? "✓" : "⚠", M, y);
      x.fillStyle = "#15191b"; x.font = "700 36px Arial";
      quebrar(x, it.qtd + " × " + it.nome, L - 64).forEach(function (l, i) { if (i) y += 44; x.fillText(l, M + 56, y); });
      y += 40; x.fillStyle = ok ? "#5b6660" : "#9a6200"; x.font = "400 28px Arial";
      quebrar(x, (it.codigo || "sem código") + " · " + metodosItem(it), L - 64).forEach(function (l, i) { if (i) y += 34; x.fillText(l, M + 56, y); });
      y += 26; x.strokeStyle = "#d3d9d2"; x.setLineDash([8, 8]); x.beginPath(); x.moveTo(M, y); x.lineTo(W - M, y); x.stroke(); x.setLineDash([]);
    });
    var sb = reg.itens.reduce(function (s, i) { return s + semBipagem(i); }, 0), tot = reg.itens.reduce(function (s, i) { return s + i.qtd; }, 0);
    y += 50;
    x.font = "700 30px Arial";
    x.fillStyle = sb ? "#9a6200" : "#0e7c4a";
    x.fillText(sb ? "⚠ " + sb + " de " + tot + " unidades conferidas sem leitura do código" : "✓ " + tot + " de " + tot + " unidades bipadas pelo código de barras", M, y);
    [["Caixa aberta", imgs[0]], ["Caixa fechada", imgs[1]]].forEach(function (p) {
      y += 64; x.fillStyle = "#15191b"; x.font = "800 34px Arial"; x.fillText(p[0], M, y); y += 20;
      var im = p[1], h = Math.round(L * im.naturalHeight / im.naturalWidth);
      if (h > L * 1.1) h = Math.round(L * 1.1);
      var esc2 = Math.max(L / im.naturalWidth, h / im.naturalHeight), dw = im.naturalWidth * esc2, dh = im.naturalHeight * esc2;
      x.save(); x.beginPath(); x.rect(M, y, L, h); x.clip(); x.drawImage(im, M + (L - dw) / 2, y + (h - dh) / 2, dw, dh); x.restore();
      x.strokeStyle = "#15191b"; x.lineWidth = 4; x.strokeRect(M, y, L, h); y += h;
    });
    y += 56; x.fillStyle = "#5b6660"; x.font = "600 26px Arial";
    x.fillText("Fotos tiradas na hora, com data, hora e pedido gravados na imagem.", M, y); y += M;
    var f = document.createElement("canvas"); f.width = W; f.height = Math.min(c.height, y);
    f.getContext("2d").drawImage(c, 0, 0);
    return f;
  }
  function canvasBlob(c) { return new Promise(function (ok) { c.toBlob(ok, "image/jpeg", 0.85); }); }
  function miniatura(src) {
    return carregarImg(src).then(function (im) {
      var c = document.createElement("canvas"); c.width = 112; c.height = 112;
      var s = Math.max(112 / im.naturalWidth, 112 / im.naturalHeight);
      c.getContext("2d").drawImage(im, (112 - im.naturalWidth * s) / 2, (112 - im.naturalHeight * s) / 2, im.naturalWidth * s, im.naturalHeight * s);
      return c.toDataURL("image/jpeg", 0.7);
    });
  }
  function nomeArquivo(reg) { return "prova-" + (normNome(reg.pedido).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "pedido") + ".jpg"; }

  var provaAtual = null; /* { reg, blob, url } */
  $("btn-prova").addEventListener("click", async function () {
    if (!fotos.aberta || !fotos.fechada) return;
    var btn = this; btn.disabled = true; $("motivo-prova").textContent = "Gerando a prova…";
    state.quem = $("in-quem-2").value.trim();
    if (state.quem) lsSet("cs.quem", state.quem);
    state.fim = Date.now();
    var reg = {
      id: state.id, pedido: state.pedido, quem: state.quem, inicio: state.inicio, fim: state.fim,
      treino: state.exemplo || state.itens.some(function (i) { return i.testes > 0; }),
      itens: JSON.parse(JSON.stringify(state.itens)), erros: state.erros.slice(), fotos: { aberta: fotos.aberta, fechada: fotos.fechada }
    };
    try {
      var canvas = await gerarProva(reg);
      var blob = await canvasBlob(canvas);
      reg.thumb = await miniatura(fotos.fechada);
      reg.semBipagem = reg.itens.reduce(function (s, i) { return s + semBipagem(i); }, 0);
      var salvo = { id: reg.id, pedido: reg.pedido, quem: reg.quem, inicio: reg.inicio, fim: reg.fim, treino: reg.treino, itens: reg.itens, erros: reg.erros, semBipagem: reg.semBipagem, thumb: reg.thumb, prova: blob };
      var okSalvo = await dbPut(salvo).then(function () { return true; }, function () { return false; });
      if (provaAtual && provaAtual.url) URL.revokeObjectURL(provaAtual.url);
      provaAtual = { reg: reg, blob: blob, url: URL.createObjectURL(blob) };
      renderProva(okSalvo);
      lsSet("cs.andamento", null);
      irEtapa(4);
      lsSet("cs.andamento", null);
    } catch (e) {
      $("motivo-prova").textContent = "Não consegui gerar a prova. Tire as fotos de novo.";
    }
    btn.disabled = false;
  });

  function renderProva(okSalvo) {
    var reg = provaAtual.reg;
    var html = "";
    if (reg.treino) html += '<div class="treino-flag">TREINO: não vale como prova</div>';
    if (reg.semBipagem) html += '<div class="aviso">⚠ ' + contar(reg.semBipagem, "unidade foi conferida", "unidades foram conferidas") + " sem leitura do código. Está marcado na prova.</div>";
    if (reg.erros.length) html += '<div class="interno"><h3>Registro interno (não vai pro cliente)</h3>' + contar(reg.erros.length, "erro travado", "erros travados") + " antes de fechar: " +
      esc(reg.erros.map(function (e) { return (e.nome || e.codigo) + (e.tipo === "quantidade" ? " (a mais)" : ""); }).join("; ")) + ".</div>";
    if (!okSalvo) html += '<div class="erro-campo">Não consegui salvar no histórico deste aparelho. Baixe ou compartilhe a prova agora.</div>';
    $("prova-resumo").innerHTML = html;
    $("prova-img").src = provaAtual.url;
    $("btn-baixar").href = provaAtual.url;
    $("btn-baixar").setAttribute("download", nomeArquivo(reg));
    $("btn-whatsapp").href = "https://wa.me/?text=" + encodeURIComponent(resumoCliente(reg));
    $("share-status").textContent = okSalvo ? "Prova salva no histórico." : "";
  }
  function compartilhar(blob, reg, statusEl) {
    var arq = null;
    try { arq = new File([blob], nomeArquivo(reg), { type: "image/jpeg" }); } catch (e) {}
    if (arq && navigator.canShare && navigator.canShare({ files: [arq] })) {
      navigator.share({ files: [arq], title: "Prova de conferência · " + reg.pedido, text: resumoCliente(reg) })
        .then(function () { statusEl.textContent = "Prova compartilhada."; })
        .catch(function (err) { if (!err || err.name !== "AbortError") statusEl.textContent = "Não abriu o compartilhamento. Use Baixar imagem."; });
    } else statusEl.textContent = "Este aparelho não compartilha imagem direto. Use Baixar imagem ou toque e segure a imagem.";
  }
  $("btn-compartilhar").addEventListener("click", function () { if (provaAtual) compartilhar(provaAtual.blob, provaAtual.reg, $("share-status")); });
  $("btn-copiar").addEventListener("click", async function () {
    if (!provaAtual) return;
    try { await navigator.clipboard.writeText(resumoCliente(provaAtual.reg)); $("share-status").textContent = "Resumo copiado."; }
    catch (e) { $("share-status").textContent = "Não consegui copiar. Use o botão do WhatsApp."; }
  });
  $("btn-novo").addEventListener("click", function () {
    state = novoEstado();
    fotos = { aberta: null, fechada: null };
    limparFotosUI(); esconderFeedback();
    $("in-pedido").value = ""; $("in-itens").value = "";
    irEtapa(1);
  });

  /* ---------- voltar / cancelar (dois toques) ---------- */
  function armar(btn, texto, acao) {
    if (state.travado) return;
    if (btn.dataset.armado === "1") { delete btn.dataset.armado; btn.textContent = btn.dataset.orig; acao(); return; }
    btn.dataset.orig = btn.dataset.orig || btn.textContent;
    btn.dataset.armado = "1"; btn.textContent = texto;
    setTimeout(function () { if (btn.dataset.armado) { delete btn.dataset.armado; btn.textContent = btn.dataset.orig; } }, 4000);
  }
  $("btn-voltar-pedido").addEventListener("click", function () {
    armar(this, "Toque de novo: a conferência recomeça", function () { pararCamera(); state.etapa = 1; lsSet("cs.andamento", null); irEtapa(1); });
  });
  $("btn-cancelar").addEventListener("click", function () {
    armar(this, "Toque de novo pra cancelar", function () { $("btn-novo").click(); });
  });

  /* ================= banco local (IndexedDB) ================= */
  var dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (ok, no) {
      if (!window.indexedDB) return no(new Error("sem-idb"));
      var r = indexedDB.open("conferencia-separacao", 1);
      r.onupgradeneeded = function () { var s = r.result.createObjectStore("provas", { keyPath: "id" }); s.createIndex("fim", "fim"); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { no(r.error); };
    });
    return dbP;
  }
  function tx(modo, fn) {
    return db().then(function (d) {
      return new Promise(function (ok, no) {
        var t = d.transaction("provas", modo), s = t.objectStore("provas"), res = fn(s);
        t.oncomplete = function () { ok(res && res.result); };
        t.onerror = function () { no(t.error); };
      });
    });
  }
  function dbPut(o) { return tx("readwrite", function (s) { return s.put(o); }); }
  function dbAll() { return tx("readonly", function (s) { return s.getAll(); }); }
  function dbGet(id) { return tx("readonly", function (s) { return s.get(id); }); }
  function dbDel(id) { return tx("readwrite", function (s) { return s.delete(id); }); }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

  /* ================= histórico ================= */
  var histCache = [], histAtual = null;
  function abrirHistorico() {
    $("hist-detalhe").classList.add("hidden");
    $("hist-lista").classList.remove("hidden");
    $("in-busca").classList.remove("hidden");
    dbAll().then(function (lista) {
      histCache = (lista || []).sort(function (a, b) { return b.fim - a.fim; });
      renderHist();
    }, function () { $("hist-lista").innerHTML = '<div class="vazio">O histórico não está disponível neste navegador.</div>'; });
    try {
      if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (e) {
        $("hist-uso").textContent = "Espaço usado: " + (e.usage / 1048576).toFixed(1) + " MB";
      });
    } catch (e) {}
  }
  function renderHist() {
    var q = normNome($("in-busca").value);
    var l = histCache.filter(function (r) { return !q || normNome(r.pedido + " " + (r.quem || "")).indexOf(q) >= 0; });
    $("hist-lista").innerHTML = l.length ? l.map(function (r) {
      return '<button type="button" class="hist-item" data-hist="' + esc(r.id) + '"><img alt="" src="' + esc(r.thumb || "") + '"><div style="min-width:0">' +
        '<div class="h1">' + esc(r.pedido) + (r.treino ? '<span class="tag-mini tr">treino</span>' : "") +
        (r.semBipagem ? '<span class="tag-mini am">⚠ ' + r.semBipagem + " sem bipar</span>" : "") +
        (r.erros && r.erros.length ? '<span class="tag-mini vm">' + r.erros.length + " travado" + (r.erros.length > 1 ? "s" : "") + "</span>" : "") +
        '</div><div class="h2">' + esc(dataHora(r.fim)) + (r.quem ? " · " + esc(r.quem) : "") + "</div></div></button>";
    }).join("") : '<div class="vazio">' + (histCache.length ? "Nada encontrado." : "Nenhuma prova ainda. Elas aparecem aqui quando você fecha um pedido.") + "</div>";
  }
  $("in-busca").addEventListener("input", renderHist);
  $("hist-lista").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-hist]");
    if (!b) return;
    dbGet(b.getAttribute("data-hist")).then(function (r) {
      if (!r) return;
      if (histAtual && histAtual.url) URL.revokeObjectURL(histAtual.url);
      histAtual = { reg: r, url: URL.createObjectURL(r.prova) };
      $("hist-img").src = histAtual.url;
      $("btn-hist-baixar").href = histAtual.url;
      $("btn-hist-baixar").setAttribute("download", nomeArquivo(r));
      var interno = "<div class=\"interno\"><h3>Registro interno</h3><ul>" +
        "<li>Início " + esc(dataHora(r.inicio)) + " · fim " + esc(dataHora(r.fim)) + "</li>" +
        r.itens.map(function (it) { return "<li>" + it.qtd + " × " + esc(it.nome) + ": " + esc(metodosItem(it)) + "</li>"; }).join("") +
        (r.erros.length ? r.erros.map(function (e) { return "<li style=\"color:var(--red)\">Travou às " + esc(new Date(e.quando).toLocaleTimeString("pt-BR")) + ": " + esc(e.nome || e.codigo) + (e.tipo === "quantidade" ? " (a mais)" : "") + "</li>"; }).join("") : "<li>Nenhum erro travado.</li>") +
        "</ul></div>";
      $("hist-interno").innerHTML = interno;
      $("hist-status").textContent = "";
      $("hist-lista").classList.add("hidden"); $("in-busca").classList.add("hidden");
      $("hist-detalhe").classList.remove("hidden");
      window.scrollTo(0, 0);
    });
  });
  $("btn-hist-voltar").addEventListener("click", abrirHistorico);
  $("btn-hist-compartilhar").addEventListener("click", function () { if (histAtual) compartilhar(histAtual.reg.prova, histAtual.reg, $("hist-status")); });
  $("btn-hist-apagar").addEventListener("click", function () {
    var btn = this;
    if (btn.dataset.armado !== "1") {
      btn.dataset.armado = "1"; btn.textContent = "Toque de novo pra apagar";
      setTimeout(function () { delete btn.dataset.armado; btn.textContent = "Apagar esta prova"; }, 4000);
      return;
    }
    delete btn.dataset.armado; btn.textContent = "Apagar esta prova";
    if (histAtual) dbDel(histAtual.reg.id).then(abrirHistorico);
  });

  /* ================= códigos ================= */
  function abrirCodigos() {
    $("in-mapa").value = Object.keys(mapa).map(function (k) { return k + "; " + (mapa[k].sku || "") + "; " + mapa[k].nome; }).join("\n");
    $("erro-mapa").classList.add("hidden");
    $("mapa-status").textContent = contar(Object.keys(mapa).length, "código cadastrado", "códigos cadastrados") + ".";
  }
  $("btn-salvar-mapa").addEventListener("click", function () {
    var novo = {}, erros = [];
    $("in-mapa").value.split(/\r?\n/).forEach(function (bruta, i) {
      var l = bruta.trim();
      if (!l) return;
      var sep = l.indexOf(";") >= 0 ? ";" : l.indexOf("\t") >= 0 ? "\t" : ",";
      var p = l.split(sep).map(function (s) { return s.trim(); });
      var cod = normCod(p[0]), sku = normCod(p[1] || ""), nome = p.slice(2).join(", ").trim();
      if (!cod || (!sku && !nome)) { erros.push("Linha " + (i + 1) + ": precisa do código de barras e do SKU ou nome."); return; }
      novo[cod] = { sku: sku, nome: nome || sku };
    });
    if (erros.length) { $("erro-mapa").textContent = erros.join(" "); $("erro-mapa").classList.remove("hidden"); return; }
    mapa = novo; salvarMapa(); abrirCodigos();
    $("mapa-status").textContent = "Salvo. " + $("mapa-status").textContent;
  });

  /* ================= etiquetas do treino (Code 39) ================= */
  var CODE39 = { "0": "000110100", "1": "100100001", "2": "001100001", "3": "101100000", "4": "000110001", "5": "100110000", "6": "001110000", "7": "000100101", "8": "100100100", "9": "001100100", "A": "100001001", "B": "001001001", "C": "101001000", "D": "000011001", "E": "100011000", "F": "001011000", "G": "000001101", "H": "100001100", "I": "001001100", "J": "000011100", "K": "100000011", "L": "001000011", "M": "101000010", "N": "000010011", "O": "100010010", "P": "001010010", "Q": "000000111", "R": "100000110", "S": "001000110", "T": "000010110", "U": "110000001", "V": "011000001", "W": "111000000", "X": "010010001", "Y": "110010000", "Z": "011010000", "-": "010000101", ".": "110000100", " ": "011000100", "*": "010010100" };
  function barras(codigo) {
    var t = "*" + normCod(codigo) + "*", b = [], x = 0;
    for (var i = 0; i < t.length; i++) {
      var p = CODE39[t[i]] || CODE39["-"];
      for (var j = 0; j < 9; j++) { var w = p[j] === "1" ? 3 : 1; if (j % 2 === 0) b.push({ x: x, w: w }); x += w; }
      x += 1;
    }
    return { b: b, total: x };
  }
  var ETIQUETAS = [
    { codigo: "CAM-PRETA-M", nome: "Camiseta Preta M", tag: "Certo · código da loja", errada: false },
    { codigo: "7890000000017", nome: "Meia Branca (par)", tag: "Certo · código de fábrica", errada: false },
    { codigo: "CAM-AZUL-G", nome: "Camiseta Azul G", tag: "Errado · tem que travar", errada: true }
  ];
  $("etiquetas").innerHTML = ETIQUETAS.map(function (e) {
    var r = barras(e.codigo);
    var svg = '<svg viewBox="0 0 ' + r.total + ' 60" preserveAspectRatio="none" role="img" aria-label="Código de barras ' + esc(e.codigo) + '">' +
      r.b.map(function (b) { return '<rect x="' + b.x + '" y="0" width="' + b.w + '" height="60" fill="#111"/>'; }).join("") + "</svg>";
    return '<div class="etiqueta' + (e.errada ? " errada" : "") + '"><span class="tag ' + (e.errada ? "no" : "ok") + '">' + esc(e.tag) + '</span><div class="nome">' + esc(e.nome) + "</div>" + svg + '<div class="cod">' + esc(e.codigo) + "</div></div>";
  }).join("");
  var etqBlob = null;
  (function () {
    var W = 1200, H = 430, c = document.createElement("canvas");
    c.width = W; c.height = H * ETIQUETAS.length + 40;
    var x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, c.height);
    ETIQUETAS.forEach(function (e, i) {
      var top = 20 + i * H;
      x.strokeStyle = e.errada ? "#cf1f14" : "#111"; x.lineWidth = 5; x.strokeRect(30, top, W - 60, H - 24);
      x.textAlign = "center"; x.fillStyle = e.errada ? "#cf1f14" : "#0e7c4a"; x.font = "800 30px Arial"; x.fillText(e.tag.toUpperCase(), W / 2, top + 58);
      x.fillStyle = "#111"; x.font = "800 54px Arial"; x.fillText(e.nome, W / 2, top + 128);
      var r = barras(e.codigo), u = (W - 240) / r.total;
      r.b.forEach(function (b) { x.fillRect(120 + b.x * u, top + 160, b.w * u, 150); });
      x.font = "400 38px monospace"; x.fillText(e.codigo, W / 2, top + 368); x.textAlign = "left";
    });
    $("etiquetas-img").src = c.toDataURL("image/png");
    c.toBlob(function (b) { etqBlob = b; if (b) $("btn-etiquetas-arquivo").href = URL.createObjectURL(b); }, "image/png");
  })();
  $("btn-etiquetas").addEventListener("click", function () { $("etiquetas-salvar").classList.remove("hidden"); });
  $("btn-etiquetas-compartilhar").addEventListener("click", function () {
    var st = $("etiquetas-status");
    if (!etqBlob) { st.textContent = "Ainda preparando. Toque e segure a imagem pra salvar."; return; }
    var f; try { f = new File([etqBlob], "etiquetas-treino.png", { type: "image/png" }); } catch (e) {}
    if (f && navigator.canShare && navigator.canShare({ files: [f] })) {
      navigator.share({ files: [f], title: "Etiquetas do treino" }).then(function () { st.textContent = "Pronto. Imprima e recorte as 3."; })
        .catch(function (err) { if (!err || err.name !== "AbortError") st.textContent = "Toque e segure a imagem e escolha Salvar Imagem."; });
    } else st.textContent = "Toque e segure a imagem e escolha Salvar Imagem, ou use Baixar como arquivo.";
  });

  /* ================= início ================= */
  $("in-quem").value = lsGet("cs.quem", "");
  var salvo = lsGet("cs.andamento", null);
  if (salvo && salvo.itens && salvo.itens.length) {
    state = salvo;
    renderCheck();
    irEtapa(2);
    if (!state.travado) mostrarFeedback("ok", "↻ Continuando", "Conferência de " + esc(state.pedido) + " recuperada. Se já tinha tirado fotos, tire de novo.");
  } else irEtapa(1);

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
