import csv, json, sys, os, glob, collections
import numpy as np
E='/Users/joe/.t3/training-ground-plan/evidence'
rows=[]
for tg in sorted(glob.glob(E+'/**/team-games.csv', recursive=True)):
    d=os.path.dirname(tg)
    try:
        man=json.load(open(d+'/manifest.json'))
    except Exception as e:
        man={}
    opp=man.get('opponent'); cand=man.get('candidate'); gt=man.get('gameType')
    games=collections.defaultdict(dict)
    for r in csv.DictReader(open(tg)):
        games[r['game']][r['policy']]=r
    inc={}
    gpath=d+'/games.csv'
    if os.path.exists(gpath):
        for r in csv.DictReader(open(gpath)):
            inc[r['id']]=r['included']=='True'
    blocks=collections.defaultdict(dict)
    ms=[]
    for g,p in games.items():
        if 'candidate' not in p or 'frozen' not in p: continue
        if inc and not inc.get(g,False): continue
        leg=int(g.rsplit('-',1)[1])
        blocks[p['candidate']['block']][leg]=float(p['candidate']['points'])
        ms.append(float(p['candidate']['decision_ms'])+float(p['frozen']['decision_ms']))
    full=[b for b in blocks.values() if len(b)==8]
    if len(full)<5: continue
    A=np.array([[b[i] for i in range(8)] for b in full])
    gvar=A.var(ddof=1)  # per game variance approx
    bm=A.mean(axis=1)
    bvar=bm.var(ddof=1)
    deff=bvar*8/gvar
    # mirrored pair sums
    pairs=[(0,2),(1,3),(4,6),(5,7)]
    x=np.concatenate([A[:,i] for i,j in pairs]); y=np.concatenate([A[:,j] for i,j in pairs])
    cm=np.corrcoef(x,y)[0,1]
    # same-candidate-team pairs (0,1),(2,3): sides swapped
    x2=np.concatenate([A[:,i] for i,j in [(0,1),(2,3),(4,5),(6,7)]]); y2=np.concatenate([A[:,j] for i,j in [(0,1),(2,3),(4,5),(6,7)]])
    cs=np.corrcoef(x2,y2)[0,1]
    # receiving pairs (0,4)
    x3=np.concatenate([A[:,i] for i in range(4)]); y3=np.concatenate([A[:,i+4] for i in range(4)])
    cr=np.corrcoef(x3,y3)[0,1]
    # identical mirrored share: sum==1
    ident=np.mean(np.concatenate([(A[:,i]+A[:,j]==1) for i,j in pairs]))
    rows.append((os.path.relpath(d,E),gt,cand,opp,len(full)*8,A.mean()*100,np.sqrt(gvar)*100,deff,cm,cs,cr,ident,np.mean(ms)/1000))
print(f"{'lab':52s} {'type':11s} {'cand':8s} {'opp':8s} {'games':>5s} {'mean':>6s} {'sd':>5s} {'deff':>5s} {'r_mir':>6s} {'r_side':>6s} {'r_recv':>6s} {'sum1':>5s} {'coach_s':>8s}")
for r in rows:
    print(f"{r[0]:52s} {str(r[1]):11s} {str(r[2]):8s} {str(r[3]):8s} {r[4]:5d} {r[5]:6.2f} {r[6]:5.1f} {r[7]:5.2f} {r[8]:6.2f} {r[9]:6.2f} {r[10]:6.2f} {r[11]:5.2f} {r[12]:8.1f}")
