// Rotogramas: login (mesma senha do painel de frotas) e quadros das frentes de colheita.
// Os dados vêm criptografados em dados.js (ver ferramentas/gerar.py); nada sai do navegador.
(function () {
  "use strict";
  var R = window.ROTO, enc = new TextEncoder(), dec = new TextDecoder();
  var SESSAO = "rotogramas-sessao", ESCOLHAS = "rotogramas-frentes";
  var $ = function (id) { return document.getElementById(id); };
  var conteudo = $("conteudo"), D = null;

  function bin(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function b64(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))); }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join(""); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function abrir(k, blob, aad) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: bin(blob.iv), additionalData: enc.encode(aad) }, k, bin(blob.ct)); }
  function aes(raw) { return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]); }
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

  function entrar(raw, nome) {
    return aes(raw).then(function (k) { return abrir(k, R.dados, "rotogramas"); }).then(function (b) {
      D = JSON.parse(dec.decode(b));
      LINHAS = Math.max.apply(null, D.fazendas.map(function (f) { return f.rota.length; }).concat([1]));
      document.documentElement.style.setProperty("--linhas", LINHAS);
      if (!D.abas) D.abas = [{ id: "ctt", nome: "CTT", titulo: "frentes de colheita", frentes: D.frentes }];
      try { var a0 = localStorage.getItem("rotogramas-aba"); if (D.abas.some(function (a) { return a.id === a0; })) ABA = a0; } catch (e) {}
      guardar(SESSAO, { k: b64(raw), n: nome });
      $("quem-nome").textContent = nome; $("quem").hidden = false;
      desenhar();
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
      (f && ABA === "ctt" && D.geo && D.geo[f.cod] ? '<button type="button" class="b-mapa" data-mapa="' + esc(f.cod) + '" title="Ver no mapa o ponto inicial e o final" aria-label="Ver no mapa a ' + esc(f.nome) + '"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/></svg></button>' : "") +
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
      '<button type="button" data-foto="baixar">⬇ Baixar imagem</button><span class="acoes-nota" id="foto-nota" aria-live="polite">A imagem leva só as frentes com cercas no trajeto.</span></div>' +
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
  function abrirMapa(cod) {
    var f = D.fazendas.filter(function (x) { return x.cod === cod; })[0], G = D.geo[cod], I = D.inicio, dlg = $("dlg-mapa");
    $("dlg-titulo").textContent = f.cod + " · " + f.nome;
    $("dlg-nota").textContent = "Carregando o mapa…";
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    carregarLeaflet().then(function () { try { desenharMapa(f, G, I, cod); } catch (err) { console.error(err); $("dlg-nota").textContent = "Erro ao desenhar o mapa: " + (err && err.message || err); } },
      function () { $("dlg-nota").textContent = "Não foi possível carregar o mapa. Verifique a internet e tente de novo."; });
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
      if (TJ) {
        L.polyline(TJ.linha, { color: "#0A2A19", weight: 8, opacity: .55 }).addTo(mapaL);
        L.polyline(TJ.linha, { color: "#E9A800", weight: 4, opacity: 1 }).addTo(mapaL);
        f.rota.forEach(function (c, i) {
          var pt = TJ.cercas[c], C = D.cercas[c];
          if (!pt) return;
          L.marker(pt, { icon: L.divIcon({ className: "", html: '<span class="placa-m">' + C.lim + "</span>", iconSize: [30, 30], iconAnchor: [15, 15] }), zIndexOffset: 500 })
            .addTo(limites).bindTooltip((i + 1) + ". " + C.nome + " · " + C.lim + " km/h (" + C.carga.toLowerCase() + ")", { direction: "top", offset: [0, -14], className: "rot-tip" });
        });
      } else {
        L.polyline([I.c, G.c], { color: "#fff", weight: 2, dashArray: "6 6", opacity: .9 }).addTo(mapaL);
      }
      var pino = function (cor, txt) { return L.divIcon({ className: "", html: '<span class="pino" style="background:' + cor + '">' + txt + "</span>", iconSize: [34, 34], iconAnchor: [17, 17] }); };
      L.marker(I.c, { icon: pino("#0F4A2A", "I"), title: "Ponto inicial", zIndexOffset: 1000 }).addTo(mapaL).bindTooltip("Início · " + I.nome, { permanent: true, direction: "right", offset: [14, 0], className: "rot-tip" });
      L.marker(fimC, { icon: pino("#C8262B", "F"), title: "Ponto final", zIndexOffset: 1000 }).addTo(mapaL).bindTooltip("Fim · " + f.nome, { permanent: true, direction: "right", offset: [14, 0], className: "rot-tip" });
      var caixa = cont.getBounds().extend(I.c);
      if (TJ) caixa.extend(L.latLngBounds(TJ.linha));
      mapaL.fitBounds(caixa, { padding: [50, 50] });
      setTimeout(function () { if (mapaL) mapaL.invalidateSize(); }, 50);
      if (TJ) {
        var achadas = f.rota.filter(function (c) { return TJ.cercas[c]; }).length;
        var ida = TJ.sentido === "ida";
        $("dlg-nota").textContent = "Trajeto real feito pelo veículo " + TJ.fonte.split(" - ")[0] + " em " + TJ.fonte.split(", ")[1] +
          (ida ? " na ida, vazio (saiu da usina " + TJ.saida + ", chegou à fazenda " + TJ.chegada : " na volta, carregado (saiu da fazenda " + TJ.saida + ", chegou à usina " + TJ.chegada) + ", " + String(TJ.km).replace(".", ",") +
          " km). " + achadas + " de " + f.rota.length + " cercas localizadas no mapa; rodovia, estrada de terra e perímetro urbano são trechos e não aparecem como ponto. Passe o mouse nas placas para ver o nome.";
      } else {
        var km = mapaL.distance(I.c, G.c) / 1000;
        $("dlg-nota").textContent = "Distância em linha reta: " + km.toFixed(1).replace(".", ",") + " km. A linha tracejada só liga os dois pontos; ainda não temos o trajeto real desta fazenda.";
      }
    }
  }
  document.addEventListener("click", function (e) {
    var d = $("dlg-mapa");
    if (e.target.closest("[data-fechar-mapa]") || e.target === d) { if (d.close) d.close(); else d.removeAttribute("open"); }
  });
  conteudo.addEventListener("click", function (e) {
    var bmv = e.target.closest("button[data-mover]");
    if (bmv) {
      var nn = +bmv.getAttribute("data-n"), o = ordem(abaAtual()), i = o.indexOf(nn), dir = +bmv.getAttribute("data-mover");
      mover(nn, i + dir); desenhar();
      var nb2 = conteudo.querySelector('button[data-mover="' + dir + '"][data-n="' + nn + '"]'); if (nb2) nb2.focus();
      return;
    }
    if (e.target.closest("button[data-ordem-padrao]")) { salvarOrdem(abaAtual(), null); desenhar(); return; }
    var bm = e.target.closest("button[data-mapa]");
    if (bm) { abrirMapa(bm.getAttribute("data-mapa")); return; }
    var ba = e.target.closest("button[data-aba]");
    if (ba) { ABA = ba.getAttribute("data-aba"); try { localStorage.setItem("rotogramas-aba", ABA); } catch (x) {} desenhar(); var nb = conteudo.querySelector('[data-aba="' + ABA + '"]'); if (nb) nb.focus(); return; }
    var bf = e.target.closest("button[data-foto]");
    if (bf) { foto(bf.getAttribute("data-foto"), bf); return; }
    var b = e.target.closest("button[data-limpar]");
    if (b) { var n = b.getAttribute("data-limpar"); trocar(n, null); var i = $("faz-" + n); if (i) i.focus(); }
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
  if (s && s.k) entrar(bin(s.k), s.n).catch(function () { guardar(SESSAO, null); });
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
    }).then(function (kek) { return abrir(kek, u, "chave:" + uid); }).then(function (raw) {
      return entrar(new Uint8Array(raw), usuario.trim());
    }).catch(function () {
      erro.textContent = "Usuário ou senha incorretos, ou usuário sem acesso a este painel.";
      form.senha.value = ""; form.senha.focus();
      botao.disabled = false; botao.textContent = "Entrar";
    });
  });
})();
