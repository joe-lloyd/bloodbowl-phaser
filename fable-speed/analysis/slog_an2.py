import json,sys,glob,math
import numpy as np
fs=sorted(glob.glob(sys.argv[1]+'/*.json'))
S=[]
for f in fs:
    d=json.load(open(f))
    for s in d['searches']: s['file']=f.split('/')[-1]; S.append(s)
print('searches',len(S))
tot_ms=sum(s['ms'] for s in S)
ident_ms=0; ident_n=0; near_ms=0
for s in S:
    n=s['n']; po=s['po']
    order=[int(po[k][0]) for k in range(n)]   # candidate index per option position
    by={i:[] for i in order}
    for p in po: by[int(p[0])].append(p)
    # round 0 matrix (first samples*n playouts)
    r0=np.array(s['rounds'][0]['rows'])  # samples x n
    base=r0[:,0]
    diffs=[r0[:,k]-base for k in range(1,n)]
    allident=all(np.all(np.abs(d)<1e-12) for d in diffs)
    # paired t of best rival vs baseline after round 0
    ts=[]
    for d in diffs:
        sd=d.std(ddof=1); ts.append(0.0 if sd==0 else d.mean()/(sd/math.sqrt(len(d))))
    meta=s.get('meta')
    means_final=[np.mean([p[3] for p in by[i]]) for i in order]
    means_hand=[np.mean([p[2] for p in by[i]]) for i in order]
    cnt=[len(by[i]) for i in order]
    s['allident']=allident; s['ts']=ts; s['r0']=r0
    if allident: ident_ms+=s['ms']; ident_n+=1
    lab=' '.join(f"[{k}:n={cnt[k]} fin={means_final[k]:+.3f} hand={means_hand[k]:+.3f}"+(f" v={meta[k]['value']:.1f} {meta[k]['kind']}" if meta else "")+"]" for k in range(n))
    print(f"{s['file'][:7]} {s['kind']:21s} pick={s['pick']} ident={int(allident)} t0={['%.1f'%t for t in ts]} {lab}")
print()
print(f"searches whose round-0 scores are identical for every option on every sample: {ident_n}/{len(S)}, {ident_ms/tot_ms:.2f} of search time")
