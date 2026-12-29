# threat.py <data>: what an open scorer is worth beside the shipped end-of-turn score, on the positions of 27 December
import io,contextlib,sys
sys.argv=["x",sys.argv[1]]
with contextlib.redirect_stdout(io.StringIO()): exec(open("rich.py").read().split('print("\\nshare of the half-time')[0])
new=["ballpos","ours_hit","ours_reach","ours_canmake","ours_dodge","ours_near3","ours_front","theirs_goalside","prone_them","loose_ourtz","loose_score","loose_ourscore","loose_near"]
ship=np.column_stack([base,E[:,[en.index(v) for v in new]]]); s=fitted(ship,half,1000)[0]; col=lambda n:E[:,en.index(n)]
reach=F[:,names.index("oursInReach")]>0; e=lambda v:np.asarray(v,np.float64)
facts={"ours_deep":col("ours_deep"),"ours_deepopen":col("ours_deepopen"),"any open scorer":e(col("ours_deepopen")>0),"open scorer, carrier can not score himself":e((col("ours_deepopen")>0)&~reach),"open scorer, carrier can score himself":e((col("ours_deepopen")>0)&reach),"theirs_deep":col("theirs_deep"),"any of theirs in scoring reach":e(col("theirs_deep")>0)}
print(len(half),"rows",len(roots),"positions",len(G),"games"); S=dem(s)[:,0]; T=dem(half)[:,0]; u,ui=np.unique(gi,return_inverse=True)
for n,v in facts.items():
    x=dem(v)[:,0]; q=np.stack([np.bincount(ui,a) for a in (S*S,S*x,x*x,S*T,x*T)],1)
    def c(z): return np.linalg.solve(np.array([[z[0],z[1]],[z[1],z[2]+1e-6]]),z[3:])[1]
    B=[c(q[rng.integers(0,len(u),len(u))].sum(0)) for _ in range(500)]
    print(f"{n:44s} {c(q.sum(0)):+.4f} [{np.percentile(B,2.5):+.4f}, {np.percentile(B,97.5):+.4f}]  seen in {np.mean(v>0):.2f} of rows, differs inside a position {np.sqrt((x*x).mean()):.2f}")
