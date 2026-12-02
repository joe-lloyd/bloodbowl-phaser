import csv, json, sys, os, glob, collections, re
import numpy as np
E='/Users/joe/.t3/training-ground-plan/evidence'
TYPES=['Dodge','Rush','Pickup','Catch','Pass','Secure the Ball','Jump','Bone Head','Really Stupid','Unchannelled Fury','Bloodlust','Animal Savagery','Take Root','Foul Armour Roll']
def norm(name): return re.sub(r' for .*| \(.*|: .*','',name)
def load(d):
    games=collections.defaultdict(dict)
    for r in csv.DictReader(open(d+'/team-games.csv')):
        games[r['game']][r['policy']]=r
    inc={}
    for r in csv.DictReader(open(d+'/games.csv')): inc[r['id']]=r['included']=='True'
    rolls=collections.defaultdict(lambda: collections.Counter())
    for r in csv.DictReader(open(d+'/roll-contexts.csv')):
        t=norm(r['roll'])
        if t not in TYPES: continue
        key=(t, r['carrying']=='True')
        rolls[(r['game'],r['policy'])][(key,'a')]+=int(r['attempts'])
        rolls[(r['game'],r['policy'])][(key,'f')]+=int(r['failures'])
    out=[]
    for g,p in games.items():
        if 'candidate' not in p or 'frozen' not in p or not inc.get(g,False): continue
        out.append(dict(game=g, block=p['candidate']['block'], y=float(p['candidate']['points'])-0.5,
            td=float(p['candidate']['touchdowns'])-float(p['frozen']['touchdowns']),
            cas=float(p['candidate']['casualties'])-float(p['frozen']['casualties']),
            rc=rolls[(g,'candidate')], rf=rolls[(g,'frozen')]))
    return out
def rates(datasets):
    a=collections.Counter(); f=collections.Counter()
    for ds in datasets:
        for g in ds:
            for side in ('rc','rf'):
                for (key,kind),v in g[side].items():
                    if kind=='a': a[key]+=v
                    else: f[key]+=v
    return {k:(f[k]/a[k]) for k in a if a[k]>0}
KEYS=[(t,c) for t in TYPES for c in (False,True)]
def feats(ds,q):
    X=[]
    for g in ds:
        row=[]
        for k in KEYS:
            qq=q.get(k,0)
            lc=g['rc'][(k,'f')]-qq*g['rc'][(k,'a')]
            lf=g['rf'][(k,'f')]-qq*g['rf'][(k,'a')]
            row.append(lc-lf)
        X.append(row)
    return np.array(X)
def blockboot(vals,blocks,n=2000,seed=7):
    rng=np.random.default_rng(seed)
    ub=sorted(set(blocks)); idx={b:i for i,b in enumerate(ub)}
    sums=np.zeros(len(ub)); cnt=np.zeros(len(ub))
    for v,b in zip(vals,blocks): sums[idx[b]]+=v; cnt[idx[b]]+=1
    bm=sums/cnt
    means=[bm[rng.integers(0,len(bm),len(bm))].mean() for _ in range(n)]
    return bm.mean(), np.percentile(means,2.5), np.percentile(means,97.5), bm.std(ddof=1)/np.sqrt(len(bm))
train_dirs=sorted(glob.glob(E+'/tg6-threat/*-39[56]*000')) 
train=[load(d) for d in train_dirs if os.path.exists(d+'/roll-contexts.csv')]
q=rates(train)
Xtr=np.vstack([feats(ds,q) for ds in train]); ytr=np.concatenate([[g['y'] for g in ds] for ds in train])
keep=[i for i in range(Xtr.shape[1]) if Xtr[:,i].std()>0]
beta,res,rk,sv=np.linalg.lstsq(Xtr[:,keep],ytr,rcond=None)
pred=Xtr[:,keep]@beta
print('train games',len(ytr),'R2 (game level) %.3f'%(1-((ytr-pred)**2).sum()/((ytr-ytr.mean())**2).sum()))
for i,b in sorted(zip(keep,beta),key=lambda t:-abs(t[1]))[:12]: print('  %-28s %+.3f'%(str(KEYS[i]),b))
tests=sorted(glob.glob(E+'/tg7e/reports/*'))+sorted(glob.glob(E+'/tg7d/reports/*'))+sorted(glob.glob(E+'/tg10d/reports/*'))+[E+'/set-piece/sevens-3901000000']
for d in tests:
    if not os.path.exists(d+'/roll-contexts.csv'): continue
    ds=load(d)
    if len(ds)<50: continue
    X=feats(ds,q)[:,keep]; y=np.array([g['y'] for g in ds]); blocks=[g['block'] for g in ds]
    adj=y-X@beta
    m,lo,hi,se=blockboot(y,blocks); m2,lo2,hi2,se2=blockboot(adj,blocks)
    r2=1-((adj-adj.mean())**2).sum()/((y-y.mean())**2).sum()
    print(f"{os.path.relpath(d,E):45s} n={len(y):5d} raw {100*m:+.2f} [{100*lo:+.2f},{100*hi:+.2f}]  adj {100*m2:+.2f} [{100*lo2:+.2f},{100*hi2:+.2f}]  game-R2={r2:.3f}  width ratio={(hi2-lo2)/(hi-lo):.2f}  games-equiv x{((hi-lo)/(hi2-lo2))**2:.2f}")
