import json,sys,glob,os
import numpy as np
rng=np.random.default_rng(5)
root=sys.argv[1]; per_game=58.0
names=None; Ys=[];Ks=[]
for d in sorted(glob.glob(root+"/truth-*/*/w*")):
    if not os.path.exists(d+"/features.json"): continue
    n=json.load(open(d+"/features.json")); names=names or n; assert n==names
    y=np.fromfile(d+"/Y.f32",np.float32).reshape(-1,5+len(n)); k=np.fromfile(d+"/K.i32",np.int32).reshape(-1,8)
    m=min(len(y),len(k)); Ys.append(y[:m]); Ks.append(k[:m])
Y=np.concatenate(Ys).astype(np.float64); K=np.concatenate(Ks)
ok=np.isfinite(Y[:,0])&np.isfinite(Y[:,2])
half,final,cut,recv,lead=Y[:,0],np.where(np.isfinite(Y[:,1]),Y[:,1],Y[:,0]),Y[:,2],Y[:,3],Y[:,4]; F=Y[:,5:]
gid=K[:,0].astype(np.int64)*4+K[:,1]; rid=gid*10000+K[:,2]
# drop whole samples where any option failed
bad=set(zip(rid[~ok],K[~ok,4])); keep=np.array([ (r,j) not in bad for r,j in zip(rid,K[:,4])]) if bad else np.ones(len(rid),bool)
sel=keep; Y,K,half,final,cut,recv,lead,F,gid,rid=[a[sel] for a in (Y,K,half,final,cut,recv,lead,F,gid,rid)]
print(f"{len(Y)} rows, {len(np.unique(rid))} positions, {len(np.unique(gid))} games; failed samples {len(bad)}; ends: hand-over {np.mean(K[:,5]==0):.2f} drive {np.mean(K[:,5]==1):.2f} other {np.mean(K[:,5]==3):.3f}")
print(f"final lead sd {final.std():.2f}, half-end lead minus start sd {np.nanstd(half-K[:,7]):.2f}")
R,ri=np.unique(rid,return_inverse=True); G,gi=np.unique(gid,return_inverse=True)
def dem(v):
    v=v if v.ndim>1 else v[:,None]; n=np.bincount(ri)[:,None]
    s=np.stack([np.bincount(ri,v[:,c]) for c in range(v.shape[1])],1)/n
    return v-s[ri]
points=np.where(final>0,1.0,np.where(final==0,.5,0.0))
halfgain=half
def slope(x,y):
    x=dem(x)[:,0];y=dem(y)[:,0]; b=(x@y)/(x@x)
    num=np.bincount(gi,x*(y-b*x)); se=np.sqrt((num**2).sum())/(x@x); return b,se
for nm,t in (("final lead",final),("half-end lead",halfgain),("points",points)):
    b,se=slope(cut,t); print(f"within a position, {nm} per 1.0 of Hard's score: {b:.3f} +- {se:.3f}")
opt=K[:,3]; smp=K[:,4]
def table(v):
    """dict root-> matrix options x samples"""
    order=np.lexsort((smp,opt,ri)); return order
order=np.lexsort((smp,opt,ri)); so,ss,sr=opt[order],smp[order],ri[order]
bounds=np.flatnonzero(np.r_[True,sr[1:]!=sr[:-1],True])
roots=[(order[a:b],opt[order[a:b]].max()+1) for a,b in zip(bounds[:-1],bounds[1:])]
roots=[(ix.reshape(k,-1),gi[ix[0]]) for ix,k in roots if len(ix)%k==0 and len(ix)//k>=4]
print(len(roots),"usable positions, options",np.bincount([ix.shape[0] for ix,_ in roots])[2:])
def evalpick(score,wide,claim=False,truth=final,sub=None):
    gain=[];cl=[];g=[]
    for ix,gg in roots:
        if sub is not None and not sub(ix): continue
        J=ix.shape[1]; h=J//2
        for A,B in ((slice(0,h),slice(h,J)),(slice(h,J),slice(0,h))):
            s=score[ix[:wide]]; t=truth[ix[:wide]]; a=s[:,A].mean(1); p=int(np.argmax(a)); 
            if a[p]<=a[0]: p=0
            gain.append(t[p,B].mean()-t[0,B].mean()); cl.append(s[p,B].mean()-s[0,B].mean()); g.append(gg)
    gain,cl,g=map(np.array,(gain,cl,g)); u,ui=np.unique(g,return_inverse=True)
    def ms(v): 
        m=v.mean(); r=np.bincount(ui,v-m); return m,np.sqrt((r**2).sum())/len(v)
    return ms(gain),ms(cl)
def show(nm,score,wides=(2,4,6,10),truth=final,unit="TD"):
    for w in wides:
        (m,se),(c,cs)=evalpick(score,w,truth=truth); print(f"  {nm:34s} best of {w:2d}: really worth {m*per_game:+.3f} +- {se*per_game:.3f} {unit} a team a game; it claims {c*per_game:+.3f}")
print("\nWhat Hard's pick gains over the planner's first choice, 8 samples an option")
show("today's score",cut); show("today's score, to half time",cut,truth=half)
# how much is there to find
a=[];b=[]
for ix,_ in roots:
    J=ix.shape[1];h=J//2;t=half[ix]; x=t[:,:h].mean(1);y=t[:,h:].mean(1); a.append(((x-x.mean())*(y-y.mean())).sum()/(len(x)-1)); 
print(f"\ntrue spread between options in a position: sd {np.sqrt(max(0,np.mean(a))):.3f} TD (variance {np.mean(a):.5f} +- {np.std(a)/np.sqrt(len(a)):.5f})")
c1=[];c2=[];v=[]
for ix,_ in roots:
    J=ix.shape[1];h=J//2; s=cut[ix];t=half[ix]
    for A,B in ((slice(0,h),slice(h,J)),(slice(h,J),slice(0,h))):
        x=s[:,A].mean(1);y=t[:,B].mean(1);z=s[:,B].mean(1); x=x-x.mean(); c1.append((x*(y-y.mean())).sum());c2.append((x*(z-z.mean())).sum())
print(f"between options, true gain per 1.0 claimed: {np.sum(c1)/np.sum(c2):.3f}")
# refits, cross-validated by game
rest=np.where(K[:,5]==1,recv*F[:,names.index('turns')]*0+recv,0)
X=np.column_stack([lead,F,rest]); xn=["leadNow"]+names+["restart"]
use=X.std(0)>1e-9; X=X[:,use]; xn=[n for n,u in zip(xn,use) if u]
fold=(gi*7919)%5
def fitted(X,y,ridge=50.0):
    D=dem(X); t=dem(y)[:,0]; out=np.zeros(len(y)); W=[]
    sd=D.std(0)+1e-9; D=D/sd
    for f in range(5):
        tr=fold!=f; A=D[tr].T@D[tr]+ridge*np.eye(D.shape[1]); w=np.linalg.solve(A,D[tr].T@t[tr]); out[~tr]=(X[~tr]/sd)@w; W.append(w/sd)
    return out,np.mean(W,0)
def r2(s,y=final):
    x=dem(s)[:,0];t=dem(y)[:,0]; return 1-((t-x*(x@t)/(x@x))**2).sum()/(t@t),(x@t)/(x@x)
print("\nwithin-position fit to the final whistle: share of outcome explained, slope")
print("  today's score",*[f"{v:.4f}" for v in r2(cut)])
res={}
for nm,t in (("final",final),("half end",half)):
    m=np.isfinite(t); s,w=fitted(X,np.where(m,t,lead)); res[nm]=(s,w); print(f"  refit on {nm}",*[f"{v:.4f}" for v in r2(s)])
print()
for nm in ("final","half end"): show("refit on "+nm+", to half time",res[nm][0],truth=half)
print("\nweights: refit on final, on half end"); 
for n,a,b in zip(xn,res["final"][1],res["half end"][1]): print(f"  {n:18s} {a:+.4f} {b:+.4f}")
print("\nby game type, best of 10")
for ti,tn in enumerate(("sevens","gutter/street/beach by index 1","2","3")):
    sub=lambda ix,ti=ti: K[ix[0,0],1]==ti
    if not any(sub(ix) for ix,_ in roots): continue
    for nm,s in (("today",cut),("refit",res["half end"][0])):
        (m,se),(c,_)=evalpick(s,10,sub=sub,truth=half); print(f"  type {ti} {nm:6s} {m*per_game:+.3f} +- {se*per_game:.3f}  claims {c*per_game:+.3f}")
