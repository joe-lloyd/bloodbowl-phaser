# fit_tune.py <rows.txt...>: slope of points and places per unit of log price, ridge, with z values
import sys,json,re,numpy as np
rows=[json.loads(l[4:]) for f in sys.argv[2:] for l in open(f) if l.startswith("ROW ")]; names=json.loads(sys.argv[1])
D=np.array([r["d"] for r in rows])*2; y=np.array([r["points"] for r in rows]); p=np.array([r["places"] for r in rows])
n=len(rows); lam=1e-6; A=np.linalg.inv(D.T@D+lam*np.eye(D.shape[1]))
def fit(t):
    b=A@D.T@t; s=t-D@b; return b,np.sqrt(np.diag(A)*s.var(ddof=D.shape[1]))
b,e=fit(y); q,f=fit(p); sig=D.std()/2
print(n,"matches; mean points a seat",round(np.mean([r["all"] for r in rows]),1),"; sd",round(y.std(),1),"; R2",round(1-((y-D@b)**2).sum()/(y**2).sum(),3),"expected by chance",round(D.shape[1]/n,3))
for i in np.argsort(-np.abs(b/e)): print("%-18s points %+6.2f +- %.2f  z %+5.1f   places %+6.3f z %+5.1f"%(names[i],b[i],1.96*e[i],b[i]/e[i],q[i],q[i]/f[i]))
