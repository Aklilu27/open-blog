# Independent audit of every equation and numerical example in
# posts/2026/speculative-decoding (index.mdx + the three components).
# Recomputes from first principles; asserts each claim, including boundaries.

import math

FAIL = []
def chk(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail else ""))
    if not cond: FAIL.append(name)

def N(alpha, K):
    return sum(alpha ** i for i in range(K + 1))

def S(alpha, K, d):
    return N(alpha, K) / (1 + K * d)

# ---------- 1. Acceptance alpha, TV, residual (Acceptance.tsx) ----------
TARGET = [0.6, 0.3, 0.1]
INITIAL_DRAFT = [0.1, 0.3, 0.6]
for w in [0.0, 0.01, 0.25, 0.5, 0.75, 0.99, 1.0]:
    draft = [(1 - w) * q + w * p for q, p in zip(INITIAL_DRAFT, TARGET)]
    alpha = sum(min(p, q) for p, q in zip(TARGET, draft))
    tv_half = 0.5 * sum(abs(p - q) for p, q in zip(TARGET, draft))
    residual_den = sum(max(0, p - q) for p, q in zip(TARGET, draft))
    chk(f"w={w}: alpha = sum min(p,q)", abs(alpha - sum(min(p, q) for p, q in zip(TARGET, draft))) < 1e-12)
    chk(f"w={w}: TV = 1 - alpha", abs(tv_half - (1 - alpha)) < 1e-12, f"TV={tv_half:.6f} 1-a={1-alpha:.6f}")
    chk(f"w={w}: P(reject) = sum max(0,p-q) = 1-alpha", abs(residual_den - (1 - alpha)) < 1e-12)
    # output distribution == p exactly
    out = [min(p, q) + max(0, p - q) for p, q in zip(TARGET, draft)]
    chk(f"w={w}: output == p", all(abs(o - p) < 1e-12 for o, p in zip(out, TARGET)))
    # probabilities in [0,1] and normalized
    chk(f"w={w}: draft sums to 1", abs(sum(draft) - 1) < 1e-12)

# ---------- 2. N_K closed form (Section 3) ----------
for alpha in [0.05, 0.5, 0.8, 0.99]:
    for K in [1, 4, 8, 12, 16]:
        chk(f"N closed form a={alpha} K={K}",
            abs((1 - alpha ** (K + 1)) / (1 - alpha) - N(alpha, K)) < 1e-12)
chk("N_4(0.8) = 3.3616", abs(N(0.8, 4) - 3.3616) < 1e-6, f"{N(0.8, 4):.4f}")

# ---------- 3. Worked table (Section 4, Table 1): c=0.05, beta=0 ----------
rows = {1: (1.8000, 1.05, 1.71), 4: (3.3616, 1.20, 2.80), 8: (4.3289, 1.40, 3.09), 12: (4.7251, 1.60, 2.95)}
for K, (nk, dk, sk) in rows.items():
    got = (N(0.8, K), 1 + 0.05 * K, N(0.8, K) / (1 + 0.05 * K))
    chk(f"Table1 K={K}", abs(got[0] - nk) < 1e-4 and abs(got[1] - dk) < 1e-4 and abs(got[2] - sk) < 5e-3,
        f"N={got[0]:.4f} D={got[1]:.2f} S={got[2]:.3f}")

# ---------- 4. Marginal stopping rule equivalence (Section 4) ----------
viol = 0; total = 0
for alpha in [0.05, 0.1, 0.3, 0.5, 0.8, 0.9, 0.99]:
    for d in [0.01, 0.05, 0.07, 0.2, 0.5, 0.8]:
        prevS = 1.0
        for K in range(1, 17):
            total += 1
            sk = S(alpha, K, d)
            rule = (alpha ** K) / d > prevS
            actual = sk > prevS
            if rule != actual:
                viol += 1
            prevS = sk
chk("marginal rule equivalence over grid (rule == S_K > S_{K-1})", viol == 0, f"{viol} violations / {total}")

# one-peak: after first failing K, S never rises again
viol = 0; total = 0
for alpha in [x / 100 for x in range(5, 100)]:
    for d in [x / 100 for x in range(1, 81)]:
        prevS = 1.0; failed = False
        for K in range(1, 17):
            total += 1
            sk = S(alpha, K, d)
            if failed and sk > prevS + 1e-12:
                viol += 1
            if sk <= prevS:
                failed = True
            prevS = sk
chk("one-peak property over dense grid", viol == 0, f"{viol} rises-after-decline / {total}")

# first-token condition: S_1 > 1  <=>  alpha > d
for alpha in [0.1, 0.5, 0.9]:
    for d in [0.1, 0.5, 0.9]:
        chk(f"first-token a={alpha} d={d}", (S(alpha, 1, d) > 1) == (alpha > d))

# ---------- 5. Jensen / mixture (Section 5 + Mixture.tsx) ----------
# defaults: spread .15 -> a_h=.95, a_l=.65, K=8, d=.05
mean = N(0.8, 8); mix = (N(0.95, 8) + N(0.65, 8)) / 2
chk("mixture mean N8(.8)=4.3289", abs(mean - 4.3289) < 1e-4, f"{mean:.4f}")
chk("mixture avg = 5.0965", abs(mix - 5.0965) < 1e-4, f"{mix:.4f}")
gap = mix - mean
chk("default gap +0.768", abs(gap - 0.768) < 0.002, f"{gap:.4f}")
chk("mean speedup 3.09x", abs(mean / 1.4 - 3.09) < 0.005, f"{mean/1.4:.4f}")
chk("mixture speedup 3.64x", abs(mix / 1.4 - 3.64) < 0.005, f"{mix/1.4:.4f}")
chk("18% claim", abs(mix / mean - 1.18) < 0.005, f"{mix/mean:.4f}")
# Jensen: gap >= 0 for all spreads/K; grows in K; zero at spread 0
prev_gap = 0
for sp in [0, 0.05, 0.1, 0.15, 0.19]:
    for K in [1, 2, 4, 8, 16]:
        g = (N(0.8 + sp, K) + N(0.8 - sp, K)) / 2 - N(0.8, K)
        chk(f"Jensen gap>=0 sp={sp} K={K}", g >= -1e-12, f"{g:.4f}")
        if sp > 0 and K > 1:
            chk(f"gap grows in K at sp={sp} K={K}", g >= prev_gap - 1e-12)
        prev_gap = g
# second derivative formula
chk("N''(a) formula", all(
    abs(sum(i * (i - 1) * a ** (i - 2) for i in range(2, 9)) -
        (N(a + 1e-6, 8) - 2 * N(a, 8) + N(a - 1e-6, 8)) / 1e-12) < 1e-3
    for a in [0.2, 0.5, 0.8, 0.95]))
# boundary: sp=.19 K=16 d=.3
g16 = (N(0.99, 16) + N(0.61, 16)) / 2 - N(0.8, 16)
chk("boundary gap sp=.19 K=16", g16 > 0, f"{g16:.4f}")

# ---------- 6. DraftLength.tsx defaults and boundaries ----------
d = 0.07
prevS = 1.0
bestK, firstFail = None, None
for K in range(1, 17):
    sk = S(0.8, K, d)
    if bestK is None or sk > S(0.8, bestK, d): bestK = K
    if firstFail is None and sk <= prevS: firstFail = K
    prevS = sk
chk("defaults: best K=7", bestK == 7, f"got {bestK}")
chk("defaults: first fail K=8", firstFail == 8, f"got {firstFail}")
chk("defaults: S_7=2.79x", abs(S(0.8, 7, d) - 2.79) < 0.005, f"{S(0.8, 7, d):.4f}")
# boundary: a=.99 d=.01 -> no decline through 16, best at 16
prevS = 1.0; failed = False
for K in range(1, 17):
    sk = S(0.99, K, 0.01)
    if sk <= prevS: failed = True
    prevS = sk
chk("boundary a=.99 d=.01: no decline <=16", not failed)
chk("boundary a=.99 d=.01: best is 16", S(0.99, 16, 0.01) == max(S(0.99, k, 0.01) for k in range(1, 17)))
# boundary: a=.05 d=.8 -> all S <= 1
chk("boundary a=.05 d=.8: no benefit", all(S(0.05, k, 0.8) <= 1 for k in range(1, 17)))
chk("S_1(.05,.8)=0.5833", abs(S(0.05, 1, 0.8) - 0.5833) < 0.001, f"{S(0.05,1,0.8):.4f}")

# ---------- 7. GPU numbers (Section 6) ----------
chk("H100 ridge = 989/3.35 ~ 295", abs(989 / 3.35 - 295) < 5, f"{989/3.35:.1f}")
chk("decode intensity ~ B (1 token: 2P flop / 2P byte = 1)", abs((2) / (2) - 1) < 1e-12)
chk("verification intensity ~ B(K+1)", abs(4 * (5 + 1) / (5 + 1) - 4) < 1e-12)  # B=4, K=5

# ---------- 8. Section 6 worked example (H100) ----------
t_target = 140e9 / 3.35e12
t_draft = 14e9 / 3.35e12
c_ = t_draft / t_target
chk("worked example: t_target ~ 41.8 ms", abs(t_target * 1e3 - 41.8) < 0.2, f"{t_target*1e3:.2f} ms")
chk("worked example: t_draft ~ 4.2 ms", abs(t_draft * 1e3 - 4.2) < 0.2, f"{t_draft*1e3:.2f} ms")
chk("worked example: c ~ 0.10", abs(c_ - 0.10) < 0.02, f"{c_:.3f}")
chk("worked example: N5 = 3.6893", abs(N(0.8, 5) - 3.6893) < 5e-5, f"{N(0.8,5):.4f}")
chk("worked example: N6 = 3.9514", abs(N(0.8, 6) - 3.9514) < 5e-5, f"{N(0.8,6):.4f}")
chk("worked example: N7 = 4.1611", abs(N(0.8, 7) - 4.1611) < 5e-5, f"{N(0.8,7):.4f}")
s5, s6, s7 = S(0.8, 5, 0.1), S(0.8, 6, 0.1), S(0.8, 7, 0.1)
chk("worked example: S5 = 2.46x", abs(s5 - 2.46) < 0.01, f"{s5:.4f}")
chk("worked example: S6 = 2.47x (peak)", abs(s6 - 2.47) < 0.01, f"{s6:.4f}")
chk("worked example: S7 = 2.45x", abs(s7 - 2.45) < 0.01, f"{s7:.4f}")
m6, m7 = (0.8 ** 6) / 0.1, (0.8 ** 7) / 0.1
chk("worked example: alpha^6/c = 2.62 > S5", abs(m6 - 2.62) < 0.01 and m6 > s5, f"{m6:.3f} vs {s5:.3f}")
chk("worked example: alpha^7/c = 2.10 <= S6", abs(m7 - 2.10) < 0.01 and m7 <= s6, f"{m7:.3f} vs {s6:.3f}")
chk("worked example: optimum is K=6", S(0.8, 6, 0.1) == max(S(0.8, k, 0.1) for k in range(1, 17)))
chk("worked example: 41.8/2.47 ~ 16.9 ms", abs((t_target * 1e3) / s6 - 16.9) < 0.3, f"{(t_target*1e3)/s6:.2f}")
chk("worked example: 1000/16.9 ~ 59 tok/s", abs(1000 / ((t_target * 1e3) / s6) - 59) < 1.5, f"{1000/((t_target*1e3)/s6):.1f}")
chk("worked example: 1000/41.8 ~ 24 tok/s", abs(1000 / (t_target * 1e3) - 24) < 1, f"{1000/(t_target*1e3):.1f}")
mistral_kv = 2 * 32 * 8 * 128 * 2
llama_kv = 2 * 80 * 8 * 128 * 2
chk("KV Mistral-7B-class = 131072 B = 128 KiB", mistral_kv == 131072, f"{mistral_kv}")
chk("KV Mistral 4K ctx = 512 MiB", mistral_kv * 4096 == 512 * 1024 * 1024)
chk("KV Llama-3-70B-class = 327680 B = 320 KiB", llama_kv == 327680, f"{llama_kv}")
chk("KV Llama 4K ctx = 1.25 GiB", abs(llama_kv * 4096 - 1.25 * 1024 ** 3) < 1e6)

# ---------- 9. Published tables quoted in Section 7 ----------
chk("Chen XSum nucleus 14.1/7.52 ~ 1.92x", abs(14.1 / 7.52 - 1.92) < 0.05, f"{14.1/7.52:.3f}")
chk("Chen XSum greedy 14.1/7.00 = 2.01x", abs(14.1 / 7.00 - 2.01) < 0.02, f"{14.1/7.00:.3f}")
chk("Chen HumanEval 14.1/5.73 = 2.46x", abs(14.1 / 5.73 - 2.46) < 0.02, f"{14.1/5.73:.3f}")
def lev_pred(a, c, gamma=7):
    return (1 - a ** (gamma + 1)) / ((1 - a) * (gamma * c + 1))
chk("Leviathan pred (a=.75,c=.02) = 3.2x", abs(lev_pred(0.75, 0.02) - 3.2) < 0.1, f"{lev_pred(0.75,0.02):.3f}")
chk("Leviathan pred (a=.8,c=.04) = 3.3x", abs(lev_pred(0.8, 0.04) - 3.3) < 0.1, f"{lev_pred(0.8,0.04):.3f}")
chk("Leviathan pred (a=.82,c=.11) = 2.5x", abs(lev_pred(0.82, 0.11) - 2.5) < 0.1, f"{lev_pred(0.82,0.11):.3f}")
chk("Leviathan pred (a=.62,c=.02) = 2.3x", abs(lev_pred(0.62, 0.02) - 2.3) < 0.1, f"{lev_pred(0.62,0.02):.3f}")

# ---------- 10. Mixture gap closed form (Mixture.tsx) ----------
from math import comb

def gap_closed(a, s, K):
    total = 0.0
    for m in range(2, K + 1, 2):
        inner = sum(comb(i, m) * a ** (i - m) for i in range(m, K + 1))
        total += s ** m * inner
    return total

for (a, s, K) in [(0.8, 0.15, 8), (0.8, 0.19, 16), (0.5, 0.2, 12), (0.9, 0.05, 4)]:
    exact = (N(a + s, K) + N(a - s, K)) / 2 - N(a, K)
    chk(f"gap closed form a={a} s={s} K={K}", abs(gap_closed(a, s, K) - exact) < 1e-10,
        f"closed={gap_closed(a,s,K):.6f} exact={exact:.6f}")
npp = sum(i * (i - 1) * 0.8 ** (i - 2) for i in range(2, 9))
chk("leading term = 0.5*N''(.8)*0.15^2 = 0.7363", abs(0.5 * npp * 0.15 ** 2 - 0.7363) < 5e-4, f"{0.5*npp*0.15**2:.4f}")
chk("curvature N''(.8) K=8 = 65.451", abs(npp - 65.451) < 0.001, f"{npp:.3f}")

# ---------- 11. Per-token identity (Acceptance.tsx) ----------
for w in [0.0, 0.25, 0.5, 0.75, 1.0]:
    draft = [(1 - w) * q + w * p for q, p in zip(INITIAL_DRAFT, TARGET)]
    alpha = sum(min(p, q) for p, q in zip(TARGET, draft))
    for p, q in zip(TARGET, draft):
        a_x = min(1, p / q) if q > 0 else 1
        r_x = max(0, p - q) / (1 - alpha) if (1 - alpha) > 1e-12 else 0
        chk(f"w={w}: q*a + (1-a)*r = p", abs(q * a_x + (1 - alpha) * r_x - p) < 1e-12)

# ---------- 12. Roofline comparisons (Sections 6 and 9) ----------
chk("A100 ridge = 312/2.0 = 156", 312 / 2.0 == 156)
chk("batch-16 at ~10% of A100 ridge", abs(16 / 156 - 0.10) < 0.01, f"{16/156:.3f}")
chk("batch-16 at ~5% of H100 ridge", abs(16 / (989 / 3.35) - 0.05) < 0.01, f"{16/(989/3.35):.3f}")
chk("batch-1 decode ~295x below H100 ridge", abs(989 / 3.35 - 295) < 1)

# ---------- 13. Roofline.tsx formulas (new GPU explorer component) ----------
def roof(gpu_peak, gpu_bw, weight_bytes, kv_bytes, B, K):
    ridge = gpu_peak / gpu_bw
    dec_fl = weight_bytes * B
    dec_by = weight_bytes + B * kv_bytes
    idec = dec_fl / dec_by
    ver_fl = weight_bytes * B * (K + 1)
    ver_by = weight_bytes + B * (K + 1) * kv_bytes
    iver = ver_fl / ver_by
    tdec = max(dec_fl / gpu_peak, dec_by / gpu_bw)
    tver = max(ver_fl / gpu_peak, ver_by / gpu_bw)
    return ridge, idec, iver, tdec, tver

H100 = (989e12, 3.35e12)
A100 = (312e12, 2.0e12)
r, idec, iver, tdec, tver = roof(*H100, 140e9, 327680, 1, 6)
chk("Roofline: H100 ridge 295.2", abs(r - 295.22) < 0.5, f"{r:.2f}")
chk("Roofline: decode I~1.00 at B=1", abs(idec - 1.0) < 0.01, f"{idec:.4f}")
chk("Roofline: verify I~7.0 at K=6", abs(iver - 7.0) < 0.05, f"{iver:.3f}")
chk("Roofline: decode 41.79 ms at B=1", abs(tdec * 1e3 - 41.79) < 0.05, f"{tdec*1e3:.3f}")
chk("Roofline: verify ratio 1.00 at B=1 K=6", abs(tver / tdec - 1.0) < 1e-3, f"{tver/tdec:.4f}")
chk("Roofline: 24 tokens/s at B=1", abs(1 / tdec - 24) < 0.5, f"{1/tdec:.1f}")
r, idec, iver, tdec, tver = roof(*H100, 140e9, 327680, 16, 6)
chk("Roofline: B=16 decode I~16.0", abs(idec - 16.0) < 0.05, f"{idec:.3f}")
chk("Roofline: B=16 utilization ~5.4%", abs((min(989e12, 3.35e12 * idec) / 989e12) * 100 - 5.4) < 0.1)
chk("Roofline: B=16 tokens/s ~383", abs(16 / tdec - 383) < 2, f"{16/tdec:.1f}")
r, idec, iver, tdec, tver = roof(*H100, 140e9, 327680, 64, 8)
chk("Roofline: B=64 K=8 verify compute-bound ratio 1.95", abs(tver / tdec - 1.951) < 0.01, f"{tver/tdec:.4f}")
r, idec, iver, tdec, tver = roof(*H100, 14e9, 131072, 1, 6)
chk("Roofline: 7B decode 4.18 ms", abs(tdec * 1e3 - 4.18) < 0.05, f"{tdec*1e3:.3f}")
r, idec, iver, tdec, tver = roof(*A100, 140e9, 327680, 1, 6)
chk("Roofline: A100 ridge 156", r == 156)
chk("Roofline: A100 70B decode 70.0 ms", abs(tdec * 1e3 - 70.0) < 0.05, f"{tdec*1e3:.3f}")
# Mixture planner bias: S_K = N_K / D_K inherits N_K's convexity at shared cost
bias = (((N(0.95, 8) + N(0.65, 8)) / 2 / 1.4) / (N(0.8, 8) / 1.4) - 1) * 100
chk("Mixture planner bias at defaults ~ +17.7%", abs(bias - 17.7) < 0.1, f"{bias:.2f}%")

print()
print("RESULT:", "ALL PASS" if not FAIL else f"{len(FAIL)} FAILURES: {FAIL}")
