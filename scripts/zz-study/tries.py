# tries.py <data>: what a pick really earned with 2, 4, 8 and 12 tries, judged on four other tries of the same position
import io,contextlib,sys
sys.argv=["x",sys.argv[1]]
with contextlib.redirect_stdout(io.StringIO()): exec(open("agreement.py").read().split("print(f\"{'score'")[0])
s,*_=fitted(ship,half,1000); full=[(ix,g) for ix,g in roots if ix.shape[1]==16]; print(len(full),"positions")
def ci(d,g):
    u,ui=np.unique(g,return_inverse=True); m=d.mean(); return m*per_game,1.96*np.sqrt((np.bincount(ui,d-m)**2).sum())/len(d)*per_game
def gains(z,n,plays,reps=8):
    out=np.zeros(len(full)); r=np.random.default_rng(3)
    for _ in range(reps):
        for i,(ix,g) in enumerate(full):
            o=r.permutation(16); A,B=o[:n],o[12:]; ix=ix[:plays]; m=z[ix][:,A].mean(1); p=int(np.argmax(m)); p=p if m[p]>m[0] else 0; t=half[ix][:,B].mean(1); out[i]+=(t[p]-t[0])/reps
    return out
g=np.array([g for _,g in full]); base8=gains(s,8,10)
for plays in (4,10):
    for n in (2,4,8,12): d=gains(s,n,plays); print("%d plays x %d tries: %+.2f +- %.2f touchdowns a team a game over the planner; against 10x8 %+.2f +- %.2f"%((plays,n)+ci(d,g)+ci(d-base8,g)))
d=gains(cut,8,10); print("10x8 with the judgement before #909: %+.2f +- %.2f; against now %+.2f +- %.2f"%(ci(d,g)+ci(d-base8,g)))
