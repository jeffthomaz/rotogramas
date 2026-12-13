// Rotogramas: login (mesma senha do painel de frotas) e quadros das frentes de colheita.
// Os dados vêm criptografados em dados.js (ver ferramentas/gerar.py); nada sai do navegador.
(function () {
  "use strict";
  var R = window.ROTO, enc = new TextEncoder(), dec = new TextDecoder();
  var SESSAO = "rotogramas-sessao", ESCOLHAS = "rotogramas-frentes";
  var $ = function (id) { return document.getElementById(id); };
  var conteudo = $("conteudo"), D = null, CHAVE = null, TOKEN = "";

  function bin(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function b64(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))); }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join(""); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function abrir(k, blob, aad) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: bin(blob.iv), additionalData: enc.encode(aad) }, k, bin(blob.ct)); }
  function aes(raw) { return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt", "encrypt"]); }
  function guardar(chave, v) { try { if (v == null) sessionStorage.removeItem(chave); else sessionStorage.setItem(chave, JSON.stringify(v)); } catch (e) {} }
  function ler(chave) { try { return JSON.parse(sessionStorage.getItem(chave) || "null"); } catch (e) { return null; } }
  // As fazendas escolhidas ficam neste navegador (localStorage), para valerem de um dia para o outro.
  // Cada aba guarda as suas escolhas ("ctt:3" e "fert:3" são frentes diferentes). Escolhas antigas, sem aba, eram da CTT.
  var ABA = "ctt";
  function todas() {
    var o; try { o = JSON.parse(localStorage.getItem(ESCOLHAS) || "{}") || {}; } catch (e) { o = {}; }
    Object.keys(o).forEach(function (k) { if (k.indexOf(":") < 0) { if (!o["ctt:" + k]) o["ctt:" + k] = o[k]; delete o[k]; } });
    return o;
  }
  function escolhas() { var o = todas(), r = {}; Object.keys(o).forEach(function (k) { if (k.indexOf(ABA + ":") === 0) r[k.slice(ABA.length + 1)] = o[k]; }); return r; }
  function salvarEscolhas(E) {
    var o = todas(); Object.keys(o).forEach(function (k) { if (k.indexOf(ABA + ":") === 0) delete o[k]; });
    Object.keys(E).forEach(function (n) { o[ABA + ":" + n] = E[n]; });
    try { localStorage.setItem(ESCOLHAS, JSON.stringify(o)); } catch (e) {}
  }
  // Ordem dos quadros (11/12/2026): arrastar e soltar, ou as setas; guardada por aba neste navegador.
  function ordem(A) {
    var o; try { o = (JSON.parse(localStorage.getItem("rotogramas-ordem") || "{}") || {})[A.id]; } catch (e) { o = null; }
    o = (o || []).filter(function (n) { return A.frentes.indexOf(n) >= 0; });
    return o.concat(A.frentes.filter(function (n) { return o.indexOf(n) < 0; }));
  }
  function salvarOrdem(A, o) {
    var t; try { t = JSON.parse(localStorage.getItem("rotogramas-ordem") || "{}") || {}; } catch (e) { t = {}; }
    if (o) t[A.id] = o; else delete t[A.id];
    try { localStorage.setItem("rotogramas-ordem", JSON.stringify(t)); } catch (e) {}
  }
  function mover(n, para) {
    var A = abaAtual(), o = ordem(A), i = o.indexOf(n);
    if (i < 0) return;
    o.splice(i, 1);
    if (typeof para === "number") o.splice(Math.max(0, Math.min(o.length, para)), 0, n);
    salvarOrdem(A, o);
  }
  function abaAtual() { return D.abas.filter(function (a) { return a.id === ABA; })[0] || D.abas[0]; }

  function entrar(raw, nome, token) {
    return aes(raw).then(function (k) { CHAVE = k; return abrir(k, R.dados, "rotogramas"); }).then(function (b) {
      D = JSON.parse(dec.decode(b));
      LINHAS = Math.max.apply(null, D.fazendas.map(function (f) { return f.rota.length; }).concat([1]));
      document.documentElement.style.setProperty("--linhas", LINHAS);
      if (!D.abas) D.abas = [{ id: "ctt", nome: "CTT", titulo: "frentes de colheita", frentes: D.frentes }];
      try { var a0 = localStorage.getItem("rotogramas-aba"); if (D.abas.some(function (a) { return a.id === a0; })) ABA = a0; } catch (e) {}
      TOKEN = token || "";
      // Token geral do painel (13/12/2026): todo usuário com acesso pode salvar trajetos.
      var pTk = !TOKEN && R.tk ? abrir(CHAVE, R.tk, "token-rotogramas").then(function (t) { TOKEN = dec.decode(t); }, function () {}) : Promise.resolve();
      guardar(SESSAO, { k: b64(raw), n: nome, t: TOKEN });
      $("quem-nome").textContent = nome; $("quem").hidden = false;
      return pTk.then(function () { guardar(SESSAO, { k: b64(raw), n: nome, t: TOKEN }); desenhar(); return carregarExtras(); }).then(desenhar);
    });
  }

  // ---------- quadros ----------
  function rotulo(f) { return f.cod + " · " + f.nome; }
  function porRotulo(txt) {
    txt = (txt || "").trim().toUpperCase();
    if (!txt) return null;
    var cod = txt.split(/[\s·-]+/)[0];
    for (var i = 0; i < D.fazendas.length; i++) {
      var f = D.fazendas[i];
      if (rotulo(f).toUpperCase() === txt || f.cod === cod) return f;
    }
    return null;
  }
  // Fertirrigação (11/12/2026): ponto de carregamento da vinhaça de cada frente, guardado junto com a fazenda ("c" + frente).
  var CARREGAMENTOS = ["Saci", "São José", "Pouso Alegre"], LINHAS = 13;
  function quadro(n, esc_, foto) {
    var f = esc_ ? D.fazendas.filter(function (x) { return x.cod === esc_; })[0] : null;
    var carr = ABA === "fert" ? (escolhas()["c" + n] || "") : "";
    var blocoCarr = ABA !== "fert" ? "" : foto ? (carr ? '<span class="carr-foto">Carregamento: <b>' + esc(carr) + "</b></span>" : "") :
      '<label for="carr-' + n + '">Carregamento</label><select id="carr-' + n + '" data-carr="' + n + '"><option value="">Escolha o ponto de carregamento</option>' +
      CARREGAMENTOS.map(function (c) { return '<option' + (c === carr ? " selected" : "") + ">" + esc(c) + "</option>"; }).join("") + "</select>";
    var corpo, resumo;
    if (!f) {
      resumo = "Nenhuma fazenda escolhida";
      corpo = '<div class="vazio-frente"><p>Escolha a fazenda onde a frente está para ver as cercas de velocidade do trajeto.</p></div>';
    } else if (!f.rota.length) {
      resumo = esc(f.nome);
      corpo = '<div class="vazio-frente"><p>Nenhuma cerca de velocidade cadastrada no trajeto da ' + esc(f.nome) + " (" + esc(f.cod) + ").</p></div>";
    } else {
      var lims = f.rota.map(function (c) { return D.cercas[c].lim; }), menor = Math.min.apply(null, lims);
      resumo = (foto ? "" : esc(f.nome) + " · ") + f.rota.length + (f.rota.length === 1 ? " cerca" : " cercas") + " · menor limite " + menor + " km/h";
      corpo = '<ol class="rota" aria-label="Cercas no trajeto, saindo da usina">' + f.rota.map(function (c, i) {
        var C = D.cercas[c];
        // Lista compacta (11/12/2026): uma linha por cerca, com Carregado/Vazio ao lado do nome; todo quadro tem as mesmas
        // linhas (o maior trajeto da lista), como a planilha, para os quadros ficarem do mesmo tamanho.
        return '<li class="' + (C.lim === menor ? "minimo" : "") + '" title="' + esc(C.orig) + " · " + C.lim + ' km/h"><span class="ord">' + (i + 1) + "</span>" +
          '<span class="cerca-nome">' + esc(C.nome) + '</span><span class="tag ' + C.carga + '">' + C.carga + "</span>" +
          '<span class="placa' + (C.lim >= 100 ? " alto" : "") + '" aria-label="Limite ' + C.lim + ' km/h">' + C.lim + "</span></li>";
      }).join("") + new Array(Math.max(0, LINHAS - f.rota.length) + 1).join('<li class="sobra" aria-hidden="true"><span class="ord"></span><span class="cerca-nome">-</span></li>') + "</ol>";
    }
    return '<article class="frente" data-frente="' + n + '"><header>' +
      (foto ? "" : '<span class="arrastar" draggable="true" data-arrastar="' + n + '" title="Arraste para mudar o quadro de lugar" aria-hidden="true">⠿</span>') +
      '<span class="num">' + n + "</span><div><h2>FRENTE " + n + '</h2><p class="resumo">' + resumo + "</p></div>" +
      (foto ? "" : '<span class="setas"><button type="button" data-mover="-1" data-n="' + n + '" aria-label="Mover a Frente ' + n + ' para antes">◀</button><button type="button" data-mover="1" data-n="' + n + '" aria-label="Mover a Frente ' + n + ' para depois">▶</button></span>') + "</header>" +
      (foto ? '<div class="escolha"><span class="faz-foto">' + esc(rotulo(f)) + "</span>" + blocoCarr + "</div>" :
      '<div class="escolha"><label for="faz-' + n + '">Fazenda da frente</label><div class="linha">' +
      '<input id="faz-' + n + '" list="lista-fazendas" placeholder="Código ou nome da fazenda" value="' + (f ? esc(rotulo(f)) : "") + '" data-faz="' + n + '" autocomplete="off">' +
      (f && D.geo && D.geo[f.cod] ? '<button type="button" class="b-mapa" data-mapa="' + esc(f.cod) + '" data-n="' + n + '" title="Ver no mapa o ponto inicial e o final" aria-label="Ver no mapa a ' + esc(f.nome) + '"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/></svg></button>' : "") +
      (f ? '<button type="button" data-limpar="' + n + '">Limpar</button>' : "") + "</div>" +
      '<p class="aviso-escolha" id="av-' + n + '" role="alert"></p>' + blocoCarr + "</div>") + corpo + "</article>";
  }
  function desenhar() {
    var E = escolhas(), A = abaAtual();
    var podeCopiar = !!(navigator.clipboard && window.ClipboardItem);
    conteudo.innerHTML =
      '<div class="abas" role="tablist" aria-label="Áreas">' + D.abas.map(function (a) {
        return '<button type="button" role="tab" data-aba="' + a.id + '" aria-selected="' + (a.id === A.id) + '"><span class="aba-ic" aria-hidden="true">' + (a.id === "fert" ? "💧" : "🌾") + "</span>" + esc(a.nome) + "</button>";
      }).join("") + "</div>" +
      '<div class="acoes">' + (podeCopiar ? '<button type="button" data-foto="copiar">📋 Copiar imagem</button>' : "") +
      '<button type="button" data-foto="baixar">⬇ Baixar imagem</button>' + '<button type="button" class="b-add" data-adicionar>➕ Adicionar trajeto</button>' + '<span class="acoes-nota" id="foto-nota" aria-live="polite">A imagem leva só as frentes com cercas no trajeto.</span></div>' +
      '<div class="intro"><p>Escolha a fazenda de cada frente. A lista mostra as cercas na ordem do trajeto, saindo da usina, com o limite de velocidade de cada uma. O menor limite do trajeto fica destacado.</p>' +
      '<div class="legenda"><span><span class="tag Carregado">Carregado</span> limite para o caminhão carregado (vale para toda cerca sem limite de vazio)</span><span><span class="tag Vazio">Vazio</span> limite para o caminhão vazio</span></div></div>' +
      '<datalist id="lista-fazendas">' + D.fazendas.map(function (f) { return '<option value="' + esc(rotulo(f)) + '">' + (f.rota.length ? f.rota.length + " cercas" : "sem cercas") + "</option>"; }).join("") + "</datalist>" +
      '<div class="frentes' + (A.frentes.length === 4 ? " frentes4" : "") + '">' + ordem(A).map(function (n) { return quadro(n, E[n]); }).join("") + "</div>" +
      (JSON.stringify(ordem(A)) !== JSON.stringify(A.frentes) ? '<p class="ordem-nota">Quadros em ordem personalizada. <button type="button" data-ordem-padrao>Voltar à ordem das frentes</button></p>' : "");
  }
  function trocar(n, cod) {
    var E = escolhas();
    if (cod) E[n] = cod; else delete E[n];
    salvarEscolhas(E);
    // O "change" pode vir de novo no blur do campo que acabou de ser trocado: desenha só se o quadro ainda está na página.
    var el = conteudo.querySelector('[data-frente="' + n + '"]');
    if (!el || !el.isConnected) return;
    var t = document.createElement("div"); t.innerHTML = quadro(n, cod);
    try { el.replaceWith(t.firstChild); } catch (e) {}
  }
  conteudo.addEventListener("change", function (e) {
    var sc = e.target.closest("select[data-carr]");
    if (sc) {
      var nc = sc.getAttribute("data-carr"), E2 = escolhas();
      if (sc.value) E2["c" + nc] = sc.value; else delete E2["c" + nc];
      salvarEscolhas(E2);
      var el = conteudo.querySelector('[data-frente="' + nc + '"]'), t = document.createElement("div");
      t.innerHTML = quadro(+nc, E2[nc]); if (el) el.replaceWith(t.firstChild);
      var ns = $("carr-" + nc); if (ns) ns.focus();
      return;
    }
    var inp = e.target.closest("input[data-faz]");
    if (!inp) return;
    var n = inp.getAttribute("data-faz"), f = porRotulo(inp.value);
    if (f && escolhas()[n] === f.cod && inp.value === rotulo(f)) return;
    if (!inp.value.trim()) { trocar(n, null); return; }
    if (!f) { $("av-" + n).textContent = "Fazenda não encontrada. Digite o código ou escolha da lista."; return; }
    trocar(n, f.cod);
    var novo = $("faz-" + n); if (novo) novo.focus();
  });
  // ---------- imagem (copiar / baixar): só as frentes cuja fazenda tem cercas no trajeto ----------
  function hoje() { var d = new Date(); return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear(); }
  async function gerarImagem() {
    var E = escolhas(), A = abaAtual(), ativas = ordem(A).filter(function (n) {
      var f = E[n] && D.fazendas.filter(function (x) { return x.cod === E[n]; })[0]; return f && f.rota.length;
    });
    if (!ativas.length) throw new Error("vazio");
    var col = Math.min(3, ativas.length), w = Math.max(760, col * 470 + (col - 1) * 16 + 48);
    var box = document.createElement("div");
    box.className = "foto"; box.style.width = w + "px";
    box.innerHTML = '<div class="foto-cab"><img src="logo-branco.png" alt=""><div><h2>ROTOGRAMAS MONITORAMENTO COMPORTAMENTAL · ' + esc(A.nome.toUpperCase()) + "</h2><p>Cercas de velocidade no trajeto das " + esc(A.titulo) + " · " + hoje() + "</p></div></div>" +
      '<div class="frentes" style="grid-template-columns:repeat(' + col + ',1fr)">' + ativas.map(function (n) { return quadro(n, E[n], true); }).join("") + "</div>" +
      '<div class="legenda foto-leg"><span><span class="tag Carregado">Carregado</span> caminhão carregado</span><span><span class="tag Vazio">Vazio</span> caminhão vazio</span><span>Ordem do trajeto saindo da usina</span></div>';
    document.body.appendChild(box);
    try {
      await new Promise(function (r) { var im = box.querySelector("img"); if (im.complete) r(); else { im.onload = im.onerror = r; } });
      // Resolução máxima (11/12/2026): 4x, limitada para o lado maior não passar de 16.000 px (limite do canvas do navegador).
      var r = box.getBoundingClientRect(), escala = Math.max(1, Math.min(4, Math.floor(16000 / Math.max(r.width, r.height, 1))));
      return await window.htmlToImage.toBlob(box, { pixelRatio: escala, backgroundColor: "#EDF0EA", style: { position: "static", left: "0", top: "0", margin: "0" } });
    } finally { box.remove(); }
  }
  async function foto(acao, b) {
    var nota = $("foto-nota"), t0 = b.textContent;
    if (!window.htmlToImage) { nota.textContent = "Não foi possível carregar o gerador de imagem."; return; }
    b.disabled = true; b.textContent = "Gerando…";
    try {
      if (acao === "copiar") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": gerarImagem() })]);
        nota.textContent = "Imagem copiada. Cole com Ctrl+V no WhatsApp ou no e-mail.";
      } else {
        var blob = await gerarImagem(), a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = "rotogramas-" + ABA + "-" + hoje().split("/").reverse().join("-") + ".png";
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
        nota.textContent = "Imagem baixada.";
      }
    } catch (err) {
      nota.textContent = err && err.message === "vazio" ? "Nenhuma frente com fazenda que tenha cercas no trajeto. Escolha as fazendas primeiro." : "Não foi possível gerar a imagem. Use o Chrome ou o Edge atualizados.";
    }
    b.disabled = false; b.textContent = t0;
  }
  // ---------- mapa (popup, só CTT): ponto inicial (usina) e final (fazenda, com o contorno dos talhões) ----------
  var leafletP = null, mapaL = null;
  function carregarLeaflet() {
    if (window.L) return Promise.resolve();
    if (leafletP) return leafletP;
    leafletP = new Promise(function (ok, erro) {
      var css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"; document.head.appendChild(css);
      var js = document.createElement("script"); js.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"; js.onload = ok; js.onerror = function () { leafletP = null; erro(); }; document.head.appendChild(js);
    });
    return leafletP;
  }
  function aneis(a) { var x = a[0], y = a[1], r = [[y / 1e5, x / 1e5]]; for (var i = 2; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; r.push([y / 1e5, x / 1e5]); } return r; }
  // carr: null na CTT (usina -> fazenda); na Fertirrigação, o ponto de carregamento da frente ("" se não escolhido).
  function abrirMapa(cod, carr) {
    var f = D.fazendas.filter(function (x) { return x.cod === cod; })[0], G = D.geo[cod], I = D.inicio, dlg = $("dlg-mapa");
    $("dlg-titulo").textContent = f.cod + " · " + f.nome + (carr ? " · carregamento " + carr : "");
    $("dlg-sub").textContent = carr == null ? "Ponto inicial (usina) e ponto final (fazenda)" : "Do ponto de carregamento até a fazenda";
    $("dlg-nota").textContent = "Carregando o mapa…";
    var gm = $("dlg-gmaps"); gm.hidden = true;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    gm.href = linkMaps(f, G, I, cod, carr); gm.hidden = false;
    carregarLeaflet().then(function () { try { if (carr == null) desenharMapa(f, G, I, cod); else desenharMapaFert(f, G, cod, carr); } catch (err) { console.error(err); $("dlg-nota").textContent = "Erro ao desenhar o mapa: " + (err && err.message || err); } },
      function () { $("dlg-nota").textContent = "Não foi possível carregar o mapa. Verifique a internet e tente de novo."; });
  }
  // Google Maps (13/12/2026): rota de carro com até 8 pontos de passagem tirados do trajeto real, para o Maps seguir
  // as mesmas estradas. Sem trajeto, vai só de um ponto ao outro e o Maps escolhe o caminho.
  function linkMaps(f, G, I, cod, carr) {
    var TJ = carr == null ? D.trajetos && D.trajetos[cod] : carr && D.trajetosF && D.trajetosF[carr + ":" + cod];
    var ll = function (p) { return p[0].toFixed(6) + "," + p[1].toFixed(6); }, ini = carr == null ? I.c : null, fim = G.c, meio = [];
    if (TJ) {
      var lin = (carr == null ? TJ.vazio || TJ.carregado : TJ.carregado || TJ.vazio) || TJ.linha;
      lin = lin.slice(); var dist = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
      var ref = carr == null ? I.c : TJ.linha[0];
      if (dist(lin[lin.length - 1], ref) < dist(lin[0], ref)) lin.reverse();  // usina/carregamento -> fazenda
      ini = lin[0]; fim = lin[lin.length - 1];
      for (var k = 1; k <= 8; k++) meio.push(lin[Math.round(k * (lin.length - 1) / 9)]);
    }
    return "https://www.google.com/maps/dir/?api=1" + (ini ? "&origin=" + ll(ini) : "") + "&destination=" + ll(fim) +
      (meio.length ? "&waypoints=" + encodeURIComponent(meio.map(ll).join("|")) : "") + "&travelmode=driving";
  }
  function desenharMapa(f, G, I, cod) {
    {
      if (mapaL) { mapaL.remove(); mapaL = null; }
      var L = window.L;
      // A vista tem que existir antes de pôr polígonos e linhas (o Leaflet recusa: "Set map center and zoom first").
      mapaL = L.map("mapa", { zoomControl: true }).setView(I.c, 11);
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18, attribution: "Imagens © Esri" }).addTo(mapaL);
      var cont = L.featureGroup(G.r.map(function (a) { return L.polygon(aneis(a), { color: "#E9A800", weight: 1.5, fillColor: "#E9A800", fillOpacity: .18 }); })).addTo(mapaL);
      // Trajeto real (11/12/2026): linha do Histórico Detalhado do vFleets e as cercas nos pontos de referência de mesmo nome.
      var TJ = D.trajetos && D.trajetos[cod], fimC = TJ ? TJ.linha[0] : G.c, limites = L.featureGroup().addTo(mapaL);
      if (TJ) var legenda = linhasCarga(L, TJ, false);
      // Placas: coordenada oficial da cerca (cercas_coord) ou, sem ela, a posição achada nos alertas do trajeto.
      // Carregado e vazio no mesmo ponto viram uma placa só (ex.: "10 | 20"), com os dois limites no balão.
      var grupos = {};
      f.rota.forEach(function (c, i) {
        var C = D.cercas[c], pt = C.lim < 40 ? (C.pos || (TJ && TJ.cercas[c])) : null;
        if (!pt) return;
        var k = pt[0].toFixed(4) + "," + pt[1].toFixed(4);
        (grupos[k] = grupos[k] || { pt: pt, itens: [] }).itens.push({ i: i, C: C });
      });
      Object.keys(grupos).forEach(function (k) {
        var g = grupos[k], lims = g.itens.map(function (x) { return x.C.lim; }), dupla = g.itens.length > 1;
        L.marker(g.pt, { icon: L.divIcon({ className: "", html: '<span class="placa-m' + (dupla ? " dupla" : "") + '">' + lims.join(dupla ? "|" : "") + "</span>", iconSize: dupla ? [44, 30] : [30, 30], iconAnchor: dupla ? [22, 15] : [15, 15] }), zIndexOffset: 500 })
          .addTo(limites).bindTooltip(g.itens.map(function (x) { return (x.i + 1) + ". " + x.C.nome + " · " + x.C.lim + " km/h (" + x.C.carga.toLowerCase() + ")"; }).join("<br>"), { direction: "top", offset: [0, -14], className: "rot-tip" });
      });
      if (!TJ) {
        L.polyline([I.c, G.c], { color: "#fff", weight: 2, dashArray: "6 6", opacity: .9 }).addTo(mapaL);
      }
      var pino = function (cor, txt) { return L.divIcon({ className: "", html: '<span class="pino" style="background:' + cor + '">' + txt + "</span>", iconSize: [34, 34], iconAnchor: [17, 17] }); };
      L.marker(I.c, { icon: pino("#0F4A2A", "I"), title: "Ponto inicial", zIndexOffset: 1000 }).addTo(mapaL).bindTooltip("Início · " + I.nome, { permanent: true, direction: "right", offset: [14, 0], className: "rot-tip" });
      L.marker(fimC, { icon: pino("#C8262B", "F"), title: "Ponto final", zIndexOffset: 1000 }).addTo(mapaL).bindTooltip("Fim · " + f.nome, { permanent: true, direction: "right", offset: [14, 0], className: "rot-tip" });
      var caixa = cont.getBounds().extend(I.c);
      if (TJ) [TJ.linha, TJ.carregado, TJ.vazio].forEach(function (l) { if (l) caixa.extend(L.latLngBounds(l)); });
      if (limites.getLayers().length) caixa.extend(limites.getBounds());
      mapaL.fitBounds(caixa, { padding: [50, 50] });
      setTimeout(function () { if (mapaL) mapaL.invalidateSize(); }, 50);
      if (TJ) {
        var achadas = f.rota.filter(function (c) { return D.cercas[c].lim < 40 && (D.cercas[c].pos || TJ.cercas[c]); }).length;
        var ida = TJ.sentido === "ida";
        $("dlg-nota").textContent = "Trajeto real feito pelo veículo " + TJ.fonte.split(" - ")[0] + " em " + TJ.fonte.split(", ")[1] +
          (ida ? " na ida, vazio (saiu da usina " + TJ.saida + ", chegou à fazenda " + TJ.chegada : " na volta, carregado (saiu da fazenda " + TJ.saida + ", chegou à usina " + TJ.chegada) + ", " + String(TJ.km).replace(".", ",") +
          " km). Linha " + legenda + ". " + achadas + " de " + f.rota.filter(function (c) { return D.cercas[c].lim < 40; }).length + " cercas localizadas no mapa; rodovia, estrada de terra e perímetro urbano são trechos e não aparecem como ponto. Passe o mouse nas placas para ver o nome.";
      } else {
        var km = mapaL.distance(I.c, G.c) / 1000;
        $("dlg-nota").textContent = "Distância em linha reta: " + km.toFixed(1).replace(".", ",") + " km. A linha tracejada só liga os dois pontos; ainda não temos o trajeto real desta fazenda.";
      }
    }
  }
  // Verde = carregado, azul = vazio. O vazio vai mais largo por baixo: onde os dois usam a mesma estrada, aparece o verde com borda azul.
  var COR_CAR = "#2E9D4F", COR_VAZ = "#2F6FB3";
  function linhasCarga(L, TJ, fert) {
    var car = TJ.carregado, vaz = TJ.vazio;
    if (!car && !vaz) { if (TJ.sentido === "ida") vaz = TJ.linha; else car = TJ.linha; }
    if (vaz) { L.polyline(vaz, { color: "#0A2A19", weight: 10, opacity: .45 }).addTo(mapaL); L.polyline(vaz, { color: COR_VAZ, weight: 7, opacity: 1 }).addTo(mapaL); }
    if (car) { if (!vaz) L.polyline(car, { color: "#0A2A19", weight: 8, opacity: .45 }).addTo(mapaL); L.polyline(car, { color: COR_CAR, weight: vaz ? 3.5 : 5, opacity: 1 }).addTo(mapaL); }
    return (car ? "verde = carregado" : "") + (car && vaz ? ", " : "") + (vaz ? "azul = vazio" : "") + (car && !vaz ? " (o arquivo não tem a " + (fert ? "volta vazio" : "ida vazio") + ")" : "") + (vaz && !car ? " (o arquivo não tem a " + (fert ? "ida carregado" : "volta carregado") + ")" : "");
  }
  function desenharMapaFert(f, G, cod, carr) {
    if (mapaL) { mapaL.remove(); mapaL = null; }
    var L = window.L, TJ = carr && D.trajetosF && D.trajetosF[carr + ":" + cod];
    mapaL = L.map("mapa", { zoomControl: true }).setView(G.c, 12);
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18, attribution: "Imagens © Esri" }).addTo(mapaL);
    var cont = L.featureGroup(G.r.map(function (a) { return L.polygon(aneis(a), { color: "#E9A800", weight: 1.5, fillColor: "#E9A800", fillOpacity: .18 }); })).addTo(mapaL);
    var pino = function (cor, txt) { return L.divIcon({ className: "", html: '<span class="pino" style="background:' + cor + '">' + txt + "</span>", iconSize: [34, 34], iconAnchor: [17, 17] }); };
    var caixa = cont.getBounds(), fimC = G.c;
    if (TJ) {
      var legenda = linhasCarga(L, TJ, true);
      Object.keys(TJ.cercas).forEach(function (c) {
        var C = D.cercas[c];
        L.marker(C.pos || TJ.cercas[c], { icon: L.divIcon({ className: "", html: '<span class="placa-m">' + C.lim + "</span>", iconSize: [30, 30], iconAnchor: [15, 15] }), zIndexOffset: 500 })
          .addTo(mapaL).bindTooltip(C.nome + " · " + C.lim + " km/h (" + C.carga.toLowerCase() + ")", { direction: "top", offset: [0, -14], className: "rot-tip" });
      });
      fimC = TJ.linha[TJ.linha.length - 1];
      L.marker(TJ.linha[0], { icon: pino("#0F4A2A", "I"), zIndexOffset: 1000 }).addTo(mapaL).bindTooltip("Início · carregamento " + carr, { permanent: true, direction: "right", offset: [14, 0], className: "rot-tip" });
      [TJ.linha, TJ.carregado, TJ.vazio].forEach(function (l) { if (l) caixa.extend(L.latLngBounds(l)); });
    }
    L.marker(fimC, { icon: pino("#C8262B", "F"), zIndexOffset: 1000 }).addTo(mapaL).bindTooltip("Fim · " + f.nome, { permanent: true, direction: "right", offset: [14, 0], className: "rot-tip" });
    mapaL.fitBounds(caixa, { padding: [50, 50] });
    setTimeout(function () { if (mapaL) mapaL.invalidateSize(); }, 50);
    $("dlg-nota").textContent = TJ ? "Trajeto real feito pelo veículo " + TJ.fonte.split(" - ")[0] + " em " + TJ.fonte.split(", ")[1] + ", do carregamento " + carr + " até a fazenda (saída " + TJ.saida + ", chegada " + TJ.chegada + ", " + String(TJ.km).replace(".", ",") +
      " km). Linha " + legenda + ". " + Object.keys(TJ.cercas).length + " cercas de velocidade no caminho. Passe o mouse nas placas para ver o nome."
      : !carr ? "Escolha o carregamento da frente para ver o trajeto até a fazenda." : "Ainda não temos o trajeto do carregamento " + carr + " até esta fazenda. Adicione com o botão ➕ Adicionar trajeto.";
  }
  document.addEventListener("click", function (e) {
    var d = $("dlg-mapa");
    if (e.target.closest("[data-fechar-mapa]") || e.target === d) { if (d.close) d.close(); else d.removeAttribute("open"); }
  });
  conteudo.addEventListener("click", function (e) {
    if (e.target.closest("button[data-adicionar]")) { abrirAdicionar(); return; }
    var bmv = e.target.closest("button[data-mover]");
    if (bmv) {
      var nn = +bmv.getAttribute("data-n"), o = ordem(abaAtual()), i = o.indexOf(nn), dir = +bmv.getAttribute("data-mover");
      mover(nn, i + dir); desenhar();
      var nb2 = conteudo.querySelector('button[data-mover="' + dir + '"][data-n="' + nn + '"]'); if (nb2) nb2.focus();
      return;
    }
    if (e.target.closest("button[data-ordem-padrao]")) { salvarOrdem(abaAtual(), null); desenhar(); return; }
    var bm = e.target.closest("button[data-mapa]");
    if (bm) { abrirMapa(bm.getAttribute("data-mapa"), ABA === "fert" ? (escolhas()["c" + bm.getAttribute("data-n")] || "") : null); return; }
    var ba = e.target.closest("button[data-aba]");
    if (ba) { ABA = ba.getAttribute("data-aba"); try { localStorage.setItem("rotogramas-aba", ABA); } catch (x) {} desenhar(); var nb = conteudo.querySelector('[data-aba="' + ABA + '"]'); if (nb) nb.focus(); return; }
    var bf = e.target.closest("button[data-foto]");
    if (bf) { foto(bf.getAttribute("data-foto"), bf); return; }
    var b = e.target.closest("button[data-limpar]");
    if (b) { var n = b.getAttribute("data-limpar"); trocar(n, null); var i = $("faz-" + n); if (i) i.focus(); }
  });

  // ---------- adicionar trajeto (13/12/2026) ----------
  // O Histórico Detalhado do vFleets é lido aqui no navegador; só sai daqui o trajeto (coordenadas, horários e a posição
  // das cercas), criptografado com a chave do painel e gravado em trajetos.json no repositório pelo token do usuário.
  // Nome de motorista e CPF do arquivo nunca saem do computador.
  var USINA = [-18.7507, -48.61409], REPO = "jeffthomaz/rotogramas", ARQ_EXTRA = "trajetos.json";
  function distKm(a, b) { return Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 105.4); }
  function lerCsv(txt) {
    var linhas = [], campo = "", linha = [], aspas = false;
    for (var i = 0; i < txt.length; i++) {
      var c = txt[i];
      if (aspas) { if (c === '"') { if (txt[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c; }
      else if (c === '"') aspas = true;
      else if (c === ";") { linha.push(campo); campo = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && txt[i + 1] === "\n") i++; linha.push(campo); linhas.push(linha); linha = []; campo = ""; }
      else campo += c;
    }
    if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
    return linhas.filter(function (l) { return l.length > 1; });
  }
  function pontosDoCsv(buf) {
    var txt; try { txt = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch (e) { txt = new TextDecoder("windows-1252").decode(buf); }
    var L = lerCsv(txt.replace(/^﻿/, "")), cab = L[0].map(function (c) { return c.trim().toUpperCase(); });
    var ix = function (f) { for (var i = 0; i < cab.length; i++) if (f(cab[i])) return i; return -1; };
    var iH = ix(function (c) { return c === "DATA HORA"; }), iLa = ix(function (c) { return c === "LATITUDE"; }), iLo = ix(function (c) { return c === "LONGITUDE"; }),
      iV = ix(function (c) { return c.indexOf("VELOCIDADE") === 0; }), iP = ix(function (c) { return c.indexOf("PONTO") >= 0; }), iPl = ix(function (c) { return c === "PLACA"; });
    if (iH < 0 || iLa < 0 || iLo < 0) throw new Error("O arquivo não parece um Histórico Detalhado do vFleets (faltam as colunas DATA HORA, LATITUDE e LONGITUDE).");
    return L.slice(1).map(function (r) {
      var la = parseFloat(String(r[iLa]).replace(",", ".")), lo = parseFloat(String(r[iLo]).replace(",", "."));
      return isFinite(la) && isFinite(lo) && la !== 0 && lo !== 0 ? { h: r[iH], c: [la, lo], v: parseFloat(r[iV]) || 0, p: iP >= 0 ? (r[iP] || "").trim() : "", veic: iPl >= 0 ? r[iPl] : "" } : null;
    }).filter(Boolean);
  }
  function dentroDe(pt, polys) {
    for (var k = 0; k < polys.length; k++) {
      var poly = polys[k], c = false;
      for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        var yi = poly[i][0], xi = poly[i][1], yj = poly[j][0], xj = poly[j][1];
        if ((yi > pt[0]) !== (yj > pt[0]) && pt[1] < (xj - xi) * (pt[0] - yi) / (yj - yi) + xi) c = !c;
      }
      if (c) return true;
    }
    return false;
  }
  function simplificar(p, tol) {
    if (p.length < 3) return p;
    var a = p[0], b = p[p.length - 1], mx = -1, im = 0, ax = a[1] * 105.4, ay = a[0] * 111.2, dx = b[1] * 105.4 - ax, dy = b[0] * 111.2 - ay, dd = dx * dx + dy * dy || 1;
    for (var i = 1; i < p.length - 1; i++) {
      var px = p[i][1] * 105.4, py = p[i][0] * 111.2, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / dd)), d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d > mx) { mx = d; im = i; }
    }
    if (mx <= tol) return [a, b];
    return simplificar(p.slice(0, im + 1), tol).slice(0, -1).concat(simplificar(p.slice(im), tol));
  }
  var PARAR = ["ALERTA", "ALETA", "VELOCIDADE", "MAXIMA", "DO", "DA", "DE", "A", "O", "E", "NO", "NA", "KM", "H", "TRAJETO", "CARREGADO", "VAZIO", "F"];
  function chave(s) {
    var t = document.createElement("textarea"); t.innerHTML = s; s = t.value;
    s = s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\(.*?\)/g, " ").replace(/[^A-Z ]/g, " ");
    return s.split(/\s+/).filter(function (w) { return w && PARAR.indexOf(w) < 0; });
  }
  function montarTrajeto(f, P, fert) {
    var polys = (D.geo[f.cod] ? D.geo[f.cod].r : []).map(aneis);
    if (!polys.length) throw new Error("Não tenho o contorno da " + f.nome + " no shape da Solinftec.");
    var dentro = []; P.forEach(function (x, i) { if (dentroDe(x.c, polys)) dentro.push(i); });
    if (!dentro.length) throw new Error("O veículo deste arquivo não entrou nos talhões da " + f.cod + " · " + f.nome + ". Confira se é o arquivo certo.");
    var ini = dentro[dentro.length - 1], fim = -1, sentido = "volta", i;
    if (fert) { ini = 0; fim = dentro[0] > 0 ? dentro[0] : dentro[dentro.length - 1]; sentido = "carregamento"; }
    else for (i = ini; i < P.length; i++) if (distKm(P[i].c, USINA) < 0.35) { fim = i; break; }
    if (fim < 0) {
      var ultUs = -1; for (i = 0; i < dentro[0]; i++) if (distKm(P[i].c, USINA) < 0.35) ultUs = i;
      if (ultUs < 0) throw new Error("O arquivo não tem a passagem pela usina (nem na ida, nem na volta).");
      ini = ultUs; fim = P.length - 1; sentido = "ida";
    }
    // Carregado (verde) e vazio (azul), 13/12/2026: CTT vai vazio da usina à fazenda e volta carregado; na fertirrigação
    // sai carregado do ponto de carregamento e volta vazio. Guarda os dois trechos quando o arquivo tem os dois.
    var lin = function (a, b) { return simplificar(P.slice(a, b + 1).map(function (x) { return [+x.c[0].toFixed(6), +x.c[1].toFixed(6)]; }), 0.012); };
    var trCar = null, trVaz = null, firstIn = dentro[0], lastIn = dentro[dentro.length - 1];
    if (fert) {
      trCar = [ini, fim];
      if (lastIn < P.length - 5) trVaz = [lastIn, P.length - 1];
    } else {
      if (sentido === "volta") trCar = [ini, fim];
      var us = -1; for (i = 0; i < firstIn; i++) if (distKm(P[i].c, USINA) < 1.5) us = i;  // o arquivo pode começar já saindo da usina
      if (us < 0 && firstIn > 10 && distKm(P[0].c, USINA) < distKm(P[firstIn].c, USINA) - 5) us = 0;  // começou já na estrada, vindo da usina
      if (us >= 0) trVaz = [us, sentido === "ida" ? P.length - 1 : firstIn];
    }
    var tr = P.slice(ini, fim + 1), linha = simplificar(tr.map(function (x) { return [+x.c[0].toFixed(6), +x.c[1].toFixed(6)]; }), 0.012);
    if (sentido === "ida") linha = linha.slice().reverse();
    var km = 0; for (i = 0; i < linha.length - 1; i++) km += distKm(linha[i], linha[i + 1]);
    var pontos = {};
    [[ini, fim], trCar, trVaz].forEach(function (seg) { if (seg) P.slice(seg[0], seg[1] + 1).forEach(function (x) { if (x.p && x.p !== "-") (pontos[x.p] = pontos[x.p] || []).push(x.c); }); });
    var pos = {};
    // CTT: só as cercas da lista da fazenda. Fertirrigação: qualquer cerca do cadastro que esteja no caminho.
    (fert ? Object.keys(D.cercas) : f.rota).forEach(function (c) {
      var C = D.cercas[c]; if (C.lim >= 40) return;
      var kc = chave(C.nome), melhor = null;
      Object.keys(pontos).forEach(function (nome) {
        var kp = chave(nome), sub = kp.length >= 2 && kp.every(function (w) { return kc.indexOf(w) >= 0; });
        if (kp.length && (kp.join(" ") === kc.join(" ") || sub)) {
          var al = /ALERTA/i.test(nome); if (!melhor || (melhor.al && !al)) melhor = { al: al, pt: pontos[nome][Math.floor(pontos[nome].length / 2)] };
        }
      });
      if (melhor) pos[c] = melhor.pt;
    });
    return { linha: linha, fonte: tr[0].veic + ", " + tr[0].h.slice(0, 10), saida: tr[0].h.slice(11, 16), chegada: tr[tr.length - 1].h.slice(11, 16), km: Math.round(km * 10) / 10, sentido: sentido, cercas: pos,
      carregado: trCar ? lin(trCar[0], trCar[1]) : null, vazio: trVaz ? lin(trVaz[0], trVaz[1]) : null };
  }
  // trajetos.json: { "COD": {iv, ct} } (AES-GCM com a chave do painel, AAD "trajeto:COD")
  var EXTRA = {};
  function carregarExtras() {
    return fetch(ARQ_EXTRA + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(function (j) {
      EXTRA = j || {};
      return Promise.all(Object.keys(EXTRA).map(function (cod) {
        return abrir(CHAVE, EXTRA[cod], "trajeto:" + cod).then(function (b) {
          var T = JSON.parse(dec.decode(b));
          if (cod.indexOf("fert:") === 0) (D.trajetosF = D.trajetosF || {})[cod.slice(5)] = T; else (D.trajetos = D.trajetos || {})[cod] = T;
        }).catch(function () {});
      }));
    });
  }
  function gh(metodo, caminho, corpo) {
    return fetch("https://api.github.com/repos/" + REPO + "/contents/" + caminho, { method: metodo, headers: { Authorization: "Bearer " + TOKEN, Accept: "application/vnd.github+json" }, body: corpo ? JSON.stringify(corpo) : undefined })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.message || ("HTTP " + r.status)); e.status = r.status; throw e; } return j; }); });
  }
  function salvarTrajeto(cod, T) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: enc.encode("trajeto:" + cod) }, CHAVE, enc.encode(JSON.stringify(T))).then(function (ct) {
      var blob = { iv: b64(iv), ct: b64(ct) };
      var tentar = function (n) {
        return gh("GET", ARQ_EXTRA + "?ref=main").catch(function (e) { if (e.status === 404) return null; throw e; }).then(function (atual) {
          var obj = atual ? JSON.parse(decodeURIComponent(escape(atob(atual.content.replace(/\n/g, ""))))) : {};
          obj[cod] = blob;
          var txt = JSON.stringify(obj);
          return gh("PUT", ARQ_EXTRA, { message: (cod.indexOf("fert:") === 0 ? "Trajeto de fertirrigação " + cod.slice(5) : "Trajeto da fazenda " + cod) + " adicionado pelo painel", content: btoa(unescape(encodeURIComponent(txt))), sha: atual ? atual.sha : undefined, branch: "main" });
        }).catch(function (e) { if (e.status === 409 && n < 2) return tentar(n + 1); throw e; });
      };
      return tentar(0);
    });
  }
  var pendente = null;
  function abrirAdicionar() {
    var dlg = $("dlg-add"); pendente = null;
    var fert = ABA === "fert";
    $("add-carr-bloco").hidden = !fert; $("add-carr").value = "";
    $("add-titulo").textContent = fert ? "Adicionar trajeto · Fertirrigação" : "Adicionar trajeto · CTT";

    $("add-faz").value = ""; $("add-arq").value = ""; $("add-res").innerHTML = ""; $("add-salvar").disabled = true;
    $("add-sem-token").hidden = !!TOKEN;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    $("add-faz").focus();
  }
  function processarAdicionar() {
    var f = porRotulo($("add-faz").value), arq = $("add-arq").files[0], res = $("add-res"), fert = ABA === "fert", carr = $("add-carr").value;
    pendente = null; $("add-salvar").disabled = true;
    if (!f || !arq || (fert && !carr)) { res.innerHTML = fert && f && arq && !carr ? '<p class="add-aviso">Escolha o ponto de carregamento.</p>' : ""; return; }
    if (!fert && !f.rota.length) { res.innerHTML = '<p class="add-erro">A ' + esc(f.nome) + " não tem cercas no trajeto, então não há o que mostrar no mapa.</p>"; return; }
    res.innerHTML = "<p>Lendo o arquivo…</p>";
    arq.arrayBuffer().then(function (buf) {
      var T = montarTrajeto(f, pontosDoCsv(buf), fert), ach = f.rota.filter(function (c) { return T.cercas[c]; }).length,
        pontuais = f.rota.filter(function (c) { return D.cercas[c].lim < 40; }).length,
        chaveT = fert ? "fert:" + carr + ":" + f.cod : f.cod, ja = fert ? D.trajetosF && D.trajetosF[carr + ":" + f.cod] : D.trajetos && D.trajetos[f.cod];
      pendente = { cod: chaveT, T: T };
      if (fert) {
        res.innerHTML = '<p class="add-ok"><b>' + esc(f.cod + " · " + f.nome) + "</b>, carregamento " + esc(carr) + ": veículo " + esc(T.fonte.split(" - ")[0]) + " em " + esc(T.fonte.split(", ")[1]) +
          ", saiu " + T.saida + " e chegou à fazenda " + T.chegada + ", " + String(T.km).replace(".", ",") + " km, " + Object.keys(T.cercas).length + " cercas de velocidade no caminho.</p>" +
          (ja ? '<p class="add-aviso">Já existe trajeto deste carregamento para esta fazenda; salvar vai substituir o atual.</p>' : "");
        $("add-salvar").disabled = !TOKEN; return;
      }
      res.innerHTML = '<p class="add-ok"><b>' + esc(f.cod + " · " + f.nome) + "</b>: veículo " + esc(T.fonte.split(" - ")[0]) + " em " + esc(T.fonte.split(", ")[1]) +
        (T.sentido === "ida" ? ", ida (vazio): saiu da usina " + T.saida + " e chegou à fazenda " + T.chegada : ", volta (carregado): saiu da fazenda " + T.saida + " e chegou à usina " + T.chegada) +
        ", " + String(T.km).replace(".", ",") + " km. " + ach + " de " + pontuais + " cercas localizadas.</p>" +
        (ja ? '<p class="add-aviso">Esta fazenda já tem trajeto; salvar vai substituir o atual.</p>' : "");
      $("add-salvar").disabled = !TOKEN;
    }).catch(function (e) { res.innerHTML = '<p class="add-erro">' + esc(e.message || e) + "</p>"; });
  }
  document.addEventListener("change", function (e) { if (e.target.id === "add-faz" || e.target.id === "add-arq" || e.target.id === "add-carr") processarAdicionar(); });
  document.addEventListener("click", function (e) {
    var d = $("dlg-add");
    if (e.target.closest("[data-fechar-add]") || e.target === d) { if (d.close) d.close(); else d.removeAttribute("open"); return; }
    if (e.target.id === "add-salvar" && pendente) {
      var b = e.target, res = $("add-res"), p = pendente;
      b.disabled = true; b.textContent = "Salvando…";
      salvarTrajeto(p.cod, p.T).then(function () {
        if (p.cod.indexOf("fert:") === 0) (D.trajetosF = D.trajetosF || {})[p.cod.slice(5)] = p.T; else (D.trajetos = D.trajetos || {})[p.cod] = p.T;
        res.insertAdjacentHTML("beforeend", '<p class="add-ok"><b>Rotograma salvo com sucesso, aguarde de 1 a 2 minutos e recarregue a página.</b></p>');
        b.textContent = "Salvar trajeto"; pendente = null; desenhar();
      }).catch(function (err) {
        res.insertAdjacentHTML("beforeend", '<p class="add-erro">Não foi possível salvar: ' + esc(err.status === 401 ? "o token venceu ou foi apagado (401). Avise o responsável pelo painel." : err.status === 403 || err.status === 404 ? "o token não tem permissão de escrita no repositório rotogramas." : (err.message || err)) + "</p>");
        b.disabled = false; b.textContent = "Salvar trajeto";
      });
    }
  });

  // ---------- arrastar e soltar os quadros ----------
  var arrastando = null;
  conteudo.addEventListener("dragstart", function (e) {
    var h = e.target.closest && e.target.closest("[data-arrastar]");
    if (!h) return;
    arrastando = +h.getAttribute("data-arrastar");
    var card = h.closest(".frente"); card.classList.add("movendo");
    try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(arrastando)); e.dataTransfer.setDragImage(card, 30, 30); } catch (x) {}
  });
  conteudo.addEventListener("dragover", function (e) {
    if (arrastando == null) return;
    var alvo = e.target.closest(".frente");
    if (!alvo) return;
    e.preventDefault();
    conteudo.querySelectorAll(".frente.alvo-antes,.frente.alvo-depois").forEach(function (x) { x.classList.remove("alvo-antes", "alvo-depois"); });
    if (+alvo.getAttribute("data-frente") === arrastando) return;
    var r = alvo.getBoundingClientRect(), depois = (e.clientX - r.left) > r.width / 2;
    alvo.classList.add(depois ? "alvo-depois" : "alvo-antes");
  });
  conteudo.addEventListener("drop", function (e) {
    if (arrastando == null) return;
    var alvo = e.target.closest(".frente");
    e.preventDefault();
    if (alvo && +alvo.getAttribute("data-frente") !== arrastando) {
      var o = ordem(abaAtual()).filter(function (n) { return n !== arrastando; }), j = o.indexOf(+alvo.getAttribute("data-frente"));
      if (alvo.classList.contains("alvo-depois")) j++;
      o.splice(j, 0, arrastando); salvarOrdem(abaAtual(), o);
    }
    arrastando = null; desenhar();
  });
  conteudo.addEventListener("dragend", function () {
    if (arrastando == null) return;
    arrastando = null;
    conteudo.querySelectorAll(".frente").forEach(function (x) { x.classList.remove("movendo", "alvo-antes", "alvo-depois"); });
  });

  // ---------- login ----------
  $("sair").addEventListener("click", function () { guardar(SESSAO, null); location.reload(); });
  var s = ler(SESSAO);
  if (s && s.k) entrar(bin(s.k), s.n, s.t).catch(function () { guardar(SESSAO, null); });
  var form = $("login");
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var usuario = form.usuario.value, senha = form.senha.value, erro = $("login-erro"), botao = form.querySelector("button"), u, uid;
    if (!usuario.trim() || !senha) { erro.textContent = "Preencha usuário e senha."; return; }
    erro.textContent = ""; botao.disabled = true; botao.textContent = "Verificando…";
    crypto.subtle.digest("SHA-256", enc.encode("rotogramas:" + usuario.normalize("NFC").trim().toLowerCase())).then(function (h) {
      uid = hex(h); u = R.usuarios[uid];
      if (!u) throw new Error("x");
      return crypto.subtle.importKey("raw", enc.encode(senha.normalize("NFC").trim()), "PBKDF2", false, ["deriveKey"]);
    }).then(function (base) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: bin(u.sal), iterations: R.iter }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    }).then(function (kek) {
      return abrir(kek, u, "chave:" + uid).then(function (raw) {
        // Token do GitHub para gravar trajetos (só para quem tem; embrulhado com a mesma senha).
        return (u.t ? abrir(kek, u.t, "token:" + uid).then(function (t) { return dec.decode(t); }, function () { return ""; }) : Promise.resolve("")).then(function (tok) { return [raw, tok]; });
      });
    }).then(function (par) {
      return entrar(new Uint8Array(par[0]), usuario.trim(), par[1]);
    }).catch(function () {
      erro.textContent = "Usuário ou senha incorretos, ou usuário sem acesso a este painel.";
      form.senha.value = ""; form.senha.focus();
      botao.disabled = false; botao.textContent = "Entrar";
    });
  });
})();
