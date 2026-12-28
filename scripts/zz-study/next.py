# next.py <data>: where the next gain is: more tries, or the planner's own value of a play as a second opinion
import io,contextlib,sys,json,glob
sys.argv=["x",sys.argv[1]]
with contextlib.redirect_stdout(io.StringIO()):
    src=open("agreement.py").read(); exec(src.split("print(f\"{'score'")[0])
s,*_=fitted(ship,half,1000)
a,l,h,sd,seen,noise,_=agree(s) if False else agree(s)
print(f"options differ {sd:.3f}, agreement {a:.3f}, seen {seen:.3f}, noise {noise:.3f}")
print("worth of a pick by plays x tries, touchdowns a team a game:")
for plays in (4,8,10): print("  "+", ".join(f"{plays}x{n} {worth(a,seen,noise,sd,plays,n):.2f}" for n in (4,8,12,16,24,48,1000)))
print("  with a better judgement at 10x8: "+", ".join(f"agreement {x:.2f} {worth(x,seen,noise,sd,10,8):.2f}" for x in (.65,.7,.75,.8,.9)))
# the planner's values, from meta.jsonl: seed, type, root -> values
from collections import defaultdict
tn={"sevens":0,"street-bowl":1,"gutter-bowl":2,"beach-bowl":3}; types=sorted(set(K[:,1])); V={}
for f in glob.glob(root+"/truth-*/*/w*/meta.jsonl"):
    for l in open(f):
        if l.strip(): m=json.loads(l); V[(m["seed"],m["type"],m["root"])]=[o["value"] for o in m["options"]]
names_=["sevens","gutter-bowl","street-bowl","beach-bowl"]
def tname(t): return GT[t]
import itertools
# find the order of the game types by matching the keys
best=None
for perm in itertools.permutations(["sevens","street-bowl","gutter-bowl","beach-bowl"]):
    hit=sum(((K[ix[0,0],0],perm[K[ix[0,0],1]],K[ix[0,0],2]) in V) for ix,_ in roots[:400])
    if best is None or hit>best[0]: best=(hit,perm)
GT=best[1]; print("planner values found for",best[0],"of 400 positions; order",GT)
use=[]
for i,(ix,gg) in enumerate(roots):
    v=V.get((K[ix[0,0],0],GT[K[ix[0,0],1]],K[ix[0,0],2]))
    if v is None or len(v)!=ix.shape[0]: continue
    use.append((ix,gg,np.array(v)))
print(len(use),"positions with values")
foldg=lambda gg:(gg*7919)%5
def table(f_from,f_to=None):
    # option level: truth on half the samples against score on the other half, value gap and rank
    R_=[]
    for ix,gg,v in use:
        J=ix.shape[1];h=J//2
        for A,B in ((slice(0,h),slice(h,J)),(slice(h,J),slice(0,h))):
            sc=s[ix][:,A].mean(1); t=half[ix][:,B].mean(1); k=len(v); gap=np.clip((v-v[0])/100,-1,0); first=(np.arange(k)==0)*1.0; rank=np.arange(k)/10
            X=np.column_stack([sc,gap,first,rank]); R_.append((X-X.mean(0),t-t.mean(),gg,sc,t,v))
    return R_
TB=table(s)
def fitw(cols,tr):
    A=sum(X[:,cols].T@X[:,cols] for X,t,g,*_ in TB if tr(g)); b=sum(X[:,cols].T@t for X,t,g,*_ in TB if tr(g)); return np.linalg.solve(A+1e-3*np.eye(len(cols)),b)
print("what else predicts the truth, 8 tries: weights of score, value gap, first play, rank:",np.round(fitw([0,1,2,3],lambda g:True),4))
def picks(cols):
    out=[];g_=[]
    W=[fitw(cols,lambda g,f=f:foldg(g)!=f) for f in range(5)]
    for X,t,gg,sc,tt,v in TB:
        z=X[:,cols]@W[foldg(gg)]; p=int(np.argmax(z)); out.append(tt[p]-tt[0]); g_.append(gg)
    return np.array(out),np.array(g_)
def game():
    out=[];g_=[]
    for X,t,gg,sc,tt,v in TB:
        p=int(np.argmax(sc)); p=p if sc[p]>sc[0] else 0; out.append(tt[p]-tt[0]); g_.append(gg)
    return np.array(out),np.array(g_)
def ci(d,g):
    u,ui=np.unique(g,return_inverse=True); m=d.mean(); return m*per_game,1.96*np.sqrt((np.bincount(ui,d-m)**2).sum())/len(d)*per_game
g0,gg=game(); print("the game's rule: %+.2f +- %.2f touchdowns a team a game over the planner's first play"%ci(g0,gg))
for nm,c in (("score only",[0]),("with the value gap",[0,1]),("with a bonus for the first play",[0,2]),("with gap, first and rank",[0,1,2,3])):
    d,_=picks(c); print("%-34s %+.2f +- %.2f; against the game's rule %+.2f +- %.2f"%((nm,)+ci(d,gg)+ci(d-g0,gg)))
for m in (0.02,0.04,0.06,0.1):
    d=[]
    for X,t,gg_,sc,tt,v in TB:
        p=int(np.argmax(sc)); p=p if sc[p]>sc[0]+m else 0; d.append(tt[p]-tt[0])
    print("only leave the first play for a lead of %.2f: against the game's rule %+.2f +- %.2f"%((m,)+ci(np.array(d)-g0,gg)))
