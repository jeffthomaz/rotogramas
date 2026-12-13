"""Extrai de um Histórico Detalhado do vFleets (um veículo, um dia) o trajeto fazenda -> usina e a posição das cercas.

Uso: python3 ferramentas/trajeto_do_csv.py HISTORICO.csv COD_FAZENDA SAIDA.json
Guarda só coordenadas, velocidade e o nome do ponto de referência (nada de motorista ou CPF).
Fica na base privada (painel-frotas-dados/rotogramas/trajetos/).
"""
import csv, gzip, io, json, math, os, sys

def ler(arq):
    raw = open(arq, "rb").read()
    try:
        txt = raw.decode("utf-8")
    except UnicodeDecodeError:
        txt = raw.decode("latin-1")
    r = list(csv.DictReader(io.StringIO(txt), delimiter=";"))
    kp = [c for c in r[0] if "PONTO" in c][0]
    kv = [c for c in r[0] if c.startswith("VELOCIDADE")][0]
    out = []
    for x in r:
        if x["LATITUDE"] in ("", "-", "0.0") or x["LONGITUDE"] in ("", "-", "0.0"):
            continue
        out.append({"h": x["DATA HORA"], "c": [round(float(x["LATITUDE"]), 6), round(float(x["LONGITUDE"]), 6)],
                    "v": float(x[kv] or 0), "p": x[kp].strip(), "veic": x["PLACA"]})
    return out

def dist(a, b):
    return math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 105.4)

def simplificar(pts, tol_km=0.012):
    if len(pts) < 3:
        return pts
    a, b, mx, im = pts[0], pts[-1], -1, 0
    for i in range(1, len(pts) - 1):
        p = pts[i]
        # distância do ponto ao segmento a-b (aproximação plana)
        ax, ay, bx, by, px, py = a[1] * 105.4, a[0] * 111.2, b[1] * 105.4, b[0] * 111.2, p[1] * 105.4, p[0] * 111.2
        dx, dy = bx - ax, by - ay
        t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy or 1)))
        d = math.hypot(px - ax - t * dx, py - ay - t * dy)
        if d > mx:
            mx, im = d, i
    if mx <= tol_km:
        return [a, b]
    return simplificar(pts[:im + 1], tol_km)[:-1] + simplificar(pts[im:], tol_km)

def main(arq, cod, saida):
    P = ler(arq)
    # Da saída da fazenda (último ponto dentro dos talhões) até a chegada ao Pátio Externo da usina: a volta carregado.
    usina = (-18.7507, -48.61409)
    # Início: último ponto dentro dos talhões da fazenda (Solinftec) antes de chegar à usina; sem talhões, o começo do arquivo.
    ini = 0
    arq_t = os.path.join(os.path.dirname(os.path.abspath(saida)), "..", "..", "base", "talhoes.json.gz")
    if os.path.exists(arq_t):
        polys = []
        for t in json.load(gzip.open(arq_t, "rt", encoding="utf-8"))["t"]:
            if t[1] == cod.split(".")[0]:
                a_, x, y = t[5], t[5][0], t[5][1]; r = [(y / 1e5, x / 1e5)]
                for k in range(2, len(a_), 2):
                    x += a_[k]; y += a_[k + 1]; r.append((y / 1e5, x / 1e5))
                polys.append(r)
        def dentro(pt):
            for poly in polys:
                c, j = False, len(poly) - 1
                for k in range(len(poly)):
                    (yi, xi), (yj, xj) = poly[k], poly[j]
                    if (yi > pt[0]) != (yj > pt[0]) and pt[1] < (xj - xi) * (pt[0] - yi) / (yj - yi) + xi:
                        c = not c
                    j = k
                if c:
                    return True
            return False
        dentro_i = [i for i, x in enumerate(P) if dentro(x["c"])]
        if not dentro_i:
            sys.exit("O veículo não entrou nos talhões da fazenda %s neste arquivo." % cod)
        # Volta carregado: último ponto dentro da fazenda e a primeira chegada à usina depois dele.
        ini = dentro_i[-1]
    fim = next((i for i in range(ini, len(P)) if dist(P[i]["c"], usina) < 0.35), None)
    sentido = "volta"
    if fim is None:
        # Sem a volta no arquivo (termina na fazenda): usa a ida, da última saída da usina até entrar na fazenda,
        # e inverte a linha para ficar no mesmo sentido (fazenda -> usina).
        ent = next(i for i in dentro_i if i > max([j for j in range(dentro_i[0]) if dist(P[j]["c"], usina) < 0.35] or [0]))
        sai = max([j for j in range(ent) if dist(P[j]["c"], usina) < 0.35] or [0])
        # Vai até o fim do arquivo: o arquivo termina no ponto de chegada (ex.: 1037, ponto indicado pelo Jefferson às 08:57).
        ini, fim, sentido = sai, len(P) - 1, "ida"
    # Carregado e vazio (13/12/2026): na CTT o caminhão vai vazio da usina até a fazenda e volta carregado.
    lin = lambda a, b: simplificar([x["c"] for x in P[a:b + 1]])
    first_in = dentro_i[0] if dentro_i else ini
    us = max([j for j in range(first_in) if dist(P[j]["c"], usina) < 1.5] or [-1])  # o arquivo pode começar já saindo da usina
    if us < 0 and first_in > 10 and dist(P[0]["c"], usina) < dist(P[first_in]["c"], usina) - 5:
        us = 0  # começou já na estrada, vindo da usina
    seg_car = (ini, fim) if sentido == "volta" else None
    seg_vaz = (us, len(P) - 1 if sentido == "ida" else first_in) if us >= 0 else None
    trecho = P[ini:fim + 1]
    linha = simplificar([x["c"] for x in trecho])
    if sentido == "ida":
        linha = linha[::-1]
    pontos = {}
    extra = [x for seg in (seg_car, seg_vaz) if seg for x in P[seg[0]:seg[1] + 1]]
    for x in trecho + extra:
        if x["p"] and x["p"] != "-":
            pontos.setdefault(x["p"], []).append(x["c"])
    json.dump({"fazenda": cod, "fonte": "%s, %s" % (trecho[0]["veic"], trecho[0]["h"][:10]), "saida": trecho[0]["h"][11:16],
               "chegada": trecho[-1]["h"][11:16], "sentido": sentido, "km": round(sum(dist(linha[i], linha[i + 1]) for i in range(len(linha) - 1)), 1),
               "linha": linha, "carregado": lin(*seg_car) if seg_car else None, "vazio": lin(*seg_vaz) if seg_vaz else None, "pontos": {k: v[len(v) // 2] for k, v in pontos.items()}},
              open(saida, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("%d pontos -> %d na linha, %d pontos de referência, %s km" % (len(trecho), len(linha), len(pontos), round(sum(dist(linha[i], linha[i + 1]) for i in range(len(linha) - 1)), 1)))

if __name__ == "__main__":
    main(*sys.argv[1:4])
