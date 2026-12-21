"use strict";
/* Conferência de Separação v3
   Regra geral: nenhuma trava sai por voltar, limpar, recarregar, desfazer,
   digitar, confirmar manual ou fechar e reabrir. Toda exceção vai na prova,
   no resumo em texto e no histórico. */

(function () {
  /* ================= utilitários ================= */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function normCod(c) { return String(c || "").trim().toUpperCase().replace(/^\*+|\*+$/g, "").replace(/\s+/g, ""); }
  function eanValido(c) {
    c = String(c || "");
    if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(c)) return false;
    var soma = 0, d = c.split("").map(Number), chk = d.pop();
    d.reverse().forEach(function (x, i) { soma += x * (i % 2 === 0 ? 3 : 1); });
    return (10 - soma % 10) % 10 === chk;
  }
  function normNome(n) { return String(n || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function fuso() {
    var m = -new Date().getTimezoneOffset(), s = m >= 0 ? "+" : "-";
    m = Math.abs(m);
    return "UTC" + s + Math.floor(m / 60) + (m % 60 ? ":" + String(m % 60).padStart(2, "0") : "");
  }
  function dataHora(d, comSeg) {
    d = new Date(d);
    var o = { hour: "2-digit", minute: "2-digit" };
    if (comSeg) o.second = "2-digit";
    return d.toLocaleDateString("pt-BR") + " às " + d.toLocaleTimeString("pt-BR", o);
  }
  function hora(d) { return new Date(d).toLocaleTimeString("pt-BR"); }
  function diaLocal(d) { d = new Date(d); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function mb(bytes) { return (bytes / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " MB"; }
  function contar(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function lsGet(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  /* botão de dois toques: o primeiro arma, o segundo executa */
  function doisToques(btn, texto, acao) {
    if (btn.dataset.armado === "1") { delete btn.dataset.armado; btn.textContent = btn.dataset.orig; acao(); return; }
    btn.dataset.orig = btn.dataset.orig || btn.textContent;
    btn.dataset.armado = "1"; btn.textContent = texto;
    setTimeout(function () { if (btn.dataset.armado) { delete btn.dataset.armado; btn.textContent = btn.dataset.orig; } }, 4000);
  }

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
      var t = audioCtx.currentTime + (delay || 0), o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = tipo || "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(.2, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
      o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + dur + .02);
    } catch (e) {}
  }
  function somCerto() { garantirAudio(); bipe(1320, .12, 0); bipe(1760, .16, .1); }
  function somErro() { garantirAudio(); bipe(220, .32, 0, "square"); bipe(185, .36, .14, "square"); }
  function somPergunta() { garantirAudio(); bipe(880, .14, 0); bipe(660, .18, .14); }
  function vibrar(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

  /* ================= códigos: EAN → SKU ================= */
  /* mapa[ean] = { sku, nome, quando, quem }. Treino usa um mapa separado que nunca vai pro real. */
  var mapa = lsGet("cs.mapa", {});
  var mapaTreino = lsGet("cs.mapaTreino", {});
  var CATALOGO_TREINO = {
    "CAM-PRETA-M": { sku: "CAM-PRETA-M", nome: "Camiseta Preta M" },
    "CAM-AZUL-G": { sku: "CAM-AZUL-G", nome: "Camiseta Azul G" },
    "MEIA-BRANCA": { sku: "MEIA-BRANCA", nome: "Meia Branca (par)" }
  };
  function salvarMapa() { lsSet("cs.mapa", mapa); lsSet("cs.mapaTreino", mapaTreino); }
  function mapaAtivo() { return state.exemplo ? mapaTreino : mapa; }
  function buscarMapa(cod) {
    if (state.exemplo) return mapaTreino[cod] || CATALOGO_TREINO[cod] || null;
    return mapa[cod] || null;
  }

  /* ================= estado ================= */
  var state = null;
  function novoEstado() {
    return {
      id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      pedido: "", quem: "", itens: [], travado: null, erros: [], log: [], historico: [],
      inicio: null, fim: null, exemplo: false, etapa: 1, origem: "manual"
    };
  }
  state = novoEstado();
  /* fotos: dataURL carimbada + como foi obtida. Grandes demais pro localStorage. */
  var fotos = { aberta: null, fechada: null };

  function logar(tipo, texto) { state.log.push({ quando: Date.now(), tipo: tipo, texto: texto, quem: state.quem }); }
  function persistir() {
    if (state.itens.length && (state.etapa === 2 || state.etapa === 3)) lsSet("cs.andamento", state);
    else lsSet("cs.andamento", null);
  }
  function bloqueado() { return !!state.travado || modalAberto; }

  var EXEMPLO = {
    pedido: "Pedido #1042 (treino)",
    itens: [
      { codigo: "CAM-PRETA-M", nome: "Camiseta Preta M", qtd: 3 },
      { codigo: "MEIA-BRANCA", nome: "Meia Branca (par)", qtd: 1 }
    ]
  };

  /* ================= navegação ================= */
  var secaoAtual = "conferir";
  function irSecao(s) {
    if (bloqueado()) return;
    secaoAtual = s;
    $("fluxo").classList.toggle("hidden", s !== "conferir");
    $("view-historico").classList.toggle("hidden", s !== "historico");
    $("view-codigos").classList.toggle("hidden", s !== "codigos");
    ["conferir", "historico", "codigos"].forEach(function (n) { $("nav-" + n).classList.toggle("on", n === s); });
    if (s !== "conferir") { pararCamera(); soltarTela(); }
    else if (state.etapa === 2) manterTela();
    if (s === "conferir" && state.etapa === 1) validarSetup();
    atualizarTitulo();
    atualizarTreino();
    if (s === "historico") abrirHistorico();
    if (s === "codigos") abrirCodigos();
    window.scrollTo(0, 0);
  }
  $("nav-conferir").addEventListener("click", function () { irSecao("conferir"); });
  $("nav-historico").addEventListener("click", function () { irSecao("historico"); });
  $("nav-codigos").addEventListener("click", function () { irSecao("codigos"); });

  function irEtapa(n) {
    state.etapa = n;
    $("view-retomar").classList.add("hidden");
    ["view-setup", "view-check", "view-photo", "view-proof"].forEach(function (id, i) { $(id).classList.toggle("hidden", i !== n - 1); });
    document.body.classList.toggle("compacto", n === 2 || n === 3);
    for (var i = 1; i <= 4; i++) $("step" + i).className = "step" + (i === n ? " on" : (i < n ? " done" : ""));
    if (n !== 2) { pararCamera(); soltarTela(); } else manterTela();
    if (n === 1) validarSetup();
    atualizarTitulo();
    atualizarTreino();
    persistir();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function atualizarTitulo(t) {
    var tt = t || (secaoAtual === "historico" ? "Histórico" : secaoAtual === "codigos" ? "Códigos" :
      ({ 1: "Novo pedido", 2: "Conferir", 3: "Fotos da caixa", 4: state.exemplo ? "Simulação" : "Prova" })[state.etapa]);
    $("appbar-t").textContent = tt;
    $("steps").classList.toggle("hidden", secaoAtual !== "conferir" || !$("view-retomar").classList.contains("hidden"));
  }
  function atualizarTreino() {
    var t = state.exemplo && secaoAtual === "conferir" && state.etapa >= 2;
    document.body.classList.toggle("treino", t);
    $("faixa-treino").classList.toggle("hidden", !t);
  }

  var wakeLock = null;
  function manterTela() {
    try { if (navigator.wakeLock && !wakeLock) navigator.wakeLock.request("screen").then(function (w) { wakeLock = w; w.addEventListener("release", function () { wakeLock = null; }); }).catch(function () {}); } catch (e) {}
  }
  function soltarTela() { try { if (wakeLock) wakeLock.release(); } catch (e) {} wakeLock = null; }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && state.etapa === 2 && secaoAtual === "conferir") manterTela();
  });

  /* ================= 1 · pedido ================= */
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
      var ean = "";
      if (partes.length >= 4 && /^\d{8,14}$/.test(partes[1].replace(/\s/g, ""))) { ean = partes[1].replace(/\s/g, ""); partes.splice(1, 1); }
      if (partes.length >= 3) {
        codigo = partes[0];
        nome = partes.slice(1, -1).join(", ");
        qtd = parseInt(partes[partes.length - 1].replace(/[^\d]/g, ""), 10);
        if (isNaN(qtd)) { nome = partes.slice(1).join(", "); qtd = 1; }
      } else if (partes.length === 2) {
        var q = partes[1].replace(/\s/g, "");
        if (/^\d{1,4}$/.test(q)) { nome = partes[0]; qtd = parseInt(q, 10); } else { codigo = partes[0]; nome = partes[1]; }
      } else {
        var m = linha.match(/^(\d+)\s*[xX]\s+(.+)$/);
        if (m) { qtd = parseInt(m[1], 10); nome = m[2].trim(); } else nome = linha;
      }
      if (!nome) { erros.push("Linha " + (idx + 1) + ": falta o nome do produto."); return; }
      if (isNaN(qtd) || qtd < 1) qtd = 1;
      if (qtd > 999) qtd = 999;
      itens.push({ codigo: normCod(codigo), ean: ean, nome: nome, qtd: qtd });
    });
    var mp = {}, ordem = [];
    itens.forEach(function (it) {
      var k = it.codigo ? "C:" + it.codigo : "N:" + normNome(it.nome);
      if (mp[k]) { mp[k].qtd = Math.min(999, mp[k].qtd + it.qtd); if (!mp[k].ean) mp[k].ean = it.ean; } else { mp[k] = it; ordem.push(it); }
    });
    return { itens: ordem, erros: erros };
  }

  function validarSetup() {
    var semNome = !$("in-quem").value.trim();
    $("btn-comecar").disabled = semNome;
    $("btn-exemplo").disabled = semNome;
    $("motivo-comecar").textContent = semNome ? "Informe quem está conferindo." : "";
    var sug = lsGet("cs.quem", "");
    var box = $("sugestao-quem");
    if (sug && $("in-quem").value.trim() !== sug) {
      box.innerHTML = '<button type="button" class="chip" id="btn-sug-quem">Sou ' + esc(sug) + "</button>";
      box.classList.remove("hidden");
    } else box.classList.add("hidden");
  }
  $("in-quem").addEventListener("input", validarSetup);
  $("sugestao-quem").addEventListener("click", function (ev) {
    if (ev.target.id === "btn-sug-quem") { $("in-quem").value = lsGet("cs.quem", ""); validarSetup(); }
  });

  function comecarConferencia(pedido, quem, lista, exemplo) {
    state = novoEstado();
    state.pedido = pedido || "Pedido sem número";
    state.quem = quem;
    state.itens = lista.map(function (it) {
      return { codigo: it.codigo || "", ean: it.ean || "", nome: it.nome, qtd: it.qtd, conferidos: 0, bipados: 0, digitados: 0, vinculados: 0, testes: 0, manuais: [] };
    });
    state.inicio = Date.now();
    state.exemplo = !!exemplo;
    logar("inicio", (exemplo ? "Treino iniciado" : "Conferência iniciada") + " por " + quem);
    fotos = { aberta: null, fechada: null };
    limparFotosUI(); esconderFeedback();
    renderCheck();
    irEtapa(2);
  }
  $("btn-exemplo").addEventListener("click", function () {
    var quem = $("in-quem").value.trim();
    if (!quem) { validarSetup(); $("in-quem").focus(); return; }
    garantirAudio();
    lsSet("cs.quem", quem);
    /* o exemplo nunca é escrito no formulário do pedido real */
    comecarConferencia(EXEMPLO.pedido, quem, EXEMPLO.itens, true);
  });
  $("btn-comecar").addEventListener("click", function () {
    garantirAudio();
    var quem = $("in-quem").value.trim(), caixa = $("erro-setup");
    var r = parseItens($("in-itens").value);
    var msg = !quem ? "Informe quem está conferindo." : !r.itens.length ? "Cole pelo menos um item do pedido." : r.erros.join(" ");
    if (msg) { caixa.textContent = msg; caixa.classList.remove("hidden"); return; }
    caixa.classList.add("hidden");
    lsSet("cs.quem", quem);
    comecarConferencia($("in-pedido").value.trim(), quem, r.itens, false);
    if (pedidoCodigo) {
      state.origem = pedidoCodigo.tipo === "qr" ? "qr" : "lista";
      state.chavePedido = pedidoCodigo.chave || "";
      logar("pedido_codigo", (pedidoCodigo.tipo === "qr" ? "Itens lidos do QR code do pedido" : "Pedido puxado da lista do dia pelo código " + pedidoCodigo.lido) + "; conferência por " + quem);
      persistir();
    } else if (pedidoFoto) {
      state.origem = "foto";
      logar("pedido_foto", "Itens do pedido lidos por foto (" + pedidoFoto.lidos + " reconhecidos" + (pedidoFoto.editado ? ", ajustados na revisão" : "") + ") e revisados por " + quem);
      persistir();
    }
    pedidoFoto = null; $("origem-foto").classList.add("hidden");
    pedidoCodigo = null; $("origem-codigo").classList.add("hidden"); avisoSetup("");
    $("in-pedido").value = ""; $("in-itens").value = "";
  });
  $("in-csv").addEventListener("change", function (ev) {
    var f = ev.target.files && ev.target.files[0];
    if (!f) return;
    var leitor = new FileReader();
    leitor.onload = function () {
      $("in-itens").value = String(leitor.result || "");
      pedidoFoto = null; $("origem-foto").classList.add("hidden");
      if (!$("in-pedido").value.trim()) $("in-pedido").value = f.name.replace(/\.[^.]+$/, "");
      $("erro-setup").classList.add("hidden");
    };
    leitor.readAsText(f);
    ev.target.value = "";
  });

  /* ================= pedido por foto (OCR no aparelho, sem internet depois do 1º uso) ================= */
  var pedidoFoto = null;      /* { lidos, texto } enquanto o formulário veio da foto */
  var ocrWorker = null, ocrProg = function () {}, ocrPasso = 0;
  function carregarScript(src) {
    return new Promise(function (ok, no) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  }
  async function obterOCR() {
    var base = new URL("vendor/ocr/", location.href).href;
    if (!window.Tesseract) await carregarScript(base + "tesseract.min.js");
    if (!ocrWorker) {
      ocrWorker = await Tesseract.createWorker("por", 1, {
        workerPath: base + "worker.min.js", corePath: base, langPath: base.replace(/\/$/, ""),
        workerBlobURL: false, logger: function (m) { ocrProg(m); }
      });
      await ocrWorker.setParameters({ preserve_interword_spaces: "1" });
    }
    return ocrWorker;
  }
  /* prepara a foto do pedido: cinza, sem granulado, contraste esticado. Devolve duas versões em preto e branco:
     texto escuro em fundo claro (papel, tela clara) e o inverso (tela no modo escuro). O app lê as duas e fica com a melhor. */
  async function prepararFotoPedido(file) {
    var url = URL.createObjectURL(file);
    try {
      var im = await carregarImg(url);
      var maior = Math.max(im.naturalWidth, im.naturalHeight), k = Math.min(1, 2200 / maior);
      if (maior * k < 1400) k = Math.min(2, 1400 / maior);
      var W = Math.round(im.naturalWidth * k), H = Math.round(im.naturalHeight * k), n = W * H, i, yy, xx;
      var c0 = document.createElement("canvas"); c0.width = W; c0.height = H;
      var x0 = c0.getContext("2d"); x0.drawImage(im, 0, 0, W, H);
      var p = x0.getImageData(0, 0, W, H).data, g = new Float32Array(n);
      for (i = 0; i < n; i++) g[i] = (p[i * 4] * 299 + p[i * 4 + 1] * 587 + p[i * 4 + 2] * 114) / 1000;
      function ruidoDe(arr) {
        var h = new Uint32Array(256), tot = 0;
        for (var a = 0; a < n - 1; a += 7) { if ((a + 1) % W === 0) continue; h[Math.min(255, Math.abs(arr[a] - arr[a + 1]) | 0)]++; tot++; }
        var ac = 0; for (var q = 0; q < 256; q++) { ac += h[q]; if (ac >= tot / 2) return q; } return 0;
      }
      var ruido = ruidoDe(g);
      /* suaviza 3x3 só foto com granulado (pouca luz, chuvisco de monitor); print de tela fica nítido */
      if (ruido >= 4) {
        var gs = new Float32Array(n);
        for (yy = 0; yy < H; yy++) for (xx = 0; xx < W; xx++) {
          var sm = 0, ct = 0;
          for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var y2 = yy + dy, x2 = xx + dx; if (y2 >= 0 && y2 < H && x2 >= 0 && x2 < W) { sm += g[y2 * W + x2]; ct++; } }
          gs[yy * W + xx] = sm / ct;
        }
        g = gs;
      }
      /* estica o contraste pelos percentis 1–99 (foto escura, papel térmico apagado) */
      var hist = new Uint32Array(256); for (i = 0; i < n; i++) hist[g[i] | 0]++;
      var acc = 0, lo = 0, hi = 255; for (i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.01) { lo = i; break; } }
      acc = 0; for (i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.01) { hi = i; break; } }
      if (hi - lo > 10) for (i = 0; i < n; i++) g[i] = Math.max(0, Math.min(255, (g[i] - lo) * 255 / (hi - lo)));
      var limiar = Math.max(25, ruidoDe(g) * 3, ruido * 6);
      var r = Math.max(10, Math.round(Math.min(W, H) / 40));

      function binarizar(gv) {
        var S = new Float64Array((W + 1) * (H + 1)), esc_ = new Uint8Array(n);
        for (yy = 0; yy < H; yy++) { var lin = 0; for (xx = 0; xx < W; xx++) { lin += gv[yy * W + xx]; S[(yy + 1) * (W + 1) + xx + 1] = S[yy * (W + 1) + xx + 1] + lin; } }
        /* limiar local pela média da vizinhança: aguenta sombra e brilho */
        for (yy = 0; yy < H; yy++) {
          var y0 = Math.max(0, yy - r), y1 = Math.min(H, yy + r + 1);
          for (xx = 0; xx < W; xx++) {
            var xa = Math.max(0, xx - r), xb = Math.min(W, xx + r + 1);
            var media = (S[y1 * (W + 1) + xb] - S[y0 * (W + 1) + xb] - S[y1 * (W + 1) + xa] + S[y0 * (W + 1) + xa]) / ((y1 - y0) * (xb - xa));
            var v = gv[yy * W + xx];
            esc_[yy * W + xx] = v < media * 0.82 && media - v > limiar && v < 200 ? 1 : 0;
          }
        }
        /* tira pontinhos soltos: pixel de tinta precisa de 3 vizinhos de tinta */
        var limpo = new Uint8Array(n);
        for (yy = 1; yy < H - 1; yy++) for (xx = 1; xx < W - 1; xx++) {
          var q0 = yy * W + xx; if (!esc_[q0]) continue;
          if (esc_[q0 - 1] + esc_[q0 + 1] + esc_[q0 - W] + esc_[q0 + W] + esc_[q0 - W - 1] + esc_[q0 - W + 1] + esc_[q0 + W - 1] + esc_[q0 + W + 1] >= 3) limpo[q0] = 1;
        }
        esc_ = limpo;
        /* apaga linhas de tabela: só traço fino e comprido, tolerando o papel um pouco torto */
        var OF = 7, finoH = new Uint8Array(n), finoV = new Uint8Array(n);
        for (yy = OF; yy < H - OF; yy++) for (xx = OF; xx < W - OF; xx++) {
          var q1 = yy * W + xx; if (!esc_[q1]) continue;
          if (!esc_[q1 - OF * W] && !esc_[q1 + OF * W]) finoH[q1] = 1;
          if (!esc_[q1 - OF] && !esc_[q1 + OF]) finoV[q1] = 1;
        }
        var apagar = new Uint8Array(n), band = 2, minH = Math.max(80, Math.round(W * 0.07)), minV = Math.max(80, Math.round(H * 0.05)), t, q;
        for (yy = band; yy < H - band; yy++) {
          var ini = -1, ult = -1;
          for (xx = 0; xx <= W; xx++) {
            var on = false;
            if (xx < W) for (t = -band; t <= band; t++) if (finoH[(yy + t) * W + xx]) { on = true; break; }
            if (on) { if (ini < 0) ini = xx; ult = xx; }
            else if (ini >= 0 && (xx - ult > 1 || xx === W)) { if (ult - ini >= minH) for (q = ini; q <= ult; q++) apagar[yy * W + q] = 1; ini = -1; }
          }
        }
        for (xx = band; xx < W - band; xx++) {
          var iniV = -1, ultV = -1;
          for (yy = 0; yy <= H; yy++) {
            var onV = false;
            if (yy < H) for (t = -band; t <= band; t++) if (finoV[yy * W + xx + t]) { onV = true; break; }
            if (onV) { if (iniV < 0) iniV = yy; ultV = yy; }
            else if (iniV >= 0 && (yy - ultV > 8 || yy === H)) { if (ultV - iniV >= minV) for (q = iniV; q <= ultV; q++) apagar[q * W + xx] = 1; iniV = -1; }
          }
        }
        var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
        var cx = cv.getContext("2d"), d = cx.createImageData(W, H), pd = d.data;
        for (i = 0; i < n; i++) {
          var val = 255;
          if (esc_[i]) {
            var yy3 = (i / W) | 0, xx3 = i - yy3 * W, linha = false;
            for (t = -band; t <= band && !linha; t++) {
              if (yy3 + t >= 0 && yy3 + t < H && apagar[(yy3 + t) * W + xx3]) linha = true;
              if (xx3 + t >= 0 && xx3 + t < W && apagar[yy3 * W + xx3 + t]) linha = true;
            }
            val = linha ? 255 : 0;
          }
          pd[i * 4] = pd[i * 4 + 1] = pd[i * 4 + 2] = val; pd[i * 4 + 3] = 255;
        }
        cx.putImageData(d, 0, 0);
        return cv;
      }
      var inv = new Float32Array(n); for (i = 0; i < n; i++) inv[i] = 255 - g[i];
      var versoes = [binarizar(g), binarizar(inv)];
      var prev = document.createElement("canvas"), kp = Math.min(1, 900 / maior);
      prev.width = Math.round(im.naturalWidth * kp); prev.height = Math.round(im.naturalHeight * kp);
      prev.getContext("2d").drawImage(im, 0, 0, prev.width, prev.height);
      return { versoes: versoes, preview: prev.toDataURL("image/jpeg", 0.7) };
    } finally { URL.revokeObjectURL(url); }
  }

  /* troca letras que o OCR confunde, só pra comparar códigos */
  function codFrouxo(c) { return normCod(c).replace(/O/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8").replace(/[^A-Z0-9]/g, ""); }
  function distancia(a, b) {
    var m = a.length, n2 = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 1; j <= n2; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n2; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n2];
  }
  /* produto cadastrado mais parecido com o que foi lido (SKU ou nome); só aceita se for bem parecido */
  function maisParecido(lista, chave, alvo, limite) {
    if (!alvo || alvo.length < 3) return null;
    /* nome lido com sujeira em volta ("e cnToMR — Cinto Marrom"): contém o nome cadastrado inteiro */
    if (chave === "kn") {
      var cont = lista.filter(function (c) { return c.kn && c.kn.length >= 6 && alvo.indexOf(c.kn) >= 0; });
      if (cont.length === 1) return cont[0];
    }
    var melhor = null, md = 1e9, seg = 1e9;
    lista.forEach(function (c) {
      var ref = c[chave]; if (!ref) return;
      var dd = distancia(alvo, ref) / Math.max(alvo.length, ref.length);
      if (dd < md) { seg = md; md = dd; melhor = c; } else if (dd < seg) seg = dd;
    });
    return melhor && md <= limite && seg - md >= 0.1 ? melhor : null;
  }
  var PALAVRAS_FORA = /\b(total|subtotal|frete|desconto|cpf|cnpj|cep|endere[cç]o|rua|avenida|av\.|bairro|cidade|telefone|celular|fone|e-?mail|pagamento|pago|cart[aã]o|pix|boleto|nota fiscal|nf-?e|chave de acesso|transportadora|rastreio|valor|emiss[aã]o|data|hora|p[aá]gina|cliente|destinat[aá]rio|remetente|comprador|vendedor|entrega)\b/i;
  function extrairPedido(linhasOCR) {
    var conhecidos = {}, catalogo = [];
    Object.keys(mapa).forEach(function (ean) {
      var v = mapa[ean]; if (!v || !v.sku) return;
      var k = codFrouxo(v.sku);
      if (!conhecidos[k]) { conhecidos[k] = { sku: v.sku, nome: v.nome || "" }; catalogo.push({ sku: v.sku, nome: v.nome || "", ks: k, kn: normNome(v.nome || "").replace(/[^a-z0-9]/g, "") }); }
    });
    var pedido = "", itens = [], duvidas = [], nomePendente = "", totalDoc = null;
    linhasOCR.forEach(function (lo, idx) {
      if (lo.conf < 40) return;
      /* tira sujeira solta nas pontas (borda do papel, sombra) mantendo número de quantidade no fim */
      var bruta = String(lo.texto || "").replace(/[|¦]/g, " ").replace(/^[\s—–\-*·•]+/, "");
      for (var vez = 0; vez < 2; vez++) bruta = bruta.replace(/^\S{1,2}\s{2,}/, "").replace(/^\S{1,2}\s+[—–]\s+/, "").replace(/\s{2,}[^\d\s]{1,2}$/, "").replace(/^[—–\-*·•\s]+|[\s:;.,]+$/g, "");
      bruta = bruta.replace(/^[^\wÀ-ú#]+/, "").replace(/^[^\d\s]\s+(?=\d{1,3}\s+\S)/, "");
      var colQ = bruta.match(/\S\s{3,}(\d{1,3})\s*$/);   /* quantidade em coluna de tabela */
      if (colQ) bruta = bruta.slice(0, bruta.length - colQ[0].length + 1);
      bruta = bruta.replace(/\s+/g, " ").trim().replace(/^[TtIl|!b](?=\s?[xX×]\s)/, "1");
      if (!bruta) return;
      var cab = (normNome(bruta).match(/\b(sku|produto|descricao|qtd|qtde|quantidade|codigo|item|valor|preco)\b/g) || []).length;
      if (cab >= 2 && !/\d/.test(bruta)) { nomePendente = ""; return; }
      if (!pedido) {
        var mp = bruta.match(/\b(?:pedido|venda|order|compra)\b.{0,12}?([A-Z]{0,4}\d[A-Z0-9.\-\/]{3,})/i) || bruta.match(/#\s?(\d{4,})/);
        if (mp && /\d/.test(mp[1])) { pedido = mp[1].replace(/[.\-\/]+$/, "").replace(/^[HhTt](?=\d{4,}$)/, ""); return; }
      }
      var mt = bruta.match(/\b(?:total\s*(?:de\s*)?(?:itens|pe[çc]as|unidades|produtos)|qtd\.?\s*total|quantidade\s*total|itens)\s*[:=]?\s*(\d{1,4})\b/i);
      if (mt && /total|itens/i.test(bruta) && !/R\$/.test(bruta)) { totalDoc = parseInt(mt[1], 10); nomePendente = ""; return; }
      if (PALAVRAS_FORA.test(bruta) && !/\b(sku|qtd|qtde|quantidade)\b/i.test(bruta)) { nomePendente = ""; return; }
      var linha = bruta.replace(/R\$\s*[\d.]+(,\d{2})?/gi, " ").replace(/\b\d{1,3}(\.\d{3})*,\d{2}\b/g, " ");
      var sku = "", qtd = colQ ? parseInt(colQ[1], 10) : null, m;
      /* quantidade antes do SKU ("2  TEN-BR-38  Tênis") */
      if (qtd === null && (m = linha.match(/^(\d{1,3})\s+(?=\S*[A-Za-z])/))) { qtd = parseInt(m[1], 10); linha = linha.slice(m[0].length); }
      /* SKU marcado, conhecido ou com cara de SKU */
      m = linha.match(/\b(?:sku|c[óo]d(?:igo)?|ref(?:er[êe]ncia)?)\.?\s*[:#]?\s*([A-Z0-9][A-Z0-9._\/-]{2,29})/i);
      if (m && (/[\d\-_.\/]/.test(m[1]) || m[1] === m[1].toUpperCase())) { sku = m[1]; linha = linha.replace(m[0], " "); }
      if (!sku) {
        linha.split(" ").some(function (t) { var k = codFrouxo(t); if (k.length >= 3 && conhecidos[k]) { sku = conhecidos[k].sku; linha = linha.replace(t, " "); return true; } return false; });
      }
      if (!sku) {
        m = linha.match(/\b([A-Z0-9]{2,}(?:[-_.\/][A-Z0-9]+)+)\b/) || linha.match(/\b(\d{8,14})\b/);
        if (m && /[A-Z]/.test(m[1]) || m && /^\d{8,14}$/.test(m[1])) { sku = m[1]; linha = linha.replace(m[0], " "); }
      }
      if (sku && conhecidos[codFrouxo(sku)]) sku = conhecidos[codFrouxo(sku)].sku;
      /* quantidade */
      var padroes = [/\b(?:qtd|qtde|quant(?:idade)?|qty)\.?\s*[:=]?\s*(\d{1,3})\b/i, /\b(\d{1,3})\s*(?:x|un|und|unid|unidades?|p[çc]s?)\b\.?/i, /\bx\s*(\d{1,3})\b/i, /^(\d{1,3})\s+(?=[A-Za-zÀ-ú])/, /\s[-–:=]\s?(\d{1,3})$/];
      for (var i = 0; i < padroes.length && qtd === null; i++) { m = linha.match(padroes[i]); if (m) { qtd = parseInt(m[1], 10); linha = linha.replace(m[0], " "); break; } }
      var nome = linha.replace(/\b(sku|c[óo]d(igo)?|ref|qtd|qtde|quan\w*|produto|descri[cç][aã]o|item|unidades?|unid|und|un|p[çc]s?)\b\.?:?/gi, " ").replace(/^[\s\-–•*·.:,;]+|[\s\-–•*·.:,;]+$/g, "").replace(/\s+/g, " ").replace(/;/g, ",").trim();
      nome = nome.replace(/^[—–\-\s]+/, "").replace(/\s[ÉÈÊÍÓÚÃÕÇ`´~^¨'"’”“]$/, "").trim();
      /* quantidade que sobrou no começo do nome ("2 Tênis Branco 38") */
      if (qtd === null && (m = nome.match(/^(\d{1,3})\s+(?=[A-Za-zÀ-ú])/))) { qtd = parseInt(m[1], 10); nome = nome.slice(m[0].length); }
      var letras = (nome.match(/[A-Za-zÀ-ú]/g) || []).length;
      if (letras < 3) nome = "";
      /* linha só com nome: guarda pra próxima (SKU/qtd embaixo) */
      if (!sku && qtd === null) { nomePendente = nome.split(" ").length >= 2 ? nome : ""; return; }
      /* linha só com quantidade: vale pro item anterior */
      if (!sku && !nome && qtd !== null) { if (itens.length && itens[itens.length - 1].qtdPadrao) { itens[itens.length - 1].qtd = qtd; itens[itens.length - 1].qtdPadrao = false; } return; }
      if (!nome && sku && conhecidos[codFrouxo(sku)]) nome = conhecidos[codFrouxo(sku)].nome;
      if (!nome && nomePendente) nome = nomePendente;
      nomePendente = "";
      if (!nome && !sku) return;
      if (!sku && qtd !== null && qtd > 50) return;
      var it = { sku: normCod(sku), nome: nome || sku, qtd: qtd === null || qtd < 1 ? 1 : Math.min(qtd, 999), qtdPadrao: qtd === null, conf: lo.conf, linha: idx + 1 };
      /* corrige pelo cadastro de códigos da loja: SKU parecido, ou nome parecido sem SKU */
      if (catalogo.length && !conhecidos[codFrouxo(it.sku)]) {
        var achou = it.sku ? maisParecido(catalogo, "ks", codFrouxo(it.sku), 0.34) : null;
        if (!achou) achou = maisParecido(catalogo, "kn", normNome(it.nome).replace(/[^a-z0-9]/g, ""), 0.3);
        if (achou) { it.sku = normCod(achou.sku); it.nome = achou.nome || it.nome; it.cadastro = true; }
      } else if (catalogo.length && conhecidos[codFrouxo(it.sku)] && conhecidos[codFrouxo(it.sku)].nome) it.nome = conhecidos[codFrouxo(it.sku)].nome;
      itens.push(it);
      if (lo.conf < 70) duvidas.push(it.nome);
    });
    var txt = itens.map(function (it) { return (it.sku ? it.sku + "; " : "") + it.nome + "; " + it.qtd; }).join("\n");
    var nota = 0;
    itens.forEach(function (it) { nota += Math.min(1, Math.max(0, (it.conf - 30) / 50)) + (it.sku ? 0.3 : 0) + (it.qtdPadrao ? 0 : 0.3); });
    if (pedido) nota += 0.3;
    return { pedido: pedido, texto: txt, itens: itens, duvidas: duvidas, nota: nota, total: totalDoc };
  }

  function chaveItem(it) { return it.sku ? "S:" + codFrouxo(it.sku) : "N:" + normNome(it.nome).replace(/[^a-z0-9]/g, ""); }
  function juntarLeituras(a, b) {
    var itens = a.itens.map(function (it) { return Object.assign({}, it); });
    b.itens.forEach(function (o) {
      var ko = chaveItem(o), kn = normNome(o.nome).replace(/[^a-z0-9]/g, "");
      var par = itens.filter(function (it) {
        if (chaveItem(it) === ko) return true;
        if (o.sku && it.sku && distancia(codFrouxo(o.sku), codFrouxo(it.sku)) <= 1) return true;
        var ki = normNome(it.nome).replace(/[^a-z0-9]/g, "");
        if (ki.length >= 6 && kn.length >= 6 && (ki.indexOf(kn) >= 0 || kn.indexOf(ki) >= 0)) return true;
        return ki.length > 3 && kn.length > 3 && distancia(ki, kn) / Math.max(ki.length, kn.length) <= 0.25;
      })[0];
      if (par) {
        if (par.qtdPadrao && !o.qtdPadrao) { par.qtd = o.qtd; par.qtdPadrao = false; }
        if (!par.sku && o.sku) par.sku = o.sku;
      } else if (o.conf >= 60 && (o.sku || !o.qtdPadrao)) itens.push(Object.assign({}, o));
    });
    var duvidas = itens.filter(function (it) { return it.conf < 70; }).map(function (it) { return it.nome; });
    var semQtd = itens.filter(function (it) { return it.qtdPadrao; }).map(function (it) { return it.nome; });
    /* "#" costuma virar 4, 1 ou H: se uma leitura é a outra com um caractere a mais na frente, fica a mais curta */
    var ped = a.pedido || b.pedido;
    if (a.pedido && b.pedido && a.pedido !== b.pedido) {
      var curto = a.pedido.length < b.pedido.length ? a.pedido : b.pedido, longo = curto === a.pedido ? b.pedido : a.pedido;
      if (longo.length > curto.length && longo.slice(-curto.length) === curto && /^[41HNrt#]+$/.test(longo.slice(0, longo.length - curto.length))) ped = curto;
    }
    return {
      pedido: ped, itens: itens, total: a.total !== null && a.total !== undefined ? a.total : b.total, duvidas: duvidas, semQtd: semQtd, bruto: a.bruto,
      texto: itens.map(function (it) { return (it.sku ? it.sku + "; " : "") + it.nome + "; " + it.qtd; }).join("\n")
    };
  }

  function linhasDoResultado(data) {
    var out = [];
    (data.blocks || []).forEach(function (b) { (b.paragraphs || []).forEach(function (p) { (p.lines || []).forEach(function (l) { out.push({ texto: l.text, conf: l.confidence }); }); }); });
    if (!out.length) String(data.text || "").split(/\n/).forEach(function (t) { out.push({ texto: t, conf: data.confidence || 0 }); });
    return out;
  }

  var ocrCancelado = false;
  $("in-foto-pedido").addEventListener("change", async function (ev) {
    var f = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    ocrCancelado = false;
    $("mo-t").textContent = "Lendo pedido";
    $("mo-lendo").classList.remove("hidden"); $("mo-revisar").classList.add("hidden");
    $("mo-prog").style.width = "5%"; $("mo-status").textContent = "Preparando a foto…";
    abrirModal("modal-ocr");
    try {
      var prep = await prepararFotoPedido(f);
      $("mo-img").src = prep.preview; $("mo-img").classList.remove("grande");
      ocrProg = function (m) {
        if (m.status === "recognizing text") { var pr = (ocrPasso + m.progress) / 3; $("mo-prog").style.width = Math.round(20 + pr * 80) + "%"; $("mo-status").textContent = "Lendo o texto… " + Math.round(pr * 100) + "%"; }
        else if (/load|initializ/.test(m.status || "")) { $("mo-prog").style.width = Math.round(5 + (m.progress || 0) * 15) + "%"; $("mo-status").textContent = "Carregando o leitor (só demora na 1ª vez)…"; }
      };
      var w = await obterOCR();
      if (/debug/.test(location.search)) window.__versoes = prep.versoes;
      /* 1) lê as duas versões (fundo claro e fundo escuro) em modo automático e fica com a melhor;
         2) relê a melhor em modo "bloco de texto", que pega colunas de tabela, e junta as duas leituras */
      var melhor = null, melhorV = null, versoes = prep.versoes, dbg = /debug/.test(location.search);
      async function ler(cv, modo) {
        await w.setParameters({ tessedit_pageseg_mode: modo });
        var rr = await w.recognize(cv, {}, { text: true, blocks: true });
        var e = extrairPedido(linhasDoResultado(rr.data)); e.bruto = rr.data.text || "";
        if (dbg) console.log("ocr-passo", modo, e.nota.toFixed(2), JSON.stringify(e.texto), JSON.stringify(e.bruto.slice(0, 300)));
        return e;
      }
      for (var vi = 0; vi < versoes.length; vi++) {
        ocrPasso = vi;
        var exV = await ler(versoes[vi], "3");
        if (ocrCancelado) return;
        if (!melhor || exV.nota > melhor.nota) { melhor = exV; melhorV = versoes[vi]; }
      }
      ocrPasso = 2;
      var bloco = await ler(melhorV, "6");
      if (ocrCancelado) return;
      var ex = juntarLeituras(melhor, bloco);
      $("mo-bruto").textContent = ex.bruto;
      $("mo-pedido").value = ex.pedido || $("in-pedido").value;
      $("mo-itens").value = ex.texto;
      var aviso = $("mo-aviso");
      if (!ex.itens.length) { aviso.textContent = "Não achei itens na foto. Tente com mais luz, o papel reto e perto, ou digite abaixo."; aviso.classList.remove("hidden"); }
      else {
        var av = [];
        if (ex.semQtd.length) av.push("Quantidade não encontrada (coloquei 1): " + ex.semQtd.join(", ") + ".");
        if (ex.duvidas.length) av.push("Leitura fraca em: " + ex.duvidas.join(", ") + ".");
        var soma = ex.itens.reduce(function (t, it) { return t + it.qtd; }, 0);
        if (ex.total && ex.total !== soma) av.unshift("O papel diz " + ex.total + " itens no total, mas li " + soma + ". Falta ou sobra item.");
        if (ex.pedido) av.push("Confira também o nº do pedido.");
        aviso.textContent = av.join(" ");
        aviso.classList.toggle("hidden", !av.length);
      }
      $("mo-t").textContent = ex.itens.length ? contar(ex.itens.length, "item lido", "itens lidos") : "Nada lido";
      $("mo-lendo").classList.add("hidden"); $("mo-revisar").classList.remove("hidden");
      pedidoFotoTmp = { lidos: ex.itens.length, texto: ex.texto };
    } catch (e) {
      try { console.error("ocr", e && (e.stack || e.message || e)); } catch (_) {}
      if (ocrCancelado) return;
      $("mo-prog").style.width = "0";
      $("mo-status").textContent = navigator.onLine === false && !ocrWorker ? "Sem internet: o leitor precisa ser baixado uma vez. Conecte e tente de novo, ou digite os itens." : "Não consegui ler a foto. Tente outra, ou digite os itens.";
    }
  });
  var pedidoFotoTmp = null;
  $("mo-img").addEventListener("click", function () { this.classList.toggle("grande"); });
  $("mo-cancelar").addEventListener("click", function () { ocrCancelado = true; pedidoFotoTmp = null; fecharModal("modal-ocr"); });
  $("mo-ok").addEventListener("click", function () {
    var r = parseItens($("mo-itens").value), aviso = $("mo-aviso");
    if (!r.itens.length || r.erros.length) { aviso.textContent = r.erros.length ? r.erros.join(" ") : "Pelo menos um item."; aviso.classList.remove("hidden"); return; }
    $("in-itens").value = $("mo-itens").value.trim();
    if ($("mo-pedido").value.trim()) $("in-pedido").value = $("mo-pedido").value.trim();
    pedidoFoto = { lidos: pedidoFotoTmp ? pedidoFotoTmp.lidos : 0, editado: !pedidoFotoTmp || pedidoFotoTmp.texto !== $("mo-itens").value.trim(), quando: Date.now() };
    pedidoFotoTmp = null;
    $("origem-foto").classList.remove("hidden");
    $("erro-setup").classList.add("hidden");
    fecharModal("modal-ocr");
  });
  $("in-itens").addEventListener("input", function () { if (!this.value.trim()) { pedidoFoto = null; $("origem-foto").classList.add("hidden"); pedidoCodigo = null; $("origem-codigo").classList.add("hidden"); avisoSetup(""); } });

  /* ================= pedido pelo código (QR ou barras) ================= */
  /* pedidos do dia importados do sistema da loja: { chave: { pedido, itens:[{codigo,nome,qtd}], extras:[], importado, conferido } } */
  var pedidosDia = lsGet("cs.pedidos", {});
  var pedidoCodigo = null;   /* { tipo: "lista"|"qr", pedido, lido } enquanto o formulário veio do código */
  function chavePed(v) { return String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+(?=\d)/, ""); }
  function salvarPedidosDia() { lsSet("cs.pedidos", pedidosDia); atualizarContPedidos(); }
  function atualizarContPedidos() {
    var n = Object.keys(pedidosDia).filter(function (k) { return !pedidosDia[k].alias && pedidosDia[k].itens; }).length;
    $("ped-cont").textContent = n ? n + (n === 1 ? " pedido" : " pedidos") : "";
  }
  function nomeDoCadastro(sku) {
    var k = normCod(sku), achou = "";
    Object.keys(mapa).some(function (e) { if (mapa[e] && normCod(mapa[e].sku) === k && mapa[e].nome) { achou = mapa[e].nome; return true; } return false; });
    return achou;
  }
  function eanDoCadastro(sku) {
    var k = normCod(sku), achou = "";
    Object.keys(mapa).some(function (e) { if (mapa[e] && normCod(mapa[e].sku) === k && /^\d{8,14}$/.test(e)) { achou = e; return true; } return false; });
    return achou;
  }
  function importarPedidosTexto(txt) {
    var grupos = {}, ordem = [], ignoradas = 0, col = null;
    String(txt || "").split(/\r?\n/).forEach(function (linha) {
      linha = linha.trim(); if (!linha) return;
      var sep = linha.indexOf(";") >= 0 ? ";" : (linha.indexOf("\t") >= 0 ? "\t" : ",");
      var c = linha.split(sep).map(function (x) { return x.trim().replace(/^"|"$/g, ""); });
      var nn = normNome(linha);
      if (/pedido|venda|order/.test(nn) && /(sku|produto|codigo|quantidade|qtd|ean|descricao)/.test(nn) && !/\d{3,}/.test(c[0] || "")) {
        /* cabeçalho: guarda a posição de cada coluna pelo nome */
        col = {};
        c.forEach(function (h, i) {
          h = normNome(h);
          if (col.ped === undefined && /pedido|venda|order/.test(h) && !/envio|nota|chave/.test(h)) col.ped = i;
          else if (col.ean === undefined && /\bean\b|gtin|barras/.test(h)) col.ean = i;
          else if (col.sku === undefined && /sku|^cod|referencia/.test(h)) col.sku = i;
          else if (col.nome === undefined && /produto|nome|descri/.test(h)) col.nome = i;
          else if (col.qtd === undefined && /qtd|quant/.test(h)) col.qtd = i;
          else if (col.out === undefined && /envio|nota|chave|outro|rastreio/.test(h)) col.out = i;
        });
        if (col.ped === undefined || (col.sku === undefined && col.nome === undefined)) col = null;
        return;
      }
      if (c.length < 3 || !c[0]) { ignoradas++; return; }
      var ped, sku, nome, qtd, eanI = "", outros;
      if (col) {
        ped = c[col.ped] || ""; sku = col.sku !== undefined ? c[col.sku] || "" : ""; nome = col.nome !== undefined ? c[col.nome] || "" : "";
        qtd = parseInt(String(col.qtd !== undefined ? c[col.qtd] || "1" : "1").replace(/[^\d]/g, ""), 10);
        eanI = col.ean !== undefined ? String(c[col.ean] || "").replace(/\D/g, "") : ""; outros = col.out !== undefined ? c[col.out] || "" : "";
      } else {
        /* sem cabeçalho: pedido; SKU; [EAN;] nome; quantidade; outros códigos */
        if (c.length >= 5 && /^\d{8,14}$/.test((c[2] || "").replace(/\s/g, ""))) { eanI = c[2].replace(/\s/g, ""); c.splice(2, 1); }
        ped = c[0]; sku = c[1] || ""; nome = c[2] || ""; qtd = parseInt(String(c[3] || "1").replace(/[^\d]/g, ""), 10); outros = c[4] || "";
        if (c.length === 3 && /^\d{1,4}$/.test(c[2])) { nome = ""; qtd = parseInt(c[2], 10); }
      }
      if (!eanI && sku) eanI = eanDoCadastro(sku);
      if (!sku && !nome) { ignoradas++; return; }
      if (isNaN(qtd) || qtd < 1) qtd = 1;
      if (!nome) nome = nomeDoCadastro(sku) || sku;
      var k = chavePed(ped);
      if (!k) { ignoradas++; return; }
      if (!grupos[k]) { grupos[k] = { pedido: ped, itens: [], extras: [] }; ordem.push(k); }
      grupos[k].itens.push({ codigo: normCod(sku), ean: eanI, nome: nome, qtd: Math.min(qtd, 999) });
      String(outros || "").split(/[\s|]+/).forEach(function (x) { var kx = chavePed(x); if (kx && grupos[k].extras.indexOf(kx) < 0) grupos[k].extras.push(kx); });
    });
    var agora = Date.now();
    ordem.forEach(function (k) {
      var g = grupos[k];
      pedidosDia[k] = { pedido: g.pedido, itens: g.itens, extras: g.extras, importado: agora, conferido: pedidosDia[k] && pedidosDia[k].conferido || null };
      g.extras.forEach(function (x) { if (x !== k) pedidosDia[x] = { alias: k }; });
    });
    salvarPedidosDia();
    return { pedidos: ordem.length, itens: ordem.reduce(function (t, k) { return t + grupos[k].itens.length; }, 0), ignoradas: ignoradas };
  }
  $("btn-pedidos-importar").addEventListener("click", function () {
    var r = importarPedidosTexto($("in-pedidos").value);
    $("pedidos-status").textContent = r.pedidos ? contar(r.pedidos, "pedido importado", "pedidos importados") + " (" + contar(r.itens, "linha", "linhas") + ")" + (r.ignoradas ? " · " + contar(r.ignoradas, "linha ignorada", "linhas ignoradas") : "") + "." : "Nenhum pedido encontrado. Use: pedido; SKU; nome; quantidade.";
    if (r.pedidos) $("in-pedidos").value = "";
  });
  $("in-pedidos-arq").addEventListener("change", function (ev) {
    var f = ev.target.files && ev.target.files[0]; ev.target.value = "";
    if (!f) return;
    var lr = new FileReader();
    lr.onload = function () { $("in-pedidos").value = String(lr.result || ""); $("btn-pedidos-importar").click(); };
    lr.readAsText(f);
  });
  $("btn-pedidos-apagar").addEventListener("click", function () {
    doisToques(this, "Toque de novo pra apagar os pedidos importados", function () {
      pedidosDia = {}; salvarPedidosDia(); $("pedidos-status").textContent = "Pedidos importados apagados.";
    });
  });

  /* o que veio no código: lista de itens (QR) ou só um número pra procurar nos pedidos do dia */
  function itensDoQR(txt) {
    var t = String(txt || "").trim(), pedido = "", itens = [];
    if (/^[\[{]/.test(t)) {
      try {
        var j = JSON.parse(t), lista = Array.isArray(j) ? j : (j.itens || j.items || j.produtos || null);
        if (!Array.isArray(j)) pedido = String(j.pedido || j.order || j.numero || j.venda || j.order_id || "");
        if (Array.isArray(lista)) lista.forEach(function (it) {
          var sku = it.sku || it.codigo || it.cod || "", q = parseInt(it.qtd || it.quantidade || it.qty || it.quantity || 1, 10);
          var nome = it.nome || it.produto || it.name || it.descricao || nomeDoCadastro(sku) || sku;
          var eanJ = String(it.ean || it.gtin || it.ean13 || it.codigo_barras || "").replace(/\D/g, "");
          if (sku || nome) itens.push({ codigo: normCod(sku), ean: eanJ, nome: String(nome), qtd: isNaN(q) || q < 1 ? 1 : Math.min(q, 999) });
        });
      } catch (e) {}
      return itens.length ? { pedido: pedido, itens: itens } : null;
    }
    if (!/[\n|;]/.test(t)) return null;
    var temLinhas = /\n/.test(t);
    var partes = t.split(temLinhas ? /\r?\n/ : /\|/).map(function (x) { return x.trim(); }).filter(Boolean), resto = [];
    partes.forEach(function (x, i) {
      var mp = x.match(/^(?:pedido|venda|order|n[º°o])\s*[:#]?\s*(.+)$/i) || x.match(/^p\s*[:#]\s*(.+)$/i);
      if (mp) { pedido = mp[1].trim(); return; }
      var cmp = x.match(/^([A-Z0-9][A-Z0-9._\/-]{1,29})\s*[*x:=]\s*(\d{1,3})$/i);   /* SKU*2 */
      if (cmp) { resto.push(cmp[1] + "; " + (nomeDoCadastro(cmp[1]) || cmp[1]) + "; " + cmp[2]); return; }
      if (i === 0 && !/;/.test(x) && partes.length > 1) { pedido = x; return; }
      resto.push(x);
    });
    /* só linhas "a; b; c" vão pro leitor de lista; texto de documento vai pro leitor de colunas */
    var estruturado = resto.length && resto.every(function (x) { return /;/.test(x); });
    if (!estruturado) {
      var doc = itensDoDocumento(resto);
      return doc.itens.length ? { pedido: pedido, itens: doc.itens, semQtd: doc.semQtd } : null;
    }
    var r = parseItens(resto.join("\n"));
    if (!r.itens.length || r.erros.length) return null;
    r.itens.forEach(function (it) { if (it.codigo && (!it.nome || it.nome === it.codigo)) it.nome = nomeDoCadastro(it.codigo) || it.nome; });
    return { pedido: pedido, itens: r.itens };
  }
  /* linha de documento: "Camiseta Preta M  CAM-PRE-M  7891000000014  1  R$ 34,90" (espaço, tab ou ;) */
  function ehSkuToken(x) {
    if (!x || x.length < 3 || x.length > 30 || /^\d{1,2}\/\d{1,2}/.test(x) || /^R\$/i.test(x)) return false;
    var u = normCod(x);
    if (buscarMapaSku(u)) return true;
    return /^(?=.*[A-Z])[A-Z0-9]+(?:[-_.][A-Z0-9]+)+$/.test(u) || /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{4,}$/.test(u);
  }
  function buscarMapaSku(u) { for (var k in mapa) if (mapa[k] && normCod(mapa[k].sku) === u) return mapa[k]; return null; }
  function itensDoDocumento(linhas) {
    var itens = [], semQtd = 0;
    linhas.forEach(function (x) {
      var junto = normNome(x);
      if (/^[a-zà-ú ]{2,25}:\s/i.test(x) && !/;|\t/.test(x)) return;                  /* "Cliente: Maria" */
      if (/\b(sku|qtd|quantidade|produto|descricao)\b/.test(junto) && !/\d{8,14}/.test(x)) return;  /* cabeçalho */
      var cel = /\t|;/.test(x) ? x.split(/\t|;/).map(function (c) { return c.trim(); }).filter(Boolean) : x.split(/\s+/);
      var iE = -1, iS = -1, k;
      for (k = 0; k < cel.length; k++) { var dg = cel[k].replace(/\s/g, ""); if (iE < 0 && /^\d{8,14}$/.test(dg) && (eanValido(dg) || dg.length === 13)) iE = k; }
      for (k = 0; k < cel.length; k++) if (k !== iE && iS < 0 && ehSkuToken(cel[k])) iS = k;
      if (iE < 0 && iS < 0) return;
      var fim = Math.max(iE, iS), q = 0;
      for (k = fim + 1; k < cel.length; k++) {
        if (/^R\$|,\d{2}$|\.\d{2}$/i.test(cel[k])) break;                            /* preço: para */
        if (/^\d{1,3}$/.test(cel[k])) { q = parseInt(cel[k], 10); break; }
      }
      var ini = Math.min(iE < 0 ? 99 : iE, iS < 0 ? 99 : iS);
      var nome = cel.slice(0, ini).join(" ").trim();
      var sku = iS >= 0 ? normCod(cel[iS]) : "", ean = iE >= 0 ? cel[iE].replace(/\s/g, "") : "";
      if (!nome) { var m = ean ? buscarMapa(ean) : null; nome = (m && m.nome) || nomeDoCadastro(sku) || sku || ean; }
      if (!q) { q = 1; semQtd++; }
      itens.push({ codigo: sku || ean, ean: ean, nome: nome, qtd: Math.min(q, 999) });
    });
    return { itens: itens, semQtd: semQtd };
  }
  function candidatosDoCodigo(txt) {
    var t = String(txt || "").trim(), c = [];
    function add(v) { var k = chavePed(v); if (k && k.length >= 3 && c.indexOf(k) < 0) c.push(k); }
    add(t);
    if (/^[\[{]/.test(t)) { try { var j = JSON.parse(t); Object.keys(j).forEach(function (k) { if (typeof j[k] !== "object") add(j[k]); }); } catch (e) {} }
    var url = t.match(/[?&](?:pedido|order|id|venda|p|chNFe)=([^&#]+)/i); if (url) add(decodeURIComponent(url[1]));
    var d44 = t.replace(/\D/g, "");
    if (d44.length === 44) add(d44.slice(25, 34));   /* chave da NF-e: número da nota */
    (t.match(/[A-Z]*\d[\dA-Z-]{3,}/gi) || []).forEach(add);
    return c;
  }
  function acharPedido(txt) {
    var cs = candidatosDoCodigo(txt);
    for (var i = 0; i < cs.length; i++) {
      var p = pedidosDia[cs[i]];
      if (p && p.alias) p = pedidosDia[p.alias];
      if (p && p.itens) return p;
    }
    return null;
  }
  function textoItens(itens) { return itens.map(function (it) { return (it.codigo ? it.codigo + "; " : "") + (it.ean ? it.ean + "; " : "") + it.nome.replace(/;/g, ",") + "; " + it.qtd; }).join("\n"); }
  function avisoSetup(msg) { var a = $("aviso-setup"); a.textContent = msg || ""; a.classList.toggle("hidden", !msg); }
  function usarCodigoPedido(txt) {
    txt = String(txt || "").trim();
    if (!txt) return;
    var q = itensDoQR(txt), p = q ? null : acharPedido(txt);
    pedidoFoto = null; $("origem-foto").classList.add("hidden"); $("erro-setup").classList.add("hidden");
    if (q || p) {
      var itens = q ? q.itens : p.itens, ped = q ? q.pedido : p.pedido;
      $("in-itens").value = textoItens(itens);
      if (ped) $("in-pedido").value = ped;
      if (q && q.pedido && pedidosDia[chavePed(q.pedido)]) p = pedidosDia[chavePed(q.pedido)];
      pedidoCodigo = { tipo: q ? "qr" : "lista", pedido: ped || "", lido: txt.slice(0, 80), chave: q ? chavePed(q.pedido || "") : chavePed(p.pedido) };
      $("origem-codigo").textContent = (q ? "Itens lidos do QR code" : "Pedido " + p.pedido + " puxado da lista do dia") + " · confira e comece";
      $("origem-codigo").classList.remove("hidden");
      var conf = p && p.conferido;
      avisoSetup(conf ? "Atenção: este pedido já foi conferido em " + dataHora(conf.quando) + " por " + conf.quem + ". Confira se não é envio em dobro." : (q && q.semQtd ? "Não achei a quantidade de " + q.semQtd + (q.semQtd > 1 ? " itens" : " item") + " (coloquei 1). Confira antes de começar." : ""));
      somCerto(); vibrar(60);
    } else {
      pedidoCodigo = null; $("origem-codigo").classList.add("hidden");
      var cs = candidatosDoCodigo(txt);
      if (!$("in-pedido").value.trim() && cs.length) $("in-pedido").value = cs[0].length <= 20 ? txt.length <= 20 ? txt : cs[0] : cs[0];
      var nPed = Object.keys(pedidosDia).length;
      avisoSetup("Li o código " + (txt.length > 40 ? txt.slice(0, 40) + "…" : txt) + ", mas " + (nPed ? "esse pedido não está nos pedidos do dia." : "não há pedidos do dia importados.") + " Importe a lista em “Pedidos do dia”, ou use a foto do pedido.");
      if (!nPed) $("det-pedidos").open = true;
      somPergunta();
    }
  }

  /* câmera só pra ler o código do pedido: fecha no primeiro código lido */
  var cpStream = null, cpTimer = null, cpZX = null, cpAtivo = false;
  function fecharLeitorPedido() {
    cpAtivo = false;
    if (cpTimer) clearTimeout(cpTimer); cpTimer = null;
    if (cpZX) { try { cpZX.reset(); } catch (e) {} cpZX = null; }
    if (cpStream) { cpStream.getTracks().forEach(function (t) { t.stop(); }); cpStream = null; }
    $("cp-video").srcObject = null;
    $("cam-pedido").classList.add("hidden");
    modalAberto = false;
  }
  function lidoPedido(txt) { if (!cpAtivo) return; fecharLeitorPedido(); usarCodigoPedido(txt); }
  async function abrirLeitorPedido() {
    if (cameraLigada) pararCamera();
    $("cam-pedido").classList.remove("hidden"); modalAberto = true; cpAtivo = true;
    $("cp-numero").value = ""; $("cp-status").textContent = "Abrindo a câmera…";
    var video = $("cp-video"), cons = { video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false };
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("sem-camera");
      var det = null;
      if ("BarcodeDetector" in window) {
        try {
          var sup = await window.BarcodeDetector.getSupportedFormats();
          var f = ["qr_code", "code_128", "code_39", "ean_13", "ean_8", "itf", "pdf417", "data_matrix", "aztec", "codabar", "upc_a"].filter(function (x) { return sup.indexOf(x) >= 0; });
          if (f.indexOf("qr_code") >= 0) det = new window.BarcodeDetector({ formats: f });
        } catch (e) { det = null; }
      }
      if (det) {
        cpStream = await navigator.mediaDevices.getUserMedia(cons);
        if (!cpAtivo) { fecharLeitorPedido(); return; }
        video.srcObject = cpStream; await video.play();
        $("cp-status").textContent = "Aponte para o QR code ou o código de barras";
        var loop = async function () {
          if (!cpAtivo) return;
          try { if (video.readyState >= 2) { var a = await det.detect(video); if (a && a.length && a[0].rawValue) { lidoPedido(a[0].rawValue); return; } } } catch (e) {}
          if (cpAtivo) cpTimer = setTimeout(loop, 120);
        };
        loop();
      } else if (window.ZXing && window.ZXing.BrowserMultiFormatReader) {
        /* iPhone: ZXing lê barras e QR; o jsQR roda junto porque pega QR pequeno que o ZXing às vezes perde */
        try { if (!window.jsQR) await carregarScript("vendor/jsqr.js"); } catch (e) {}
        cpZX = new window.ZXing.BrowserMultiFormatReader(null, 150);
        await cpZX.decodeFromConstraints(cons, video, function (res) { if (res && cpAtivo) lidoPedido(res.getText()); });
        if (cpAtivo) $("cp-status").textContent = "Aponte para o QR code ou o código de barras";
        if (window.jsQR) {
          var cq = document.createElement("canvas"), cqx = cq.getContext("2d", { willReadFrequently: true });
          var loopQR = function () {
            if (!cpAtivo) return;
            try {
              if (video.readyState >= 2 && video.videoWidth) {
                var kq = Math.min(1, 900 / Math.max(video.videoWidth, video.videoHeight));
                cq.width = Math.round(video.videoWidth * kq); cq.height = Math.round(video.videoHeight * kq);
                cqx.drawImage(video, 0, 0, cq.width, cq.height);
                var dq = cqx.getImageData(0, 0, cq.width, cq.height), rq = window.jsQR(dq.data, cq.width, cq.height, { inversionAttempts: "attemptBoth" });
                if (rq && rq.data) { lidoPedido(rq.data); return; }
              }
            } catch (e) {}
            if (cpAtivo) cpTimer = setTimeout(loopQR, 250);
          };
          loopQR();
        }
      } else throw new Error("sem-leitor");
    } catch (err) {
      if (!cpAtivo) return;
      if (cpStream) { cpStream.getTracks().forEach(function (t) { t.stop(); }); cpStream = null; }
      $("cp-status").textContent = (err && err.message === "sem-leitor" ? "Este navegador não lê código." : motivoFalhaCamera(err)) + " Digite o nº do pedido abaixo.";
      $("cp-numero").focus();
    }
  }
  $("btn-cod-pedido").addEventListener("click", function () { garantirAudio(); comPermissao(abrirLeitorPedido); });
  $("cp-fechar").addEventListener("click", fecharLeitorPedido);
  $("cp-ok").addEventListener("click", function () { var v = $("cp-numero").value.trim(); if (!v) return; cpAtivo = true; lidoPedido(v); });
  $("cp-numero").addEventListener("keydown", function (e) { if (e.key === "Enter") $("cp-ok").click(); });
  atualizarContPedidos();

  /* ================= gerador de QR dos pedidos ================= */
  /* conteúdo: "P:4410" e uma linha por item "SKU;EAN;descrição;qtd" (o leitor do app entende esse formato) */
  function textoQR(p) {
    var l = ["P:" + p.pedido];
    p.itens.forEach(function (it) {
      var nome = String(it.nome || "").replace(/[;\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
      var ean = it.ean || eanDoCadastro(it.codigo);
      l.push([it.codigo || "", ean || "", nome || it.codigo, it.qtd].filter(function (x, i) { return i !== 1 || x; }).join(";"));
    });
    return l.join("\n");
  }
  function svgQR(texto) {
    if (qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs["UTF-8"]) qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
    var q = qrcode(0, texto.length > 1200 ? "L" : "M");
    q.addData(texto, "Byte"); q.make();
    return { svg: q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }), modulos: q.getModuleCount() };
  }
  async function abrirFolhaQR() {
    var ks = Object.keys(pedidosDia).filter(function (k) { return !pedidosDia[k].alias && pedidosDia[k].itens; });
    if (!ks.length) { $("pedidos-status").textContent = "Importe os pedidos do dia primeiro."; return; }
    if (!window.qrcode) { try { await carregarScript("vendor/qrcode-gen.js"); } catch (e) { $("pedidos-status").textContent = "Não consegui carregar o gerador de QR. Conecte à internet uma vez e tente de novo."; return; } }
    var semEan = 0, html = ks.map(function (k) {
      var p = pedidosDia[k], txt = textoQR(p), r, un = p.itens.reduce(function (t, it) { return t + it.qtd; }, 0);
      p.itens.forEach(function (it) { if (!(it.ean || eanDoCadastro(it.codigo))) semEan++; });
      try { r = svgQR(txt); } catch (e) { r = null; }
      var alerta = !r ? "Pedido grande demais pra um QR: use o código de barras + Pedidos do dia." :
        r.modulos > 77 ? "QR grande: imprima com pelo menos 6 cm." : r.modulos > 57 ? "Imprima com pelo menos 4 cm." : "";
            return '<div class="fq-card' + (r && r.modulos > 77 ? " fq-grande" : "") + '" data-k="' + esc(k) + '"><h3>'  + esc(p.pedido) + "</h3>" +
        '<div class="fq-sub">' + contar(p.itens.length, "item", "itens") + " · " + contar(un, "unidade", "unidades") + "</div>" +
        (p.conferido ? '<div class="fq-feito">✓ Já conferido em ' + esc(dataHora(p.conferido.quando)) + " por " + esc(p.conferido.quem) + "</div>" : "") +
        '<div class="fq-qr">' + (r ? r.svg : "") + "</div>" +
        (alerta ? '<div class="fq-alerta">' + esc(alerta) + "</div>" : "") +
        "<ul>" + p.itens.map(function (it) { return "<li>" + it.qtd + " × " + esc(it.nome) + (it.codigo ? " · " + esc(it.codigo) : "") + "</li>"; }).join("") + "</ul></div>";
    }).join("");
    $("fq-grade").innerHTML = html;
    $("fq-nota").textContent = contar(ks.length, "pedido", "pedidos") + ". Toque num QR pra mostrar grande na tela." +
      (semEan ? " " + contar(semEan, "item está", "itens estão") + " sem EAN: o app vai perguntar o vínculo na primeira bipagem." : " Todos os itens com EAN.");
    $("folha-qr").classList.remove("hidden"); modalAberto = true;
  }
  $("btn-gerar-qr").addEventListener("click", abrirFolhaQR);
  $("fq-fechar").addEventListener("click", function () { $("folha-qr").classList.add("hidden"); modalAberto = false; });
  $("fq-imprimir").addEventListener("click", function () { window.print(); });
  $("fq-grade").addEventListener("click", function (ev) {
    var c = ev.target.closest(".fq-card"); if (!c) return;
    var z = c.classList.contains("zoom");
    document.querySelectorAll(".fq-card.zoom").forEach(function (x) { x.classList.remove("zoom"); });
    if (!z) c.classList.add("zoom");
  });

  /* ================= 2 · conferência ================= */
  function totalQtd() { return state.itens.reduce(function (s, i) { return s + i.qtd; }, 0); }
  function totalConf() { return state.itens.reduce(function (s, i) { return s + i.conferidos; }, 0); }
  function tudoConferido() { return state.itens.length > 0 && state.itens.every(function (i) { return i.conferidos >= i.qtd; }); }
  function proximoIdx() { for (var i = 0; i < state.itens.length; i++) if (state.itens[i].conferidos < state.itens[i].qtd) return i; return -1; }
  function semBipagem(it) { return it.digitados + it.manuais.length + it.testes; }
  function contagem(itens) {
    return itens.reduce(function (c, i) {
      c.bipados += i.bipados; c.digitados += i.digitados; c.manuais += i.manuais.length; c.testes += i.testes; c.total += i.qtd; c.vinculados += i.vinculados;
      return c;
    }, { bipados: 0, digitados: 0, manuais: 0, testes: 0, total: 0, vinculados: 0 });
  }

  function marcasItem(it) {
    var m = [];
    if (it.vinculados) m.push("vínculo novo");
    if (it.digitados) m.push("digitado" + (it.digitados > 1 ? " ×" + it.digitados : ""));
    it.manuais.forEach(function (x) { m.push("sem bipar: " + x); });
    if (it.testes) m.push("simulado" + (it.testes > 1 ? " ×" + it.testes : ""));
    return m.length ? '<div class="marcas">' + esc(m.join(" · ")) + "</div>" : "";
  }
  function badgesItem(it) {
    var b = [];
    if (it.bipados) b.push('<span class="badge bipado">✓ Bipado' + (it.bipados > 1 ? " ×" + it.bipados : "") + "</span>");
    if (it.vinculados) b.push('<span class="badge manual">Vínculo novo confirmado' + (it.vinculados > 1 ? " ×" + it.vinculados : "") + "</span>");
    if (it.digitados) b.push('<span class="badge manual">Digitado' + (it.digitados > 1 ? " ×" + it.digitados : "") + "</span>");
    it.manuais.forEach(function (m) { b.push('<span class="badge manual">⚠ Sem bipar: ' + esc(m) + "</span>"); });
    if (it.testes) b.push('<span class="badge manual">Simulação' + (it.testes > 1 ? " ×" + it.testes : "") + "</span>");
    return b.length ? '<div class="badges">' + b.join("") + "</div>" : "";
  }

  function renderCheck() {
    $("check-pedido").textContent = state.pedido;
    $("check-quem").textContent = "Conferindo: " + state.quem;
    var tot = totalQtd(), conf = totalConf(), pi = proximoIdx(), c = contagem(state.itens);
    $("progresso-fill").style.width = (tot ? Math.round(conf / tot * 100) : 0) + "%";
    $("progresso-txt").innerHTML = conf + " de " + tot + (pi >= 0 ? " <span>· próximo: " + esc(state.itens[pi].nome) + "</span>" : " <span>· completo</span>");
    var semLeitura = c.manuais + c.digitados;
    var av = $("aviso-manual");
    if (c.manuais > 1 || semLeitura > 1) {
      av.textContent = contar(semLeitura, "unidade conferida", "unidades conferidas") + " sem bipar";
      av.classList.remove("hidden");
    } else av.classList.add("hidden");
    $("btn-desfazer").disabled = !state.historico.length || !!state.travado;
    $("simulacao").classList.toggle("hidden", !state.exemplo);

    $("lista-itens").innerHTML = state.itens.map(function (it, idx) {
      var feito = it.conferidos >= it.qtd, ehProx = idx === pi, mk = marcasItem(it);
      return '<div class="item' + (feito ? " feito" : ehProx ? " proximo" : "") + '">' +
        '<div class="bola">' + (feito ? "✓" : idx + 1) + "</div>" +
        '<div class="info"><div class="nome">' + esc(it.nome) + "</div>" +
        '<div class="cod">' + (it.codigo ? esc(it.codigo) : "sem código") + (it.ean ? " · EAN " + esc(it.ean) : "") + "</div>" + mk +
        (!feito ? '<button class="btn-manual" type="button" data-manual="' + idx + '">Sem bipar</button>' : "") + "</div>" +
        '<div class="qtd">' + it.conferidos + "/" + it.qtd + "</div></div>";
    }).join("");

    var btnFoto = $("btn-foto"), motivo = $("motivo-foto");
    btnFoto.disabled = !tudoConferido() || !!state.travado;
    motivo.textContent = tudoConferido() ? "" : "Faltam " + contar(tot - conf, "unidade", "unidades");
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
    var ct = document.querySelector("#video-box .contador"); if (ct) ct.remove();
  }
  function mostrarContador(txt) {
    var box = $("video-box"), ct = box.querySelector(".contador");
    if (!ct) { ct = document.createElement("div"); ct.className = "contador"; box.appendChild(ct); }
    ct.textContent = txt;
  }

  /* ---------- trava ---------- */
  var cameraAntesDaTrava = false;
  function travar(tipo, cod, nome, sku, motivo) {
    if (state.travado) return;
    state.travado = { tipo: tipo, codigo: cod, nome: nome || "", sku: sku || "", motivo: motivo || "", quando: Date.now() };
    state.erros.push({ tipo: tipo, codigo: cod, nome: nome || "", sku: sku || "", motivo: motivo || "", quando: Date.now(), liberadoPor: "", liberadoEm: null });
    logar("trava", (tipo === "quantidade" ? "Unidade a mais" : "Item errado") + ": " + (nome || cod) + (cod ? " [" + cod + "]" : "") + (motivo ? " (" + motivo + ")" : ""));
    cameraAntesDaTrava = cameraLigada;
    pararCamera();
    somErro(); vibrar([160, 70, 260]);
    renderCheck();
  }
  function renderTrava() {
    var t = state.travado, el = $("trava");
    document.body.classList.toggle("locked", !!t);
    if (!t) { el.classList.add("hidden"); return; }
    var qtd = t.tipo === "quantidade";
    $("trava-t").textContent = qtd ? "Unidade a mais" : "Item errado";
    $("btn-tirei").textContent = qtd ? "Tirei a unidade a mais" : "Tirei o item errado da caixa";
    $("trava-nome").textContent = t.nome || "Produto não cadastrado";
    $("trava-sku").textContent = [t.sku ? "SKU " + t.sku : "", t.codigo && t.codigo !== t.sku ? "código " + t.codigo : ""].filter(Boolean).join(" · ");
    $("trava-extra").textContent = t.motivo;
    var falt = state.itens.filter(function (i) { return i.conferidos < i.qtd; });
    $("trava-espera").innerHTML = falt.length ? falt.map(function (i) {
      return "<div>• " + esc(i.nome) + (i.codigo ? " (" + esc(i.codigo) + ")" : "") + " · falta " + (i.qtd - i.conferidos) + "</div>";
    }).join("") : "Todos os itens já estão completos: o que você bipou é sobra.";
    el.classList.remove("hidden");
  }
  $("btn-tirei").addEventListener("click", function () {
    if (!state.travado) return;
    garantirAudio();
    var e = state.erros[state.erros.length - 1];
    if (e && !e.liberadoEm) { e.liberadoPor = state.quem; e.liberadoEm = Date.now(); }
    logar("liberou", "Trava liberada por " + state.quem + " (retirou " + (state.travado.nome || state.travado.codigo) + ")");
    state.travado = null;
    mostrarFeedback("ok", "Liberado", "Continue bipando.");
    renderCheck();
    if (cameraAntesDaTrava) ligarCamera();
  });

  /* ---------- registrar ---------- */
  /* fonte: camera | digitado | manual | teste; vinc = unidade contada no ato de confirmar vínculo novo */
  function registrarCerto(idx, fonte, extra) {
    if (state.travado) return;
    extra = extra || {};
    var it = state.itens[idx];
    it.conferidos++;
    if (fonte === "camera") it.bipados++;
    else if (fonte === "digitado") it.digitados++;
    else if (fonte === "manual") it.manuais.push(extra.motivo);
    else if (fonte === "teste") it.testes++;
    if (extra.vinc) it.vinculados++;
    state.historico.push({ idx: idx, fonte: fonte, vinc: !!extra.vinc });
    if (fonte === "digitado") logar("digitado", "Código digitado: " + extra.cod + " → " + it.nome);
    if (fonte === "manual") logar("manual", "Sem bipar: " + it.nome + " (" + extra.motivo + ")");
    somCerto(); vibrar(60);
    var pi = proximoIdx();
    var como = { camera: "Bipado", digitado: "Digitado", manual: "Sem bipar", teste: "Simulação" }[fonte] + (extra.vinc ? " · vínculo novo" : "");
    var mais = "";
    mostrarFeedback("ok", "✓ " + it.conferidos + " de " + it.qtd,
      '<span class="grande">' + esc(it.nome) + '</span><span class="sku">' + esc(it.codigo || "sem código") + " · " + como + "</span>" + mais +

      "");
    $("video-feedback").textContent = "✓ " + it.nome + " · " + it.conferidos + " de " + it.qtd;
    mostrarContador(it.conferidos + " de " + it.qtd);
    renderCheck();
  }

  /* -2 desconhecido · -1 conhecido e fora do pedido · >=0 índice do item */
  function itemDoPedido(cod) {
    for (var i = 0; i < state.itens.length; i++) if (state.itens[i].codigo && state.itens[i].codigo === cod) return i;
    /* EAN que veio no próprio pedido (QR com SKU;EAN;descrição) vale antes do cadastro */
    for (var e = 0; e < state.itens.length; e++) if (state.itens[e].ean && state.itens[e].ean === cod) return e;
    var m = buscarMapa(cod);
    if (!m) return -2;
    for (var j = 0; j < state.itens.length; j++) {
      var it = state.itens[j];
      if (m.sku && it.codigo && it.codigo === normCod(m.sku)) return j;
      if ((!m.sku || !it.codigo) && normNome(it.nome) === normNome(m.nome)) return j;
    }
    return -1;
  }

  /* QR do item ("SKU;EAN;nome;qtd", JSON ou texto) traz vários campos: usa o que for código de produto */
  function extrairCodigoProduto(bruto) {
    var t = String(bruto || "").trim();
    if (!/[;\n\t|,{}\s]/.test(t)) return t;
    var toks = [];
    if (/^[\[{]/.test(t)) { try { var j = JSON.parse(t); (Array.isArray(j) ? j : [j]).forEach(function (o) { if (o && typeof o === "object") Object.keys(o).forEach(function (k) { if (typeof o[k] !== "object") toks.push(String(o[k])); }); }); } catch (e) {} }
    t.split(/[;\r\n\t|,{}"\[\]\s]+|:\s*/).forEach(function (x) { if (x) toks.push(x); });
    toks = toks.map(normCod).filter(function (x) { return x.length >= 3; });
    var i;
    if (state) for (i = 0; i < toks.length; i++) if (itemDoPedido(toks[i]) >= 0) return toks[i];
    for (i = 0; i < toks.length; i++) if (eanValido(toks[i])) return toks[i];
    for (i = 0; i < toks.length; i++) if (buscarMapa(toks[i])) return toks[i];
    return t;
  }
  function conferirCodigo(bruto, fonte) {
    if (bloqueado()) return;
    var cod = normCod(extrairCodigoProduto(bruto));
    if (!cod) return;
    var idx = itemDoPedido(cod);
    /* todo item do pedido veio com EAN: código desconhecido não é de nenhum deles, trava em vez de perguntar */
    if (idx === -2 && state.itens.length && state.itens.every(function (i) { return i.ean; })) { travar("errado", cod, "", "", "código não é de nenhum item deste pedido"); return; }
    if (idx === -2) { abrirVinculo(cod, fonte); return; }
    if (idx === -1) {
      var m = buscarMapa(cod);
      travar("errado", cod, m.nome, m.sku, "não está neste pedido");
      return;
    }
    var it = state.itens[idx];
    if (it.conferidos >= it.qtd) { travar("quantidade", cod, it.nome, it.codigo, "o pedido pede " + it.qtd + " e já está completo"); return; }
    registrarCerto(idx, fonte, { cod: cod });
  }

  /* ---------- digitar: só SKU/EAN, nunca o nome ---------- */
  function erroCodigo(msg) { var e = $("erro-codigo"); e.textContent = msg; e.classList.toggle("hidden", !msg); }
  $("btn-codigo").addEventListener("click", function () {
    if (bloqueado()) return;
    garantirAudio();
    var bruto = $("in-codigo").value.trim();
    if (!bruto) { $("in-codigo").focus(); return; }
    var ehCodigo = state.itens.some(function (i) { return (i.codigo && normCod(i.codigo) === normCod(bruto)) || (i.ean && i.ean === normCod(bruto)); });
    var ehNome = !ehCodigo && state.itens.some(function (i) { return normNome(i.nome) === normNome(bruto) || normCod(i.nome) === normCod(bruto); });
    if (/\s/.test(bruto) || ehNome) { erroCodigo("Digite só o SKU ou o EAN da etiqueta, sem espaços. Nome do produto não vale como conferência."); return; }
    if (!/^[A-Z0-9][A-Z0-9._\-\/]{2,}$/.test(normCod(bruto))) { erroCodigo("Isso não parece um código. Use letras, números e hífen, no mínimo 3 caracteres."); return; }
    erroCodigo("");
    conferirCodigo(bruto, "digitado");
    $("in-codigo").value = "";
  });
  $("in-codigo").addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); $("btn-codigo").click(); } });
  document.querySelectorAll("[data-simula]").forEach(function (btn) {
    btn.addEventListener("click", function () { garantirAudio(); conferirCodigo(btn.getAttribute("data-simula"), "teste"); });
  });

  /* desfazer tira a última unidade contada; nunca apaga erro travado nem o registro interno */
  $("btn-desfazer").addEventListener("click", function () {
    if (bloqueado()) return;
    var u = state.historico.pop();
    if (!u) return;
    var it = state.itens[u.idx];
    it.conferidos = Math.max(0, it.conferidos - 1);
    if (u.fonte === "camera") it.bipados--; else if (u.fonte === "digitado") it.digitados--;
    else if (u.fonte === "manual") it.manuais.pop(); else if (u.fonte === "teste") it.testes--;
    if (u.vinc) it.vinculados--;
    logar("desfazer", "Desfez 1 unidade de " + it.nome + " (" + u.fonte + ")" + (u.vinc ? "; o vínculo do código continua salvo" : ""));
    mostrarFeedback("ok", "Desfeito", esc(it.nome) + " · " + it.conferidos + " de " + it.qtd);
    renderCheck();
  });

  /* ---------- trocar quem confere ---------- */
  $("btn-trocar-quem").addEventListener("click", function () {
    if (bloqueado()) return;
    $("mq-nome").value = "";
    abrirModal("modal-quem"); $("mq-nome").focus();
  });
  $("mq-cancelar").addEventListener("click", function () { fecharModal("modal-quem"); });
  $("mq-ok").addEventListener("click", function () {
    var n = $("mq-nome").value.trim();
    if (!n) { $("mq-nome").focus(); return; }
    trocarQuem(n);
    fecharModal("modal-quem");
    renderCheck();
  });
  function trocarQuem(n) {
    if (n === state.quem) return;
    logar("troca-quem", "Conferente trocado: " + state.quem + " → " + n);
    state.quem = n;
    lsSet("cs.quem", n);
    persistir();
  }

  /* ---------- modais ---------- */
  var modalAberto = false;
  function abrirModal(id) { modalAberto = true; $(id).classList.remove("hidden"); }
  function fecharModal(id) { $(id).classList.add("hidden"); modalAberto = false; }

  /* ---------- código novo: 2 telas ---------- */
  var vinc = null; /* { cod, fonte, idx } */
  function abrirVinculo(cod, fonte) {
    var pend = state.itens.map(function (it, i) { return { it: it, i: i }; }).filter(function (x) { return x.it.conferidos < x.it.qtd; });
    if (!pend.length) { travar("quantidade", cod, "", "", "código desconhecido e o pedido já está completo"); return; }
    vinc = { cod: cod, fonte: fonte, idx: -1 };
    somPergunta(); vibrar([60, 60, 60]);
    $("mv-codigo").textContent = cod;
    $("mv-opcoes").innerHTML = pend.map(function (x) {
      return '<button type="button" class="opcao" data-vinc="' + x.i + '"><span>' + esc(x.it.nome) +
        "<small>" + (x.it.codigo ? "SKU " + esc(x.it.codigo) + " · " : "") + "falta " + (x.it.qtd - x.it.conferidos) + "</small></span></button>";
    }).join("");
    $("mv-passo1").classList.remove("hidden"); $("mv-passo2").classList.add("hidden");
    abrirModal("modal-vinculo");
  }
  $("mv-opcoes").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-vinc]");
    if (!b || !vinc) return;
    /* escolher NÃO vincula nem conta: só leva pra confirmação */
    vinc.idx = parseInt(b.getAttribute("data-vinc"), 10);
    var it = state.itens[vinc.idx];
    $("mv2-cod").textContent = vinc.cod;
    $("mv2-sku").textContent = it.codigo || "(sem SKU no pedido)";
    $("mv2-nome").textContent = it.nome;
    $("mv-passo1").classList.add("hidden"); $("mv-passo2").classList.remove("hidden");
  });
  $("mv-voltar").addEventListener("click", function () {
    if (vinc) vinc.idx = -1;
    $("mv-passo2").classList.add("hidden"); $("mv-passo1").classList.remove("hidden");
  });
  $("mv-confirmar").addEventListener("click", function () {
    if (!vinc || vinc.idx < 0) return;
    var p = vinc, it = state.itens[p.idx];
    mapaAtivo()[p.cod] = { sku: it.codigo, nome: it.nome, quando: Date.now(), quem: state.quem };
    salvarMapa();
    logar("vinculo", "Vínculo confirmado por " + state.quem + ": " + p.cod + " → " + (it.codigo || "sem SKU") + " · " + it.nome);
    vinc = null;
    fecharModal("modal-vinculo");
    registrarCerto(p.idx, p.fonte, { vinc: true, cod: p.cod });
  });
  $("mv-nenhum").addEventListener("click", function () {
    var p = vinc;
    vinc = null;
    fecharModal("modal-vinculo");
    if (p) travar("errado", p.cod, "", "", "produto fora do pedido (código não cadastrado)");
  });

  /* ---------- sem bipar: motivo + 2ª tela ---------- */
  var MOTIVOS = ["Produto sem etiqueta", "Etiqueta danificada", "Câmera não leu", "Outro"];
  var man = { idx: -1, motivo: "" };
  function abrirManual(idx) {
    if (bloqueado()) return;
    var it = state.itens[idx];
    if (!it || it.conferidos >= it.qtd) return;
    garantirAudio();
    man = { idx: idx, motivo: "" };
    $("mm-item").innerHTML = "<b>" + esc(it.nome) + "</b> · por quê?";
    $("mm-motivos").innerHTML = MOTIVOS.map(function (m, i) { return '<button type="button" class="opcao" data-mot="' + i + '">' + esc(m) + "</button>"; }).join("");
    $("mm-obs").value = ""; $("mm-obs").classList.add("hidden");
    $("mm-continuar").disabled = true;
    $("mm-passo1").classList.remove("hidden"); $("mm-passo2").classList.add("hidden");
    abrirModal("modal-manual");
  }
  function validarManual() {
    var outro = man.motivo === "Outro";
    $("mm-obs").classList.toggle("hidden", !outro);
    $("mm-continuar").disabled = !man.motivo || (outro && $("mm-obs").value.trim().length < 3);
  }
  $("mm-motivos").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-mot]");
    if (!b) return;
    man.motivo = MOTIVOS[parseInt(b.getAttribute("data-mot"), 10)];
    document.querySelectorAll("#mm-motivos .opcao").forEach(function (o) { o.classList.toggle("sel", o === b); });
    validarManual();
    if (man.motivo === "Outro") $("mm-obs").focus();
  });
  $("mm-obs").addEventListener("input", validarManual);
  $("mm-cancelar").addEventListener("click", function () { fecharModal("modal-manual"); });
  $("mm-continuar").addEventListener("click", function () {
    var it = state.itens[man.idx];
    $("mm2-nome").textContent = it.nome;
    $("mm2-sku").textContent = it.codigo || "sem SKU";
    $("mm2-motivo").textContent = motivoTexto();
    $("mm-passo1").classList.add("hidden"); $("mm-passo2").classList.remove("hidden");
  });
  function motivoTexto() { return man.motivo === "Outro" ? "Outro: " + $("mm-obs").value.trim() : man.motivo; }
  $("mm-voltar").addEventListener("click", function () { $("mm-passo2").classList.add("hidden"); $("mm-passo1").classList.remove("hidden"); });
  $("mm-ok").addEventListener("click", function () {
    var idx = man.idx, mot = motivoTexto();
    fecharModal("modal-manual");
    if (idx >= 0 && man.motivo) registrarCerto(idx, "manual", { motivo: mot });
  });

  /* ================= câmera: permissão explicada ================= */
  function comPermissao(acao) {
    if (lsGet("cs.permExplicada", false)) { acao(); return; }
    abrirModal("modal-permissao");
    $("mp-ok").onclick = function () { lsSet("cs.permExplicada", true); fecharModal("modal-permissao"); acao(); };
    $("mp-cancelar").onclick = function () { fecharModal("modal-permissao"); };
  }
  function motivoFalhaCamera(err) {
    var n = err && err.name;
    if (location.protocol !== "https:" && location.hostname !== "localhost") return "A câmera só funciona em endereço seguro (https).";
    if (n === "NotAllowedError" || n === "SecurityError") return "A câmera foi bloqueada. Libere a câmera pra este site nas configurações do navegador (no iPhone: Ajustes › Safari › Câmera).";
    if (n === "NotFoundError" || n === "OverconstrainedError") return "Não achei câmera neste aparelho.";
    if (n === "NotReadableError" || n === "AbortError") return "A câmera está em uso por outro app. Feche os outros apps e tente de novo.";
    return "Não consegui abrir a câmera.";
  }

  /* ================= câmera: bipagem ================= */
  var cameraLigada = false, streamAtual = null, detector = null, timer = null, leitorZXing = null;
  /* mesma etiqueta parada na frente conta 1 vez; pra contar de novo ela precisa
     sair do quadro (500 ms sem leitura) e voltar, e no mínimo 700 ms entre unidades */
  var ultimoCod = "", ultimoVisto = 0, ultimoAceito = 0;
  var GAP_SAIDA = 500, INTERVALO_MIN = 700;
  function codigoDaCamera(cod) {
    var agora = Date.now(), n = normCod(extrairCodigoProduto(cod));
    if (n === ultimoCod) {
      var saiu = agora - ultimoVisto > GAP_SAIDA;
      ultimoVisto = agora;
      if (!saiu || agora - ultimoAceito < INTERVALO_MIN) return;
    }
    ultimoCod = n; ultimoVisto = agora; ultimoAceito = agora;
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
    $("btn-camera-t").textContent = "Bipar";
    statusCamera("");
  }
  var MSG_LIGADA = "Unidades iguais: tire do quadro e traga de volta.";
  async function ligarCamera() {
    if (bloqueado() || cameraLigada) return;
    garantirAudio();
    var video = $("video");
    $("btn-camera-t").textContent = "Parar câmera";
    $("video-box").classList.remove("hidden");
    statusCamera("Abrindo a câmera…");
    ultimoCod = ""; ultimoVisto = 0; ultimoAceito = 0;
    var constraints = { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false };
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("sem-camera");
      var nativo = false;
      if ("BarcodeDetector" in window) {
        try {
          var sup = await window.BarcodeDetector.getSupportedFormats();
          var fmts = ["code_39", "code_128", "ean_13", "ean_8", "upc_a", "upc_e", "qr_code", "itf", "codabar"].filter(function (f) { return sup.indexOf(f) >= 0; });
          if (fmts.length) { detector = new window.BarcodeDetector({ formats: fmts }); nativo = true; }
        } catch (e) { nativo = false; }
      }
      if (nativo) {
        streamAtual = await navigator.mediaDevices.getUserMedia(constraints);
        video.srcObject = streamAtual;
        await video.play();
        cameraLigada = true;
        statusCamera(MSG_LIGADA);
        var loop = async function () {
          if (!cameraLigada) return;
          try {
            if (!bloqueado() && video.readyState >= 2) {
              var a = await detector.detect(video);
              if (a && a.length && a[0].rawValue) codigoDaCamera(a[0].rawValue);
            }
          } catch (e) {}
          if (cameraLigada) timer = setTimeout(loop, 100);
        };
        loop();
      } else if (window.ZXing && window.ZXing.BrowserMultiFormatReader) {
        leitorZXing = new window.ZXing.BrowserMultiFormatReader(null, 100);
        cameraLigada = true;
        await leitorZXing.decodeFromConstraints(constraints, video, function (res) {
          if (res && cameraLigada && !bloqueado()) codigoDaCamera(res.getText());
        });
        statusCamera(MSG_LIGADA);
      } else throw new Error("sem-leitor");
    } catch (err) {
      pararCamera();
      statusCamera((err && err.message === "sem-leitor" ? "Este navegador não lê código de barras." : motivoFalhaCamera(err)) +
        " Use Digitar código.");
      $("det-digitar").open = true;
    }
  }
  $("btn-camera").addEventListener("click", function () {
    if (cameraLigada) pararCamera(); else comPermissao(ligarCamera);
  });

  /* ================= 3 · fotos (câmera do app; arquivo só se a câmera falhar) ================= */
  var fotoAlvo = "", fotoStream = null;
  function limparFotosUI() {
    ["aberta", "fechada"].forEach(function (k) {
      $("prev-" + k).classList.add("hidden"); $("prev-" + k).removeAttribute("src");
      $("slot-" + k).classList.remove("ok");
    });
    atualizarBotaoProva();
  }
  function motivoProva() {
    if (state.travado) return "Travado: resolva a trava primeiro.";
    if (!tudoConferido()) return "Ainda falta conferir item.";
    if (!fotos.aberta) return "Falta a foto da caixa aberta.";
    if (!fotos.fechada) return "Falta a foto da caixa fechada.";
    if (!$("in-quem-2").value.trim()) return "Informe quem está conferindo.";
    return "";
  }
  function atualizarBotaoProva() {
    var m = motivoProva();
    $("btn-prova").disabled = !!m;
    $("motivo-prova").textContent = m;
  }
  $("in-quem-2").addEventListener("input", atualizarBotaoProva);

  function abrirCamFoto(tipo) {
    if (bloqueado()) return;
    fotoAlvo = tipo;
    $("cf-t").textContent = tipo === "aberta" ? "Caixa aberta" : "Caixa fechada";
    $("cf-fallback").classList.add("hidden");
    $("cf-disparar").classList.remove("hidden");
    $("cf-disparar").disabled = true;
    $("cf-status").textContent = "";
    $("cam-foto").classList.remove("hidden");
    modalAberto = true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { falhaCamFoto(null); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then(function (s) {
        fotoStream = s;
        var v = $("cf-video"); v.srcObject = s;
        return v.play();
      })
      .then(function () { $("cf-disparar").disabled = false; })
      .catch(falhaCamFoto);
  }
  function falhaCamFoto(err) {
    pararCamFoto(true);
    $("cf-status").textContent = motivoFalhaCamera(err);
    $("cf-disparar").classList.add("hidden");
    $("cf-fallback").classList.remove("hidden");
  }
  function pararCamFoto(manterTela) {
    if (fotoStream) { fotoStream.getTracks().forEach(function (t) { t.stop(); }); fotoStream = null; }
    $("cf-video").srcObject = null;
    if (!manterTela) { $("cam-foto").classList.add("hidden"); modalAberto = false; }
  }
  $("cf-fechar").addEventListener("click", function () { pararCamFoto(false); });
  $("cf-disparar").addEventListener("click", function () {
    var v = $("cf-video");
    if (!v.videoWidth) return;
    var e = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    var c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * e); c.height = Math.round(v.videoHeight * e);
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    vibrar(40);
    guardarFoto(fotoAlvo, c, "camera");
    pararCamFoto(false);
  });
  $("in-foto-arquivo").addEventListener("change", function (ev) {
    var f = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    var url = URL.createObjectURL(f), img = new Image();
    img.onload = function () {
      var e = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
      var c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * e); c.height = Math.round(img.naturalHeight * e);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      guardarFoto(fotoAlvo, c, "arquivo");
      pararCamFoto(false);
    };
    img.onerror = function () { URL.revokeObjectURL(url); $("cf-status").textContent = "Não consegui ler esse arquivo."; };
    img.src = url;
  });
  function guardarFoto(tipo, c, modo) {
    var x = c.getContext("2d"), agora = Date.now();
    var faixa = Math.max(48, Math.round(c.width * 0.075)), fs = Math.round(faixa * 0.36);
    x.fillStyle = "rgba(21,25,27,.85)"; x.fillRect(0, c.height - faixa, c.width, faixa);
    var l1 = (tipo === "aberta" ? "CAIXA ABERTA" : "CAIXA FECHADA") + (modo === "arquivo" ? " · FOTO ENVIADA" : " · TIRADA NO APP");
    var l2 = state.pedido + " · " + (modo === "arquivo" ? "enviada em " : "") + dataHora(agora, true) + " " + fuso();
    x.font = "800 " + fs + "px Arial"; x.fillStyle = modo === "arquivo" ? "#ff8a80" : "#f2c200";
    x.fillText(l1, 12, c.height - faixa + fs * 1.15);
    x.font = "600 " + fs + "px Arial"; x.fillStyle = "#fff";
    var t = l2; while (x.measureText(t).width > c.width - 24 && t.length > 10) t = t.slice(0, -2);
    x.fillText(t, 12, c.height - faixa + fs * 2.3);
    if (fotos[tipo]) logar("foto-trocada", "Foto da caixa " + tipo + " trocada (anterior de " + hora(fotos[tipo].quando) + ")");
    logar("foto", "Foto da caixa " + tipo + (modo === "arquivo" ? " ENVIADA como arquivo" : " tirada no app"));
    fotos[tipo] = { src: c.toDataURL("image/jpeg", 0.82), modo: modo, quando: agora };
    $("prev-" + tipo).src = fotos[tipo].src;
    $("prev-" + tipo).classList.remove("hidden");
    $("slot-" + tipo).classList.add("ok");
    persistir();
    atualizarBotaoProva();
  }
  document.querySelectorAll("[data-foto]").forEach(function (b) {
    b.addEventListener("click", function () { var t = b.getAttribute("data-foto"); comPermissao(function () { abrirCamFoto(t); }); });
  });
  $("btn-foto").addEventListener("click", function () {
    if (bloqueado() || !tudoConferido()) return;
    $("in-quem-2").value = state.quem;
    atualizarBotaoProva();
    irEtapa(3);
  });
  $("btn-voltar-check").addEventListener("click", function () { if (bloqueado()) return; renderCheck(); irEtapa(2); });

  /* ================= prova: imagem e texto contam a mesma história ================= */
  function metodosItem(it) {
    var m = [];
    if (it.bipados) m.push("bipado" + (it.bipados > 1 ? " ×" + it.bipados : ""));
    if (it.vinculados) m.push("vínculo novo confirmado" + (it.vinculados > 1 ? " ×" + it.vinculados : ""));
    if (it.digitados) m.push("digitado" + (it.digitados > 1 ? " ×" + it.digitados : ""));
    it.manuais.forEach(function (x) { m.push("sem bipar: " + x); });
    if (it.testes) m.push("simulação" + (it.testes > 1 ? " ×" + it.testes : ""));
    return m.join(" · ") || "—";
  }
  /* linhas comuns à imagem e ao texto */
  function linhasProva(reg) {
    var c = contagem(reg.itens), sem = c.manuais + c.digitados + c.testes;
    var L = { avisos: [], erros: "", fotos: "" };
    L.leitura = "Leitura: " + c.bipados + " bipada" + (c.bipados === 1 ? "" : "s") + " · " + c.digitados + " digitada" + (c.digitados === 1 ? "" : "s") + " · " + c.manuais + " sem bipar" + (c.testes ? " · " + c.testes + " simulada" + (c.testes === 1 ? "" : "s") : "");
    if (sem) L.avisos.push("⚠ " + sem + " de " + c.total + " unidades conferidas sem leitura do código de barras.");
    reg.itens.forEach(function (it) { it.manuais.forEach(function (m) { L.avisos.push("⚠ Sem bipar: " + it.nome + " — " + m); }); });
    if (reg.erros.length) L.erros = "✕ " + contar(reg.erros.length, "erro travado", "erros travados") + " e corrigido" + (reg.erros.length > 1 ? "s" : "") + " antes de fechar: " +
      reg.erros.map(function (e) { return (e.nome || e.codigo) + (e.tipo === "quantidade" ? " (unidade a mais)" : " (item errado)"); }).join("; ") + ".";
    L.limpo = !sem && !reg.erros.length;
    L.origem = reg.origem === "foto" ? "Lista de itens lida por foto do pedido e revisada por " + reg.quem + "." :
      reg.origem === "qr" ? "Lista de itens lida do QR code do pedido." :
      reg.origem === "lista" ? "Lista de itens puxada dos pedidos do dia pelo código do pedido." : "";
    var ma = reg.fotoModos.aberta, mf = reg.fotoModos.fechada;
    L.fotos = ma === "camera" && mf === "camera" ? "Fotos da caixa aberta e fechada tiradas pela câmera do app, com data e hora gravadas." :
      "Fotos: caixa aberta " + (ma === "camera" ? "tirada no app" : "ENVIADA como arquivo") + "; caixa fechada " + (mf === "camera" ? "tirada no app" : "ENVIADA como arquivo") + ".";
    return L;
  }
  function resumoTexto(reg) {
    var L = linhasProva(reg), l = [];
    if (reg.treino) l.push("TREINO — SIMULAÇÃO, NÃO VALE COMO PROVA", "");
    l.push("✓ Pedido conferido: " + reg.pedido);
    l.push("Conferido em " + dataHora(reg.fim) + " (" + fuso() + ") por " + reg.quem);
    l.push("");
    reg.itens.forEach(function (it) { l.push((semBipagem(it) ? "⚠ " : "✓ ") + it.qtd + " × " + it.nome + (it.codigo ? " (" + it.codigo + ")" : "") + " — " + metodosItem(it)); });
    l.push("", L.leitura);
    if (L.limpo) l.push("Tudo bipado pelo código de barras. Nenhum erro travado.");
    L.avisos.forEach(function (a) { l.push(a); });
    if (L.erros) l.push(L.erros);
    if (L.origem) l.push(L.origem);
    l.push(L.fotos);
    return l.join("\n");
  }

  function carregarImg(src) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = src; }); }
  function quebrar(ctx, texto, max) {
    var pal = String(texto).split(/\s+/), linhas = [], at = "";
    pal.forEach(function (p) { var t = at ? at + " " + p : p; if (ctx.measureText(t).width > max && at) { linhas.push(at); at = p; } else at = t; });
    if (at) linhas.push(at);
    return linhas;
  }
  async function gerarProva(reg, srcs) {
    var W = 1080, M = 56, L = W - M * 2, P = linhasProva(reg);
    var imgs = await Promise.all([carregarImg(srcs.aberta), carregarImg(srcs.fechada)]);
    var c = document.createElement("canvas");
    c.width = W; c.height = 1400 + reg.itens.length * 220 + P.avisos.length * 100 + 300 + 2 * (L * 1.1 + 90);
    var x = c.getContext("2d");
    function txt(t, font, cor, dx, maxW, lh) {
      x.font = font; x.fillStyle = cor;
      quebrar(x, t, maxW || L).forEach(function (l, i) { if (i) y += lh; x.fillText(l, M + (dx || 0), y); });
    }
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, c.height);
    x.fillStyle = reg.treino ? "#f2c200" : "#15191b"; x.fillRect(0, 0, W, 200);
    x.fillStyle = reg.treino ? "#1a1600" : "#f2c200"; x.font = "800 30px Arial";
    x.fillText(reg.treino ? "TREINO — SIMULAÇÃO, NÃO VALE COMO PROVA" : "CONFERÊNCIA DE SEPARAÇÃO", M, 66);
    x.fillStyle = reg.treino ? "#1a1600" : "#fff"; x.font = "800 56px Arial";
    x.fillText(reg.treino ? "Simulação de conferência" : "✓ Pedido conferido", M, 146);
    var y = 270;
    txt(reg.pedido, "700 40px Arial", "#15191b", 0, L, 50); y += 50;
    txt(dataHora(reg.fim) + " (" + fuso() + ") · por " + reg.quem, "400 30px Arial", "#444c47", 0, L, 40); y += 66;
    txt("Itens", "800 34px Arial", "#15191b"); y += 14;
    reg.itens.forEach(function (it) {
      y += 46;
      var ok = semBipagem(it) === 0;
      x.fillStyle = ok ? "#0e7c4a" : "#9a6200"; x.font = "800 38px Arial"; x.fillText(ok ? "✓" : "⚠", M, y);
      txt(it.qtd + " × " + it.nome, "700 36px Arial", "#15191b", 56, L - 64, 44); y += 40;
      txt((it.codigo || "sem código") + " · " + metodosItem(it), "400 27px Arial", ok ? "#5b6660" : "#9a6200", 56, L - 64, 34);
      y += 26; x.strokeStyle = "#d3d9d2"; x.setLineDash([8, 8]); x.beginPath(); x.moveTo(M, y); x.lineTo(W - M, y); x.stroke(); x.setLineDash([]);
    });
    y += 50; txt(P.leitura, "700 29px Arial", "#15191b", 0, L, 38);
    if (P.limpo) { y += 46; txt("✓ Tudo bipado pelo código de barras. Nenhum erro travado.", "700 29px Arial", "#0e7c4a", 0, L, 38); }
    P.avisos.forEach(function (a) { y += 44; txt(a, "700 29px Arial", "#9a6200", 0, L, 38); });
    if (P.erros) { y += 44; txt(P.erros, "700 29px Arial", "#cf1f14", 0, L, 38); }
    [["Caixa aberta", imgs[0]], ["Caixa fechada", imgs[1]]].forEach(function (p) {
      y += 70; txt(p[0], "800 34px Arial", "#15191b"); y += 20;
      var im = p[1], h = Math.min(Math.round(L * im.naturalHeight / im.naturalWidth), Math.round(L * 1.1));
      var s = Math.max(L / im.naturalWidth, h / im.naturalHeight), dw = im.naturalWidth * s, dh = im.naturalHeight * s;
      x.save(); x.beginPath(); x.rect(M, y, L, h); x.clip(); x.drawImage(im, M + (L - dw) / 2, y + (h - dh) / 2, dw, dh); x.restore();
      x.strokeStyle = "#15191b"; x.lineWidth = 4; x.strokeRect(M, y, L, h); y += h;
    });
    if (P.origem) { y += 56; txt(P.origem, "600 26px Arial", "#5b6660", 0, L, 34); }
    y += 56; txt(P.fotos, "600 26px Arial", "#5b6660", 0, L, 34); y += M;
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
  function nomeArquivo(reg) { return (reg.treino ? "treino-" : "prova-") + (normNome(reg.pedido).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "pedido") + ".jpg"; }

  var provaAtual = null;
  $("btn-prova").addEventListener("click", async function () {
    if (motivoProva()) { atualizarBotaoProva(); return; }
    var btn = this; btn.disabled = true; $("motivo-prova").textContent = "Gerando a prova…";
    trocarQuem($("in-quem-2").value.trim());
    state.fim = Date.now();
    logar("fechado", "Pedido fechado por " + state.quem);
    var reg = {
      id: state.id, status: "fechado", pedido: state.pedido, quem: state.quem, inicio: state.inicio, fim: state.fim,
      treino: state.exemplo || state.itens.some(function (i) { return i.testes > 0; }),
      itens: JSON.parse(JSON.stringify(state.itens)), erros: state.erros.slice(), log: state.log.slice(),
      fotoModos: { aberta: fotos.aberta.modo, fechada: fotos.fechada.modo }, origem: state.origem || "manual"
    };
    try {
      var canvas = await gerarProva(reg, { aberta: fotos.aberta.src, fechada: fotos.fechada.src });
      reg.prova = await canvasBlob(canvas);
      reg.thumb = await miniatura(fotos.fechada.src);
      reg.resumo = resumoTexto(reg);
      if (!reg.treino && state.chavePedido) {
        if (!pedidosDia[state.chavePedido]) pedidosDia[state.chavePedido] = { pedido: state.pedido, itens: null, extras: [] };
        if (!pedidosDia[state.chavePedido].alias) { pedidosDia[state.chavePedido].conferido = { quando: reg.fim, quem: reg.quem }; salvarPedidosDia(); }
      }
      reg.tamanho = reg.prova.size + reg.thumb.length;
      var ok = await dbPut(reg).then(function () { return true; }, function () { return false; });
      if (provaAtual && provaAtual.url) URL.revokeObjectURL(provaAtual.url);
      provaAtual = { reg: reg, url: URL.createObjectURL(reg.prova) };
      renderProva(ok);
      irEtapa(4);
    } catch (e) {
      $("motivo-prova").textContent = "Não consegui gerar a prova. Tire as fotos de novo.";
    }
    btn.disabled = false;
  });
  function renderProva(ok) {
    var reg = provaAtual.reg, P = linhasProva(reg), h = "";

    if (P.limpo) h += '<div class="aviso ok">Tudo bipado. Nenhum erro travado.</div>';
    P.avisos.forEach(function (a) { h += '<div class="aviso">' + esc(a) + "</div>"; });
    if (P.erros) h += '<div class="alerta-erro">' + esc(P.erros) + "</div>";
    if (!ok) h += '<div class="erro-campo">Não consegui salvar no histórico deste aparelho. Baixe ou compartilhe a prova agora.</div>';
    $("prova-resumo").innerHTML = h;
    $("prova-img").src = provaAtual.url;
    ligarBaixar($("btn-baixar"), provaAtual.url, nomeArquivo(reg), $("share-status"));
    $("btn-whatsapp").href = "https://wa.me/?text=" + encodeURIComponent(reg.resumo);
    $("resumo-txt").textContent = reg.resumo;
    $("share-status").textContent = ok ? "Salva no histórico." : "";
  }
  function ligarBaixar(a, url, nome, st) {
    a.href = url; a.setAttribute("download", nome);
    a.onclick = function () { st.textContent = "Download pedido ao navegador. Se o arquivo não aparecer em Downloads/Arquivos, toque e segure a imagem acima e escolha Salvar."; };
  }
  function compartilhar(blob, reg, st) {
    var arq = null;
    try { arq = new File([blob], nomeArquivo(reg), { type: "image/jpeg" }); } catch (e) {}
    if (arq && navigator.canShare && navigator.share && navigator.canShare({ files: [arq] })) {
      navigator.share({ files: [arq], title: (reg.treino ? "TREINO · " : "Prova de conferência · ") + reg.pedido, text: reg.resumo })
        .then(function () { st.textContent = "Compartilhamento enviado."; })
        .catch(function (err) { st.textContent = err && err.name === "AbortError" ? "Compartilhamento cancelado." : "O compartilhamento falhou. Use ⬇ Baixar imagem."; });
    } else st.textContent = "Este navegador não compartilha imagem direto. Use ⬇ Baixar imagem e envie pelo app que quiser.";
  }
  function copiar(texto, st) {
    function fallback() {
      var ta = document.createElement("textarea"); ta.value = texto; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
      ta.remove();
      st.textContent = ok ? "Resumo copiado." : "Não consegui copiar. Abra “Ver o resumo em texto” e copie à mão.";
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(function () { st.textContent = "Resumo copiado."; }, fallback);
    else fallback();
  }
  $("btn-compartilhar").addEventListener("click", function () { if (provaAtual) compartilhar(provaAtual.reg.prova, provaAtual.reg, $("share-status")); });
  $("btn-copiar").addEventListener("click", function () { if (provaAtual) copiar(provaAtual.reg.resumo, $("share-status")); });
  $("btn-novo").addEventListener("click", function () { if (bloqueado()) return; recomecar(); });
  function recomecar() {
    state = novoEstado();
    fotos = { aberta: null, fechada: null };
    limparFotosUI(); esconderFeedback();
    $("in-pedido").value = ""; $("in-itens").value = ""; $("in-quem").value = "";
    lsSet("cs.andamento", null);
    irEtapa(1);
  }

  /* cancelar ou corrigir: a conferência vai pro histórico como cancelada, com o registro interno */
  async function registrarCancelada(motivo) {
    logar("cancelado", motivo + " por " + state.quem);
    var reg = {
      id: state.id, status: "cancelado", pedido: state.pedido, quem: state.quem, inicio: state.inicio, fim: Date.now(),
      treino: state.exemplo, itens: JSON.parse(JSON.stringify(state.itens)), erros: state.erros.slice(), log: state.log.slice(),
      fotoModos: {}, origem: state.origem || "manual", prova: null, thumb: "", resumo: "", tamanho: 0
    };
    try { await dbPut(reg); } catch (e) {}
  }
  $("btn-voltar-pedido").addEventListener("click", function () {
    if (bloqueado()) return;
    doisToques(this, "Toque de novo: a conferência recomeça do zero", async function () {
      var itens = state.exemplo ? "" : state.itens.map(function (i) { return (i.codigo ? i.codigo + "; " : "") + i.nome + "; " + i.qtd; }).join("\n");
      var ped = state.exemplo ? "" : state.pedido, quem = state.quem;
      await registrarCancelada("Voltou pra corrigir o pedido");
      recomecar();
      /* treino nunca volta pro formulário real */
      $("in-pedido").value = ped; $("in-itens").value = itens; $("in-quem").value = quem;
      validarSetup();
    });
  });
  $("btn-cancelar").addEventListener("click", function () {
    if (bloqueado()) return;
    doisToques(this, "Toque de novo pra cancelar", async function () { await registrarCancelada("Conferência cancelada"); recomecar(); });
  });

  /* ================= banco local ================= */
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
        var t = d.transaction("provas", modo), res = fn(t.objectStore("provas"));
        t.oncomplete = function () { ok(res && res.result); };
        t.onerror = function () { no(t.error); };
      });
    });
  }
  function dbPut(o) { return tx("readwrite", function (s) { return s.put(o); }); }
  function dbAll() { return tx("readonly", function (s) { return s.getAll(); }); }
  function dbGet(id) { return tx("readonly", function (s) { return s.get(id); }); }
  function dbDel(id) { return tx("readwrite", function (s) { return s.delete(id); }); }
  function dbClear() { return tx("readwrite", function (s) { return s.clear(); }); }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

  /* retenção */
  var retencao = lsGet("cs.retencao", 60);
  $("sel-retencao").value = String(retencao);
  $("sel-retencao").addEventListener("change", function () { retencao = parseInt(this.value, 10); lsSet("cs.retencao", retencao); purgar().then(abrirHistorico); });
  function purgar() {
    if (!retencao) return Promise.resolve(0);
    var limite = Date.now() - retencao * 864e5;
    return dbAll().then(function (l) {
      var velhos = (l || []).filter(function (r) { return r.fim < limite; });
      return Promise.all(velhos.map(function (r) { return dbDel(r.id); })).then(function () { return velhos.length; });
    }, function () { return 0; });
  }

  /* ================= histórico ================= */
  var histCache = [], histAtual = null, filtro = "todos";
  function abrirHistorico() {
    $("hist-detalhe").classList.add("hidden");
    $("hist-lista").classList.remove("hidden");
    $("hist-busca-box").classList.remove("hidden");
    $("hist-dados").classList.remove("hidden");
    $("hist-uso").classList.remove("hidden");
    purgar().then(function () { return dbAll(); }).then(function (lista) {
      histCache = (lista || []).sort(function (a, b) { return b.fim - a.fim; });
      renderHist();
    }, function () { $("hist-lista").innerHTML = '<div class="vazio">Histórico indisponível neste navegador.</div>'; });
    try {
      if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (e) {
        $("hist-uso").textContent = mb(e.usage) + " usados" + (retencao ? " · apaga após " + retencao + " dias" : "");
      });
    } catch (e) {}
  }
  function renderHist() {
    var q = normNome($("in-busca").value), d = $("in-data").value;
    var l = histCache.filter(function (r) {
      if (q && normNome(r.pedido + " " + (r.quem || "")).indexOf(q) < 0) return false;
      if (d && diaLocal(r.fim) !== d) return false;
      if (filtro === "reais") return !r.treino && r.status === "fechado";
      if (filtro === "treino") return r.treino;
      if (filtro === "cancelados") return r.status === "cancelado";
      return true;
    });
    $("hist-lista").innerHTML = l.length ? l.map(function (r) {
      var c = contagem(r.itens), sem = c.manuais + c.digitados;
      return '<button type="button" class="hist-item" data-hist="' + esc(r.id) + '">' + (r.thumb ? '<img alt="" src="' + esc(r.thumb) + '">' : '<img alt="">') + '<div style="min-width:0">' +
        '<div class="h1">' + esc(r.pedido) +
        (r.treino ? '<span class="tag-mini tr">TREINO</span>' : "") +
        (r.status === "cancelado" ? '<span class="tag-mini vm">cancelado</span>' : "") +
        (sem ? '<span class="tag-mini am">⚠ ' + sem + " sem bipar</span>" : "") +
        (r.erros && r.erros.length ? '<span class="tag-mini vm">' + r.erros.length + " travado" + (r.erros.length > 1 ? "s" : "") + "</span>" : "") +
        (r.status === "fechado" && !sem && !(r.erros && r.erros.length) ? '<span class="tag-mini ok">tudo bipado</span>' : "") +
        '</div><div class="h2">' + esc(dataHora(r.fim)) + " · " + esc(r.quem || "sem nome") + (r.tamanho ? " · " + mb(r.tamanho) : "") + "</div></div></button>";
    }).join("") : '<div class="vazio">' + (histCache.length ? "Nada encontrado." : "Nenhuma prova ainda.") + "</div>";
  }
  $("in-busca").addEventListener("input", renderHist);
  $("in-data").addEventListener("change", renderHist);
  $("filtro-tipo").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-filtro]");
    if (!b) return;
    filtro = b.getAttribute("data-filtro");
    document.querySelectorAll("#filtro-tipo .chip").forEach(function (c) { c.classList.toggle("on", c === b); });
    renderHist();
  });
  $("hist-lista").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-hist]");
    if (!b) return;
    dbGet(b.getAttribute("data-hist")).then(function (r) {
      if (!r) return;
      if (histAtual && histAtual.url) URL.revokeObjectURL(histAtual.url);
      histAtual = { reg: r, url: r.prova ? URL.createObjectURL(r.prova) : "" };
      $("hist-img").classList.toggle("hidden", !r.prova);
      if (r.prova) { $("hist-img").src = histAtual.url; ligarBaixar($("btn-hist-baixar"), histAtual.url, nomeArquivo(r), $("hist-status")); }
      ["btn-hist-compartilhar", "btn-hist-baixar", "btn-hist-copiar"].forEach(function (id) { $(id).classList.toggle("hidden", !r.prova); });
      var c = contagem(r.itens);
      $("hist-interno").innerHTML = '<div class="interno"><h3>' + esc(r.pedido) + (r.treino ? " · TREINO" : "") + (r.status === "cancelado" ? " · CANCELADO" : "") + "</h3><ul>" +
        "<li>Quem conferiu: <b>" + esc(r.quem || "—") + "</b></li>" +
        "<li>Início " + esc(dataHora(r.inicio)) + " · fim " + esc(dataHora(r.fim)) + " (" + fuso() + ")</li>" +
        "<li>Leitura: " + c.bipados + " bipadas · " + c.digitados + " digitadas · " + c.manuais + " sem bipar" + (c.testes ? " · " + c.testes + " simuladas" : "") + "</li>" +
        r.itens.map(function (it) { return "<li>" + it.conferidos + "/" + it.qtd + " × " + esc(it.nome) + (it.codigo ? " (" + esc(it.codigo) + ")" : "") + ": " + esc(metodosItem(it)) + "</li>"; }).join("") +
        (r.tamanho ? "<li>Tamanho: " + mb(r.tamanho) + "</li>" : "") +
        "</ul><h3 style=\"margin-top:12px\">Registro interno</h3><ul>" +
        (r.log || []).map(function (e) { return '<li' + (e.tipo === "trava" ? ' style="color:var(--red)"' : "") + ">" + esc(hora(e.quando)) + " · " + esc(e.texto) + "</li>"; }).join("") +
        "</ul></div>";
      $("hist-status").textContent = "";
      $("hist-lista").classList.add("hidden"); $("hist-busca-box").classList.add("hidden"); $("hist-dados").classList.add("hidden"); $("hist-uso").classList.add("hidden");
      $("hist-detalhe").classList.remove("hidden");
      window.scrollTo(0, 0);
    });
  });
  $("btn-hist-voltar").addEventListener("click", abrirHistorico);
  $("btn-hist-compartilhar").addEventListener("click", function () { if (histAtual && histAtual.reg.prova) compartilhar(histAtual.reg.prova, histAtual.reg, $("hist-status")); });
  $("btn-hist-copiar").addEventListener("click", function () { if (histAtual) copiar(histAtual.reg.resumo || "", $("hist-status")); });
  $("btn-hist-apagar").addEventListener("click", function () {
    doisToques(this, "Toque de novo pra apagar", function () { if (histAtual) dbDel(histAtual.reg.id).then(abrirHistorico); });
  });
  $("btn-apagar-hist").addEventListener("click", function () {
    $("lbl-apagar-codigos").classList.remove("hidden");
    doisToques(this, "Toque de novo pra apagar TODO o histórico", function () {
      var cods = $("chk-apagar-codigos").checked;
      dbClear().then(function () {
        if (cods) { mapa = {}; mapaTreino = {}; salvarMapa(); }
        $("chk-apagar-codigos").checked = false; $("lbl-apagar-codigos").classList.add("hidden");
        abrirHistorico();
        $("backup-status").textContent = "Histórico apagado." + (cods ? " Códigos aprendidos também." : " Códigos aprendidos mantidos.");
      });
    });
  });

  /* ================= backup ================= */
  function blobParaDataURL(b) { return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.readAsDataURL(b); }); }
  function dataURLParaBlob(u) { return fetch(u).then(function (r) { return r.blob(); }); }
  function baixarArquivo(nome, texto) {
    var blob = new Blob([texto], { type: "application/json" });
    var arq = null; try { arq = new File([blob], nome, { type: "application/json" }); } catch (e) {}
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
    return arq;
  }
  async function exportar(comHist) {
    var st = $("backup-status");
    st.textContent = "Preparando backup…";
    var dados = { app: "conferencia-separacao", versao: 3, exportadoEm: new Date().toISOString(), codigos: mapa, provas: [] };
    if (comHist) {
      var l = await dbAll().catch(function () { return []; });
      for (var i = 0; i < l.length; i++) {
        var r = Object.assign({}, l[i]);
        if (r.prova) r.prova = await blobParaDataURL(r.prova);
        dados.provas.push(r);
      }
    }
    var nome = (comHist ? "backup-conferencia-" : "codigos-conferencia-") + diaLocal(Date.now()) + ".json";
    var arq = baixarArquivo(nome, JSON.stringify(dados));
    st.textContent = "Arquivo " + nome + " (" + contar(Object.keys(mapa).length, "código", "códigos") + (comHist ? ", " + contar(dados.provas.length, "registro", "registros") : "") + ") enviado pro download. Guarde fora do celular (e-mail, Drive).";
    if (arq && navigator.canShare && navigator.canShare({ files: [arq] })) {
      var b = document.createElement("button"); b.className = "btn fantasma"; b.type = "button"; b.textContent = "Ou compartilhar o arquivo de backup";
      b.onclick = function () { navigator.share({ files: [arq], title: nome }).then(function () { st.textContent = "Backup compartilhado."; }, function () {}); b.remove(); };
      st.appendChild(document.createElement("br")); st.appendChild(b);
    }
  }
  $("btn-backup-tudo").addEventListener("click", function () { exportar(true); });
  $("btn-backup-codigos").addEventListener("click", function () { exportar(false); });
  $("in-backup").addEventListener("change", function (ev) {
    var f = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    var st = $("backup-status");
    f.text().then(async function (t) {
      var d = JSON.parse(t);
      if (!d || d.app !== "conferencia-separacao") throw new Error("formato");
      var novos = 0, existentes = histCache.length ? histCache : await dbAll().catch(function () { return []; });
      var ids = {}; existentes.forEach(function (r) { ids[r.id] = 1; });
      for (var i = 0; i < (d.provas || []).length; i++) {
        var r = d.provas[i];
        if (ids[r.id]) continue;
        if (r.prova) r.prova = await dataURLParaBlob(r.prova);
        await dbPut(r); novos++;
      }
      st.textContent = contar(novos, "registro restaurado", "registros restaurados") + ".";
      var linhas = Object.keys(d.codigos || {}).map(function (k) { return { ean: normCod(k), sku: normCod(d.codigos[k].sku), nome: d.codigos[k].nome || d.codigos[k].sku, linha: 0 }; });
      if (linhas.length) {
        st.textContent += " Os códigos do backup estão na aba Códigos pra você revisar antes de gravar.";
        irSecao("codigos");
        mostrarPrevia(linhas, "backup");
      } else abrirHistorico();
    }).catch(function () { st.textContent = "Esse arquivo não é um backup deste app."; });
  });

  /* ================= aba Códigos ================= */
  function abrirCodigos() { renderCodigos(); $("previa").innerHTML = ""; }
  function renderCodigos() {
    var q = normNome($("in-busca-cod").value);
    var ks = Object.keys(mapa).filter(function (k) { return !q || normNome(k + " " + mapa[k].sku + " " + mapa[k].nome).indexOf(q) >= 0; }).sort();
    $("cod-lista").innerHTML = (ks.length ? "" : '<div class="vazio">' + (Object.keys(mapa).length ? "Nada encontrado." : "Nenhum código ainda. Eles entram quando você confirma um vínculo.") + "</div>") + ks.map(function (k) {
      var m = mapa[k];
      return '<div class="cod-row"><div class="info"><div class="ean">' + esc(k) + '</div><div class="sk">→ ' + esc(m.sku || "sem SKU") + " · " + esc(m.nome) +
        (m.quem ? " · por " + esc(m.quem) : "") + "</div></div>" +
        '<button type="button" data-edit="' + esc(k) + '">Editar</button><button type="button" data-del="' + esc(k) + '">Apagar</button></div>';
    }).join("");
  }
  $("in-busca-cod").addEventListener("input", renderCodigos);
  var editando = "";
  $("cod-lista").addEventListener("click", function (ev) {
    var e = ev.target.closest("[data-edit]"), d = ev.target.closest("[data-del]");
    if (e) {
      editando = e.getAttribute("data-edit");
      $("mc-ean").textContent = editando; $("mc-sku").value = mapa[editando].sku || ""; $("mc-nome").value = mapa[editando].nome || "";
      abrirModal("modal-cod");
    }
    if (d) {
      var k = d.getAttribute("data-del");
      doisToques(d, "Confirmar", function () { delete mapa[k]; salvarMapa(); renderCodigos(); });
    }
  });
  $("mc-cancelar").addEventListener("click", function () { fecharModal("modal-cod"); });
  $("mc-ok").addEventListener("click", function () {
    var sku = normCod($("mc-sku").value), nome = $("mc-nome").value.trim();
    if (!sku && !nome) return;
    mapa[editando] = { sku: sku, nome: nome || sku, quando: Date.now(), quem: lsGet("cs.quem", "") + " (correção)" };
    salvarMapa(); fecharModal("modal-cod"); renderCodigos();
  });

  /* importação em lote com prévia: válidas, duplicadas, conflitantes */
  var previa = null;
  $("btn-previa").addEventListener("click", function () {
    var linhas = [], invalidas = [];
    $("in-mapa").value.split(/\r?\n/).forEach(function (bruta, i) {
      var l = bruta.trim(); if (!l) return;
      var sep = l.indexOf(";") >= 0 ? ";" : l.indexOf("\t") >= 0 ? "\t" : ",";
      var p = l.split(sep).map(function (s) { return s.trim(); });
      var ean = normCod(p[0]), sku = normCod(p[1] || ""), nome = p.slice(2).join(", ").trim();
      if (!ean || (!sku && !nome)) invalidas.push(i + 1); else linhas.push({ ean: ean, sku: sku, nome: nome || sku, linha: i + 1 });
    });
    mostrarPrevia(linhas, "lote", invalidas);
  });
  function mostrarPrevia(linhas, origem, invalidas) {
    var porEan = {};
    linhas.forEach(function (r) { (porEan[r.ean] = porEan[r.ean] || []).push(r); });
    var novas = [], dups = [], conflitos = [];
    Object.keys(porEan).forEach(function (ean) {
      var opcoes = [], vistos = {};
      porEan[ean].forEach(function (r) { var k = r.sku + "|" + normNome(r.nome); if (!vistos[k]) { vistos[k] = 1; opcoes.push(r); } });
      var atual = mapa[ean];
      if (atual) {
        var iguais = opcoes.filter(function (o) { return o.sku === normCod(atual.sku); });
        if (opcoes.length === iguais.length) { dups.push(ean); return; }
        conflitos.push({ ean: ean, opcoes: [{ sku: atual.sku, nome: atual.nome, atual: true }].concat(opcoes.filter(function (o) { return o.sku !== normCod(atual.sku); })) });
        return;
      }
      var skus = {}; opcoes.forEach(function (o) { skus[o.sku] = 1; });
      if (Object.keys(skus).length > 1) conflitos.push({ ean: ean, opcoes: opcoes });
      else { novas.push(opcoes[0]); if (porEan[ean].length > 1) dups.push(ean); }
    });
    previa = { novas: novas, conflitos: conflitos, escolha: {} };
    var h = '<div class="previa-grupo ok"><h4>✓ ' + contar(novas.length, "código novo válido", "códigos novos válidos") + "</h4>" +
      novas.slice(0, 50).map(function (r) { return "<div>" + esc(r.ean) + " → " + esc(r.sku) + " · " + esc(r.nome) + "</div>"; }).join("") + (novas.length > 50 ? "<div>…</div>" : "") + "</div>";
    if (dups.length) h += '<div class="previa-grupo dup"><h4>= ' + contar(dups.length, "duplicado", "duplicados") + " (já iguais, nada muda)</h4>" + esc(dups.slice(0, 30).join(", ")) + "</div>";
    if (invalidas && invalidas.length) h += '<div class="previa-grupo dup"><h4>Linhas ignoradas (faltando dado)</h4>' + esc(invalidas.join(", ")) + "</div>";
    if (conflitos.length) h += '<div class="previa-grupo conf"><h4>✕ ' + contar(conflitos.length, "conflito", "conflitos") + ": o mesmo EAN com SKUs diferentes. Escolha um pra cada.</h4>" +
      conflitos.map(function (c, ci) {
        return '<div class="conflito"><b>' + esc(c.ean) + "</b>" + c.opcoes.map(function (o, oi) {
          return '<label><input type="radio" name="cf' + ci + '" data-cf="' + ci + '" data-op="' + oi + '"> ' + esc(o.sku) + " · " + esc(o.nome) + (o.atual ? " (atual)" : "") + "</label>";
        }).join("") + "</div>";
      }).join("") + "</div>";
    h += '<button class="btn preto" id="btn-gravar-previa" type="button" style="margin-top:12px"></button><div class="status-line" id="previa-status"></div>';
    $("previa").innerHTML = h;
    atualizarGravar();
    $("previa").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function atualizarGravar() {
    var b = $("btn-gravar-previa"); if (!b || !previa) return;
    var faltam = previa.conflitos.length - Object.keys(previa.escolha).length;
    b.disabled = faltam > 0 || (!previa.novas.length && !previa.conflitos.length);
    b.textContent = faltam > 0 ? "Escolha os " + faltam + " conflito(s) pra gravar" : "Gravar " + (previa.novas.length + previa.conflitos.length) + " código(s)";
  }
  $("previa").addEventListener("change", function (ev) {
    var r = ev.target.closest("[data-cf]");
    if (!r || !previa) return;
    previa.escolha[r.getAttribute("data-cf")] = parseInt(r.getAttribute("data-op"), 10);
    atualizarGravar();
  });
  $("previa").addEventListener("click", function (ev) {
    if (ev.target.id !== "btn-gravar-previa" || !previa) return;
    var quem = lsGet("cs.quem", ""), n = 0;
    previa.novas.forEach(function (r) { mapa[r.ean] = { sku: r.sku, nome: r.nome, quando: Date.now(), quem: quem + " (lote)" }; n++; });
    previa.conflitos.forEach(function (c, ci) {
      var o = c.opcoes[previa.escolha[ci]];
      if (!o.atual) { mapa[c.ean] = { sku: o.sku, nome: o.nome, quando: Date.now(), quem: quem + " (lote)" }; n++; }
    });
    salvarMapa();
    previa = null;
    $("in-mapa").value = "";
    $("previa").innerHTML = '<div class="status-line">' + contar(n, "código gravado", "códigos gravados") + ".</div>";
    renderCodigos();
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
      navigator.share({ files: [f], title: "Etiquetas do treino" }).then(function () { st.textContent = "Compartilhado. Imprima e recorte as 3."; })
        .catch(function (err) { st.textContent = err && err.name === "AbortError" ? "Cancelado." : "Toque e segure a imagem e escolha Salvar Imagem."; });
    } else st.textContent = "Este navegador não compartilha imagem direto. Toque e segure a imagem ou use Baixar como arquivo.";
  });

  /* ================= início ================= */
  /* formulário sempre limpo ao abrir (inclusive quando o navegador tenta restaurar campos) */
  function limparForm() { pedidoFoto = null; $("origem-foto").classList.add("hidden"); pedidoCodigo = null; $("origem-codigo").classList.add("hidden"); avisoSetup(""); ["in-pedido", "in-itens", "in-quem", "in-codigo", "in-mapa"].forEach(function (id) { $(id).value = ""; }); validarSetup(); }
  limparForm();
  window.addEventListener("pageshow", function (e) { if (e.persisted && state.etapa === 1) limparForm(); });

  var salvo = lsGet("cs.andamento", null);
  if (salvo && salvo.itens && salvo.itens.length) {
    state = salvo;
    if (!state.log) state.log = [];
    if (state.travado) {
      /* travado: volta direto pra trava, sem opção de descartar */
      renderCheck(); irEtapa(2);
    } else {
      /* mostra a escolha sem mexer no estado salvo: recarregar aqui não perde nada */
      ["view-setup", "view-check", "view-photo", "view-proof"].forEach(function (id) { $(id).classList.add("hidden"); });
      $("view-retomar").classList.remove("hidden");
      var c = totalConf(), t = totalQtd();
      $("retomar-txt").textContent = (state.exemplo ? "TREINO · " : "") + state.pedido + " · " + c + " de " + t + " · " + state.quem;
      atualizarTitulo("Continuar?");
    }
  } else irEtapa(1);
  $("btn-retomar").addEventListener("click", function () {
    logar("retomado", "Conferência retomada depois de reabrir o app");
    renderCheck(); irEtapa(2);
  });
  $("btn-descartar").addEventListener("click", function () {
    doisToques(this, "Toque de novo pra descartar", async function () { await registrarCancelada("Descartada ao reabrir o app"); recomecar(); });
  });
  purgar();

  /* ================= instalar na tela inicial ================= */
  (function () {
    var ua = navigator.userAgent || "";
    var ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var android = /android/i.test(ua);
    var instalado = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    var dispensou = 0; try { dispensou = +localStorage.getItem("cs.instalarX") || 0; } catch (e) {}
    var pedido = null;
    function mostrar() { if (!instalado && Date.now() - dispensou > 7 * 864e5) $("instalar").classList.remove("hidden"); }
    function passos(lista) { $("mi-passos").innerHTML = lista.map(function (x) { return "<li>" + x + "</li>"; }).join(""); $("modal-instalar").classList.remove("hidden"); }
    window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); pedido = e; mostrar(); });
    window.addEventListener("appinstalled", function () { instalado = true; $("instalar").classList.add("hidden"); });
    if (ios || android) mostrar();
    $("btn-instalar").addEventListener("click", function () {
      if (pedido) { pedido.prompt(); pedido.userChoice.then(function (r) { if (r && r.outcome === "accepted") $("instalar").classList.add("hidden"); pedido = null; }); return; }
      var dentroDeApp = /fban|fbav|instagram|whatsapp|line\/|crios|fxios|edgios/i.test(ua);
      if (dentroDeApp && ios) { passos(["Abra este link no <b>Safari</b> (no WhatsApp ou Instagram: ⋯ → <b>Abrir no navegador</b>).", "Toque em <span class=\"ic\">Compartilhar ⬆︎</span> na barra de baixo.", "Escolha <b>Adicionar à Tela de Início</b> e toque em <b>Adicionar</b>."]); return; }
      if (dentroDeApp) { passos(["Abra este link no <b>Chrome</b> (no WhatsApp ou Instagram: ⋮ → <b>Abrir no navegador</b>).", "Toque em <b>Instalar</b> de novo."]); return; }
      if (ios) { passos(["Toque em <span class=\"ic\">Compartilhar ⬆︎</span> na barra do Safari.", "Role e escolha <b>Adicionar à Tela de Início</b>.", "Toque em <b>Adicionar</b>. O ícone <b>Conferência</b> aparece na tela."]); return; }
      passos(["Toque no menu <span class=\"ic\">⋮</span> do navegador (Chrome).", "Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.", "Confirme. O ícone <b>Conferência</b> aparece na tela."]);
    });
    $("mi-ok").addEventListener("click", function () { $("modal-instalar").classList.add("hidden"); });
    $("btn-instalar-x").addEventListener("click", function () { $("instalar").classList.add("hidden"); try { localStorage.setItem("cs.instalarX", String(Date.now())); } catch (e) {} });
    /* atalho do ícone (segurar o ícone no Android): abre direto o leitor de QR */
    if (/[?&]acao=qr\b/.test(location.search)) setTimeout(function () { var b = $("btn-cod-pedido"); if (b && !$("view-setup").classList.contains("hidden")) b.click(); }, 400);
  })();

  if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("sw.js").catch(function () {});
})();
