import gzip,json,sys,collections,glob,itertools
S=[]
for f in sys.argv[1:]:
    S+= [json.loads(l) for l in gzip.open(f,"rt")]
H0=72; END=len(S[0]["t"])
for s in S:
    c=[x or 0 for x in s["c"]]; s["v"]=[[a-b for a,b in zip(r,c)] for r in s["t"]]; s["k"]=len(c)
    s["held"]=[sum(r[i] for r in s["v"][H0:])/(END-H0) for i in range(s["k"])]
    acc=[0.0]*s["k"]; s["cum"]=[acc[:]]
    for r in s["v"]:
        acc=[a+b for a,b in zip(acc,r)]; s["cum"].append(acc)
games=sorted({s["g"] for s in S}); D=[s for s in S if s["d"]]; A=[s for s in S if not s["d"]]
print(len(games),"games",len(S),"searches",len(D),"declarations; options",sorted(collections.Counter(s["k"] for s in D).items()),"answers",sorted(collections.Counter(s["k"] for s in A).items()))
print("cpu s a game recording",round(sum(s["ms"] for s in S)/1000/len(games),1))
def mean(s,i,n): return s["cum"][n][i]/n
def tied(s,k): return all(r[i]==r[0] for r in s["t"][:2] for i in range(k))
def today(s,k,B,later=2):
    k=min(k,s["k"]); used=2*k
    if k<2 or tied(s,k): return 0,used
    alive=list(range(k)); n=2; rnd=0
    while len(alive)>1:
        add=B-2 if rnd==0 else later*B
        if n+add>H0: add=H0-n
        if add<=0: break
        n+=add; used+=add*len(alive)
        base=mean(s,0,n)
        alive=[i for i in sorted(alive,key=lambda i:-mean(s,i,n))[:max(1,len(alive)>>1)] if mean(s,i,n)>base]+[0]
        if len(alive)==2 and rnd>0: break
        rnd+=1
    best=max(alive,key=lambda i:(mean(s,i,n),-i)); return (best if mean(s,best,n)>mean(s,0,n) else 0),used
def sched(s,k,steps):
    k=min(k,s["k"]); used=2*k
    if k<2 or tied(s,k): return 0,used
    alive=list(range(k)); n=2
    for upto,keep in steps:
        used+=(upto-n)*len(alive); n=upto; base=mean(s,0,n)
        alive=[i for i in sorted((i for i in alive if i),key=lambda i:-mean(s,i,n))[:keep] if mean(s,i,n)>base]+[0]
        if len(alive)==1: return 0,used
    return max(alive,key=lambda i:(mean(s,i,n),-i)),used
def stat(P,f,ref):
    by=collections.defaultdict(float); u=0; r=0; ch=0
    for s in P:
        a,x=f(s); b,y=ref(s); by[s["g"]]+=s["held"][a]-s["held"][b]; u+=x; r+=y; ch+=a!=b
    t=[by[g] for g in games]; m=sum(t)/len(t); se=(sum((x-m)**2 for x in t)/(len(t)-1)/len(t))**.5
    return m,se,u/len(P),u/r,ch/len(P)
cur=lambda s: today(s,4,24)
def show(name,f,P=D,ref=cur):
    m,se,u,x,ch=stat(P,f,ref); print(f"{name:44s} {m:+.3f} +- {se:.3f} TD a game   playouts {u:6.1f} ({x:4.2f}x)  changes {100*ch:4.1f}%")
if __name__=="__main__":
    print("\nDeclarations, against today (4 plays, 24 samples)")
    show("planner first",lambda s:(0,0))
    for k in (2,3,4,5,6,8,10): show(f"list {k}, all at 72",lambda s,k=k: sched(s,k,[(72,1)]))
    for k in (4,6,8,10):
        for B in (4,8,12,24): show(f"today's rule, {k} plays x {B}",lambda s,k=k,B=B: today(s,k,B))
    for k in (6,8,10):
        for steps in ([(6,3),(24,1),(72,1)],[(6,3),(24,2),(48,1)],[(8,3),(24,1),(72,1)],[(8,3),(24,2),(72,1)],[(8,3),(24,1),(48,1)],[(12,3),(24,1),(72,1)],[(8,4),(16,2),(48,1)],[(4,4),(12,2),(48,1)],[(4,5),(8,3),(24,1),(72,1)],[(12,2),(48,1)],[(8,2),(24,1),(48,1)]):
            show(f"{k} plays {steps}",lambda s,k=k,steps=steps: sched(s,k,steps))
    print("\nAnswers inside an action")
    for k in (2,3,4,6,10): show(f"list {k}, all at 72",lambda s,k=k: sched(s,k,[(72,1)]),A)
    for steps in ([(8,2),(24,1),(72,1)],[(12,2),(48,1)],[(8,3),(24,1),(48,1)]): show(f"4 answers {steps}",lambda s,steps=steps: sched(s,4,steps),A)
    F=[s for s in D if s["k"]>=8]; print("\npicked rank at 72, 8+ plays",sorted(collections.Counter(sched(s,10,[(72,1)])[0] for s in F).items()))
    for B in (4,8,12,24): show(f"answers, today's rule x {B}",lambda s,B=B: today(s,4,B),A)
    allg=games
    for y in sorted({s["y"] for s in S}):
        P=[s for s in D if s["y"]==y]; games=[g for g in allg if g.startswith(y)]
        for k,B in ((8,12),(10,8),(10,12),(10,24)): show(f"{y}: {k} plays x {B}",lambda s,k=k,B=B: today(s,k,B),P)
    games=allg
    print("\nCut short by the clock after so many playouts: value over the planner's first choice")
    def cutshort(s,k,B,P):
        k=min(k,s["k"])
        if k<2 or tied(s,k): return 0,2*k
        alive=list(range(k)); n=2; rnd=0; left=P-2*k
        if left<0:
            m=P//k; best=max(range(k),key=lambda i:(mean(s,i,m),-i)) if m else 0
            return (best if m and mean(s,best,m)>mean(s,0,m) else 0),P
        while len(alive)>1:
            add=min(B-2 if rnd==0 else 2*B,H0-n); can=min(add,left//len(alive))
            n+=can; left-=can*len(alive)
            if can<add or add<=0: break
            base=mean(s,0,n)
            alive=[i for i in sorted(alive,key=lambda i:-mean(s,i,n))[:max(1,len(alive)>>1)] if mean(s,i,n)>base]+[0]
            if len(alive)==2 and rnd>0: break
            rnd+=1
        best=max(alive,key=lambda i:(mean(s,i,n),-i)); return (best if mean(s,best,n)>mean(s,0,n) else 0),P-left
    first=lambda s:(0,1)
    for P in (8,12,16,24,32,48,64,96,128):
        row=[]
        for k,B in ((4,24),(8,12),(10,8),(10,12)):
            m,se,*_=stat(D,lambda s: cutshort(s,k,B,P),first); row.append(f"{k}x{B} {m:+.2f}+-{se:.2f}")
        print(f"{P:4d} playouts  "+"   ".join(row))
