"""Gera o dados.js do painel Rotogramas (criptografado).

Uso: python3 ferramentas/gerar.py CADASTROS.xlsx PASTA_PRIVADA dados.js
  PASTA_PRIVADA = painel-frotas-dados/rotogramas (cercas.tsv, fazendas.tsv, usuarios.json, chave.json).
Os dados ficam só no repositório privado; aqui vai só o pacote AES-GCM. Cada usuário liberado recebe a chave
do pacote embrulhada com a senha dele (PBKDF2-SHA256, a mesma senha do painel de frotas).
"""
import base64, hashlib, json, os, re, sys, unicodedata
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
            cercas[p[0].strip()] = {"n": int(p[0]), "nome": nome, "orig": " ".join(p[1].split()), "lim": int(p[2]), "carga": carga}
    faz = []
    for l in list(open(os.path.join(priv, "fazendas.tsv"), encoding="utf-8"))[1:]:
        p = l.rstrip("\n").split("\t")
        if not p[0].strip():
            continue
        rota = [int(x) for x in (p[2] if len(p) > 2 else "").split()]
        fora = [x for x in rota if str(x) not in cercas]
        if fora:
            sys.exit("Fazenda %s cita cercas que não existem: %s" % (p[0], fora))
        faz.append({"cod": p[0].strip(), "nome": " ".join(p[1].split()), "rota": rota})
    # Abas (11/12/2026): CTT (colheita) e Fertirrigação, cada uma com as suas frentes; a lista de fazendas e trajetos é a mesma.
    D = {"cercas": cercas, "fazendas": faz, "abas": [
        {"id": "ctt", "nome": "CTT", "titulo": "frentes de colheita", "frentes": [1, 2, 3, 4, 5, 11, 13, 34, 37]},
        {"id": "fert", "nome": "Fertirrigação", "titulo": "frentes de fertirrigação", "frentes": [3, 4, 5, 6]}]}

    liberados = {norm(u).lower() for u in json.load(open(os.path.join(priv, "usuarios.json"), encoding="utf-8"))["usuarios"]}
    arq_ch = os.path.join(priv, "chave.json")
    CH = json.load(open(arq_ch)) if os.path.exists(arq_ch) else {}
    K = base64.b64decode(CH["k"]) if CH.get("k") else os.urandom(32)
    sais = CH.get("sais", {})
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
    faltam = liberados - {norm(r[iu]).lower() for r in linhas[1:]}
    if faltam:
        print("Aviso: usuários liberados que não estão no cadastros.xlsx:", sorted(faltam))
    json.dump({"k": b64(K), "sais": sais}, open(arq_ch, "w"))
    pacote = {"iter": ITER, "usuarios": U, "dados": cifrar(K, json.dumps(D, ensure_ascii=False, separators=(",", ":")).encode(), "rotogramas")}
    open(saida, "w", encoding="utf-8").write("window.ROTO=" + json.dumps(pacote, separators=(",", ":")) + ";\n")
    print("%d cercas, %d fazendas (%d com trajeto), %d usuário(s) -> %s" % (len(cercas), len(faz), sum(1 for f in faz if f["rota"]), len(U), saida))


if __name__ == "__main__":
    main(*sys.argv[1:4])
