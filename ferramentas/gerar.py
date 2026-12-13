"""Gera o dados.js do painel Rotogramas (criptografado).

Uso: python3 ferramentas/gerar.py CADASTROS.xlsx PASTA_PRIVADA dados.js
  PASTA_PRIVADA = painel-frotas-dados/rotogramas (cercas.tsv, fazendas.tsv, usuarios.json, chave.json).
Os dados ficam só no repositório privado; aqui vai só o pacote AES-GCM. Cada usuário liberado recebe a chave
do pacote embrulhada com a senha dele (PBKDF2-SHA256, a mesma senha do painel de frotas).
"""
import base64, hashlib, json, os, re, sys, unicodedata
import gzip
import openpyxl
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ITER = 600_000
b64 = lambda b: base64.b64encode(b).decode()
norm = lambda s: unicodedata.normalize("NFC", str(s or "")).strip()


def cifrar(k, dados, aad):
    iv = os.urandom(12)
    return {"iv": b64(iv), "ct": b64(AESGCM(k).encrypt(iv, dados, aad.encode()))}


def uid(u):
    return hashlib.sha256(("rotogramas:" + norm(u).lower()).encode()).hexdigest()


def limpa_nome(s):
    """'VELOCIDADE MÁXIMA CURVA CACHOEIRINHA - ( CARREGADO )' -> ('CURVA CACHOEIRINHA', 'Carregado')."""
    s = " ".join(norm(s).split())
    carga = ""
    for rot, chave in (("Carregado", r"CARREG(?:ADO|DO)"), ("Vazio", r"VAZIO"), ("Alerta", r"ALERTA")):
        if re.search(r"[(\- ]\s*" + chave + r"\s*\)?\s*$", s) or re.search(r"\(\s*" + chave + r"\s*\)", s):
            carga = rot
            s = re.sub(r"\s*-?\s*\(?\s*" + chave + r"\s*\)?\s*$", "", s)
            s = re.sub(r"\s*\(\s*" + chave + r"\s*\)", "", s)
    s = re.sub(r"^VELOCIDADE\s+(M[AÁ]XIMA|REDUZIDA)?\s*", "", s)
    s = re.sub(r"\s*-\s*$", "", s).strip()
    s = re.sub(r"^DO\s+", "", s)
    if s.startswith("ACIMA PERMITIDA EM TERRA"):
        s = "ESTRADA DE TERRA"
    if s == "CANÁPOLIS ABACAXI":
        s = "REDUZIDA CANÁPOLIS ABACAXI"
    return s, carga


def main(cad, priv, saida):
    cercas = {}
    for l in open(os.path.join(priv, "cercas.tsv"), encoding="utf-8"):
        p = l.rstrip("\n").split("\t")
        if len(p) >= 3 and p[0].strip().isdigit():
            nome, carga = limpa_nome(p[1])
            # 11/12/2026: só Vazio ou Carregado; cerca sem "vazio" no nome vale para o caminhão carregado.
            cercas[p[0].strip()] = {"n": int(p[0]), "nome": nome, "orig": " ".join(p[1].split()), "lim": int(p[2]), "carga": "Vazio" if carga == "Vazio" else "Carregado"}
    # Coordenada oficial de cada cerca (13/12/2026): cercas_coord.json; vale em todos os mapas, antes da posição dos alertas.
    arq_c = os.path.join(priv, "cercas_coord.json")
    if os.path.exists(arq_c):
        for n_, pt in json.load(open(arq_c, encoding="utf-8")).get("cercas", {}).items():
            if n_ in cercas:
                cercas[n_]["pos"] = pt
    faz = []
    for l in list(open(os.path.join(priv, "fazendas.tsv"), encoding="utf-8"))[1:]:
        p = l.rstrip("\n").split("\t")
        if not p[0].strip():
            continue
        rota = [int(x) for x in (p[2] if len(p) > 2 else "").split()]
        fora = [x for x in rota if str(x) not in cercas]
        if fora:
            sys.exit("Fazenda %s cita cercas que não existem: %s" % (p[0], fora))
        # Regra (13/12/2026, Jefferson): quem passa pelo Trevo a Usina (8) ou pela Alameda José Feres (53) passa
        # obrigatoriamente pelos três, na ordem Pátio Externo (10) -> Alameda (53) -> Trevo (8). O Pátio sozinho é válido.
        if 8 in rota or 53 in rota:
            pos = min(rota.index(x) for x in (10, 53, 8) if x in rota)
            rota = [x for x in rota if x not in (10, 53, 8)]
            rota[pos:pos] = [10, 53, 8]
        faz.append({"cod": p[0].strip(), "nome": " ".join(p[1].split()), "rota": rota})
    # Abas (11/12/2026): CTT (colheita) e Fertirrigação, cada uma com as suas frentes; a lista de fazendas e trajetos é a mesma.
    # Mapa (11/12/2026): início no Pátio Externo da usina (mediana dos alertas "PÁTIO EXTERNO1"); fim no centro da fazenda,
    # com o contorno dos talhões da Solinftec (base privada talhoes.json.gz, anéis em delta de 1e-5 grau).
    geo = {}
    arq_t = os.path.join(priv, "..", "base", "talhoes.json.gz")
    if os.path.exists(arq_t):
        por = {}
        for t in json.load(gzip.open(arq_t, "rt", encoding="utf-8"))["t"]:
            por.setdefault(t[1], []).append(t)
        for f in faz:
            ts = por.get(f["cod"].split(".")[0])
            if not f["rota"] or not ts:
                continue
            sx = sy = sa = 0.0
            for t in ts:
                a = t[5]; x, y, n_ = a[0], a[1], 1; mx, my = x, y
                for i in range(2, len(a), 2):
                    x += a[i]; y += a[i + 1]; mx += x; my += y; n_ += 1
                w = max(float(t[4] or 0), 0.01)
                sx += mx / n_ * w; sy += my / n_ * w; sa += w
            geo[f["cod"]] = {"c": [round(sy / sa / 1e5, 5), round(sx / sa / 1e5, 5)], "r": [t[5] for t in ts]}
    # Trajetos reais (11/12/2026): trajetos/COD.json, tirados do Histórico Detalhado do vFleets (ferramentas/trajeto_do_csv.py).
    # A posição de cada cerca vem do ponto de referência do vFleets com o mesmo nome (ex.: "TREVO XAPETUBA" -> cerca 5).
    import html as _html
    def chave(s):
        s = unicodedata.normalize("NFKD", _html.unescape(s)).encode("ascii", "ignore").decode().upper()
        s = re.sub(r"\(.*?\)", " ", s)  # "(PÉ DE ABACATE)", "(OCLESIO)"
        s = re.sub(r"[^A-Z ]", " ", s)
        return [w for w in s.split() if w not in ("ALERTA", "ALETA", "VELOCIDADE", "MAXIMA", "DO", "DA", "DE", "A", "O", "E", "NO", "NA",
                                                  "KM", "H", "TRAJETO", "CARREGADO", "VAZIO", "F")]
    traj = {}
    pasta_t = os.path.join(priv, "trajetos")
    for arq in sorted(os.listdir(pasta_t)) if os.path.isdir(pasta_t) else []:
        if not arq.endswith(".json"):
            continue
        T_ = json.load(open(os.path.join(pasta_t, arq), encoding="utf-8"))
        f = next((x for x in faz if x["cod"] == T_["fazenda"]), None)
        if not f:
            continue
        pos = {}
        for c in f["rota"]:
            if cercas[str(c)]["lim"] >= 40:  # rodovia, estrada de terra, perímetro urbano: são trechos, não um ponto
                continue
            kc = chave(cercas[str(c)]["nome"])
            melhor = None
            for nome, pt in T_["pontos"].items():
                kp = chave(nome)
                # nome igual, ou o nome do ponto contido no da cerca ("TREVO XAPETUBA" na "TREVO XAPETUBA CANÁPOLIS");
                # o contrário não ("TREVÃO DE CANÁPOLIS" não é o "TREVÃO VIADUTO CANÁPOLIS").
                if kp and (kp == kc or (len(kp) >= 2 and set(kp) <= set(kc))):
                    alerta = "ALERTA" in nome.upper()
                    if melhor is None or (melhor[0] and not alerta):
                        melhor = (alerta, pt)
            if melhor:
                pos[str(c)] = melhor[1]
        traj[f["cod"]] = {"linha": T_["linha"], "fonte": T_["fonte"], "saida": T_["saida"], "chegada": T_["chegada"], "km": T_["km"], "sentido": T_.get("sentido", "volta"), "cercas": pos,
                           "carregado": T_.get("carregado"), "vazio": T_.get("vazio")}
        print("Trajeto %s: %d de %d cercas localizadas" % (f["cod"], len(pos), len(f["rota"])))
    D = {"cercas": cercas, "fazendas": faz, "geo": geo, "trajetos": traj, "inicio": {"nome": "Usina · Pátio Externo", "c": [-18.7507, -48.61409]}, "abas": [
        {"id": "ctt", "nome": "CTT", "titulo": "frentes de colheita", "frentes": [1, 2, 3, 4, 5, 11, 13, 34, 37]},
        {"id": "fert", "nome": "Fertirrigação", "titulo": "frentes de fertirrigação", "frentes": [3, 4, 5, 6]}]}

    liberados = {norm(u).lower() for u in json.load(open(os.path.join(priv, "usuarios.json"), encoding="utf-8"))["usuarios"]}
    arq_ch = os.path.join(priv, "chave.json")
    CH = json.load(open(arq_ch)) if os.path.exists(arq_ch) else {}
    K = base64.b64decode(CH["k"]) if CH.get("k") else os.urandom(32)
    sais = CH.get("sais", {})
    toks = CH.get("tok", {})
    ws = openpyxl.load_workbook(cad, data_only=True).worksheets[0]
    linhas = [r for r in ws.iter_rows(values_only=True) if any(c not in (None, "") for c in r)]
    cab = [norm(c).upper() for c in linhas[0]]
    iu, isn = cab.index("USUARIO"), cab.index("SENHA")
    U = {}
    for r in linhas[1:]:
        u, s = norm(r[iu]), norm(r[isn])
        if u.lower() not in liberados or not s:
            continue
        i = uid(u)
        sal = base64.b64decode(sais[i]) if i in sais else os.urandom(16)
        sais[i] = b64(sal)
        kek = hashlib.pbkdf2_hmac("sha256", s.encode(), sal, ITER, 32)
        U[i] = {"sal": b64(sal), **cifrar(kek, K, "chave:" + i)}
        # Token do GitHub para o botão "Adicionar trajeto" (13/12/2026): vem da variável ROTO_TOKEN (nunca gravado em
        # texto); embrulhado com a senha do usuário e guardado embrulhado em chave.json para as próximas gerações.
        tok_env = os.environ.get("ROTO_TOKEN", "").strip()
        if tok_env:
            toks[i] = cifrar(kek, tok_env.encode(), "token:" + i)
        if toks.get(i):
            U[i]["t"] = toks[i]
    faltam = liberados - {norm(r[iu]).lower() for r in linhas[1:]}
    if faltam:
        print("Aviso: usuários liberados que não estão no cadastros.xlsx:", sorted(faltam))
    if os.environ.get("ROTO_TOKEN", "").strip():
        CH["tk"] = cifrar(K, os.environ["ROTO_TOKEN"].strip().encode(), "token-rotogramas")
    json.dump({"k": b64(K), "sais": sais, "tok": {k: v for k, v in toks.items() if k in U}, "tk": CH.get("tk")}, open(arq_ch, "w"))
    # 13/12/2026: o token do "Adicionar trajeto" vale para todo usuário com acesso ao painel: vai cifrado com a chave do
    # pacote ("tk"), e não mais só embrulhado por usuário. Guardado cifrado em chave.json ("tk"); ROTO_TOKEN troca.
    if os.environ.get("ROTO_TOKEN", "").strip():
        CH["tk"] = cifrar(K, os.environ["ROTO_TOKEN"].strip().encode(), "token-rotogramas")
    pacote = {"iter": ITER, "usuarios": U, "tk": CH.get("tk"), "dados": cifrar(K, json.dumps(D, ensure_ascii=False, separators=(",", ":")).encode(), "rotogramas")}
    open(saida, "w", encoding="utf-8").write("window.ROTO=" + json.dumps(pacote, separators=(",", ":")) + ";\n")
    print("%d cercas, %d fazendas (%d com trajeto), %d usuário(s), %d com token -> %s" % (len(cercas), len(faz), sum(1 for f in faz if f["rota"]), len(U), sum(1 for u in U.values() if "t" in u), saida))


if __name__ == "__main__":
    main(*sys.argv[1:4])
