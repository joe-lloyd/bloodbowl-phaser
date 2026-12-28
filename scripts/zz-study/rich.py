import sys; src=open("study.py").read().split("# refits, cross-validated by game")[0]
exec(src)
from feats import build
Xs=[]
for d in sorted(glob.glob(root+"/truth-*/*/w*")):
    if not os.path.exists(d+"/features.json"): continue
    x=np.fromfile(d+"/X.u8",np.uint8).reshape(-1,1001); m=min(len(x),np.fromfile(d+"/K.i32",np.int32).size//8); Xs.append(x[:m])
X8=np.concatenate(Xs)[sel]; en,E=build(X8); E=np.where((K[:,5]==1)[:,None],0,E)
base=np.column_stack([lead,F,recv]); bn=["leadNow"]+names+["restart"]
fold=(gi*7919)%5
def fitted(X,y,ridge):
    use=X.std(0)>1e-9; X=X[:,use]; D=dem(X); t=dem(y)[:,0]; sd=D.std(0)+1e-9; D=D/sd; out=np.zeros(len(y)); W=[]
    for f in range(5):
        tr=fold!=f; w=np.linalg.solve(D[tr].T@D[tr]+ridge*np.eye(D.shape[1]),D[tr].T@t[tr]); out[~tr]=(X[~tr]/sd)@w; W.append(w)
    full=np.zeros(len(use)); full[use]=np.mean(W,0)/sd; std=np.zeros(len(use)); std[use]=np.mean(W,0); sp=np.zeros(len(use)); sp[use]=np.std(W,0); return out,full,std,sp
def r2(s,y=half):
    x=dem(s)[:,0];t=dem(y)[:,0]; b=(x@t)/(x@x); return 1-((t-b*x)**2).sum()/(t@t),b
print("\nshare of the half-time result explained within a position, slope")
print("  today            %.4f %.3f"%r2(cut))
best=None
for nm,M in (("same features",base),("richer features",np.column_stack([base,E]))):
    for ridge in (30,300,1000,3000):
        s,w,std,sp=fitted(M,half,ridge); print(f"  {nm} ridge {ridge:5d} %.4f %.3f"%r2(s))
        if best is None or r2(s)[0]>best[0]: best=(r2(s)[0],nm,ridge,s,w,std,sp)
print("best",best[1:3]); s=best[3]
print(); show("today, to half time",cut,truth=half,wides=(2,4,10)); show("best refit, to half time",s,truth=half,wides=(2,4,10))
mix=dem(cut)[:,0]+0; 
def paired(a,b,wide):
    d=[];g=[]
    for ix,gg in roots:
        J=ix.shape[1];h=J//2
        for A,B in ((slice(0,h),slice(h,J)),(slice(h,J),slice(0,h))):
            pick=[]
            for z in (a,b):
                m=z[ix[:wide]][:,A].mean(1); p=int(np.argmax(m)); pick.append(p if m[p]>m[0] else 0)
            t=half[ix[:wide]][:,B].mean(1); d.append(t[pick[1]]-t[pick[0]]); g.append(gg)
    d=np.array(d);g=np.array(g);u,ui=np.unique(g,return_inverse=True);m=d.mean();return m*per_game,np.sqrt((np.bincount(ui,d-m)**2).sum())/len(d)*per_game,np.mean(d!=0)
for w in (4,10): print("  refit against today, best of %d: %+.3f +- %.3f TD a team a game, picks with another result %.2f"%((w,)+paired(cut,s,w)))
n2=bn+en; order2=np.argsort(-np.abs(best[5])); print("\nstrongest terms (effect of one sd, spread over folds)")
for i in order2[:45]: print(f"  {n2[i]:18s} {best[5][i]:+.4f} ({best[6][i]:.4f})  weight {best[4][i]:+.4f}")
