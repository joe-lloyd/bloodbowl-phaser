# win.py <data>: does picking by the chance to win beat picking by touchdowns? Second half only, judged in points on tries the pick never saw
import io,contextlib,sys
sys.argv=["x",sys.argv[1]]
with contextlib.redirect_stdout(io.StringIO()): exec(open("agreement.py").read().split("print(f\"{'score'")[0])
s,*_=fitted(ship,half,1000)
h2=K[:,6]==1; left=np.clip(np.rint(X8[:,18]).astype(int),0,5); pts=np.where(half>0,1.0,np.where(half==0,.5,0.0)); L=np.clip(lead,-2,2).astype(int)+2; now=K[:,7]
print(h2.sum(),"rows of the second half;",len(np.unique(ri[h2])),"positions; turns left after this one",np.bincount(left[h2]))
s=s+np.array([ (half-s)[(fold!=f)&h2].mean() for f in range(5)])[fold]
def design(rows):
    t=left[rows]; l=L[rows]; cell=l*6+t; e=np.eye(30)[cell]; d=np.clip(s[rows]-lead[rows],-1.5,1.5); return np.column_stack([e,e*d[:,None]])
def logit(A,y,ridge=20.0,it=25):
    w=np.zeros(A.shape[1])
    for _ in range(it):
        p=1/(1+np.exp(-np.clip(A@w,-30,30))); g=A.T@(p-y)+ridge*w*np.r_[np.zeros(30)+.05,np.ones(30)]; H=(A*(p*(1-p)+1e-6)[:,None]).T@A+np.diag(ridge*np.r_[np.zeros(30)+.05,np.ones(30)]); w-=np.linalg.solve(H,g)
    return w
win=np.zeros(len(s)); i2=np.flatnonzero(h2)
for f in range(5):
    tr=i2[fold[i2]!=f]; te=i2[fold[i2]==f]; w=logit(design(tr),pts[tr]); win[te]=1/(1+np.exp(-np.clip(design(te)@w,-30,30)))
    if f==0:
        print("\nwhat a gain of 0.1 touchdown is worth in points (x100), by lead when the turn passes and turns left")
        for l in range(5): print("lead",l-2," ".join("%6.1f"%(100*(1/(1+np.exp(-(w[l*6+t]+.05*w[30+l*6+t])))-1/(1+np.exp(-(w[l*6+t]-.05*w[30+l*6+t]))))) for t in range(6)))
print("\ncalibration: said, came true"); q=np.quantile(win[i2],np.linspace(0,1,9)); 
for a,b in zip(q[:-1],q[1:]): m=h2&(win>=a)&(win<=b); print("  %.3f %.3f"%(win[m].mean(),pts[m].mean()))
full=[(ix,g) for ix,g in roots if ix.shape[1]>=8 and h2[ix[0,0]]]
def ci(d,g,k):
    u,ui=np.unique(g,return_inverse=True); m=d.mean(); return m*k,1.96*np.sqrt((np.bincount(ui,d-m)**2).sum())/len(d)*k
def picks(z,truth,n=8,reps=12):
    out=np.zeros(len(full)); r=np.random.default_rng(3)
    for _ in range(reps):
        for i,(ix,g) in enumerate(full):
            J=ix.shape[1]; o=r.permutation(J); A,B=o[:min(n,J//2)],o[min(n,J//2):]; m=z[ix][:,A].mean(1); p=int(np.argmax(m)); p=p if m[p]>m[0] else 0; t=truth[ix][:,B].mean(1); out[i]+=(t[p]-t[0])/reps
    return out
g=np.array([x for _,x in full]); k=100*per_game/2
mix={ "touchdowns (Hard today)":s, "chance to win":win }
for a in (0.25,0.5): mix["win, with %.2f touchdowns mixed in"%a]=win+a*s*0.3
base_=picks(s,pts); basetd=picks(s,half)
print("\n%d positions; points in a hundred a team a game over the planner's first play, second half"%len(full))
for nm,z in mix.items():
    d=picks(z,pts); td=picks(z,half); print("%-36s %+6.1f +- %4.1f   against today %+5.1f +- %4.1f   touchdowns against today %+.2f +- %.2f"%((nm,)+ci(d,g,k)+ci(d-base_,g,k)+ci(td-basetd,g,per_game/2)))
print("\nby lead when the turn starts, chance to win against today, points in a hundred per game spent there")
dw=picks(win,pts)-base_; ld=np.array([now[ix[0,0]] for ix,_ in full]); tl=np.array([left[ix[0,0]] for ix,_ in full])
for v in (-2,-1,0,1,2):
    m=(ld<=v if v==-2 else ld>=v if v==2 else ld==v)
    if m.sum()>5: print("lead %+d %4d positions %+.1f +- %.1f"%((v,m.sum())+ci(dw[m],g[m],k)))
for lo,hi in ((0,1),(2,3),(4,5)):
    m=(tl>=lo)&(tl<=hi); print("turns left %d-%d %4d positions %+.1f +- %.1f"%((lo,hi,m.sum())+ci(dw[m],g[m],k)))
o=[]
for ix,_ in full:
    J=ix.shape[1]; a=s[ix].mean(1); b=win[ix].mean(1); o.append(int(np.argmax(a))!=int(np.argmax(b)))
print("\nthe two ways pick different plays in %.0f%% of positions"%(100*np.mean(o)))
