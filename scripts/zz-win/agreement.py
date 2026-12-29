# agreement.py <data>: how well a score finds the true order of the plays once the dice are averaged out, and what a pick is worth
import io,contextlib,sys
sys.argv=["x",sys.argv[1]]
with contextlib.redirect_stdout(io.StringIO()): exec(open("rich.py").read().split('print("\\nshare of the half-time')[0])
print(len(half),"rows",len(roots),"positions",len(G),"games")
new=dict(zip(["ballToGoal","oursHit","oursReachers","oursCanMake","oursDodge","oursNear","oursAhead","theirsGoalside","theirsProne","looseOurs","looseTheyScore","looseWeScore","looseCloser"],["ballpos","ours_hit","ours_reach","ours_canmake","ours_dodge","ours_near3","ours_front","theirs_goalside","prone_them","loose_ourtz","loose_score","loose_ourscore","loose_near"]))
ship=np.column_stack([base,E[:,[en.index(v) for v in new.values()]]])
def parts(z):
    out=[]
    for ix,gg in roots:
        m=z[ix]; h=m.shape[1]//2; a=m[:,:h].mean(1); b=m[:,h:2*h].mean(1); r=m-m.mean(1,keepdims=True)-m.mean(0,keepdims=True)+m.mean()
        out.append((a-a.mean(),b-b.mean(),(r**2).sum()/((m.shape[0]-1)*(m.shape[1]-1)),gg))
    return out
T=parts(half)
def agree(z,mask=None):
    S=parts(z); idx=[i for i in range(len(roots)) if mask is None or mask(i)]
    rows=np.array([[T[i][0]@T[i][1],S[i][0]@S[i][1],(S[i][0]@T[i][1]+S[i][1]@T[i][0])/2,len(T[i][0])-1,S[i][2]] for i in idx]); g=np.array([T[i][3] for i in idx]); u,ui=np.unique(g,return_inverse=True); by=np.stack([np.bincount(ui,rows[:,c]) for c in range(4)],1)
    def c(v): return v[2]/np.sqrt(max(1e-9,v[0])*max(1e-9,v[1]))
    tot=by.sum(0); B=[c(by[rng.integers(0,len(u),len(u))].sum(0)) for _ in range(300)]
    return c(tot),np.percentile(B,2.5),np.percentile(B,97.5),np.sqrt(tot[0]/tot[3]),np.sqrt(max(0,tot[1])/tot[3]),np.sqrt(rows[:,4].mean()),B
def worth(a,seen,noise,sd,plays=8,samples=8,n=200000):
    x=rng.standard_normal((n,plays)); s=seen*(a*x+np.sqrt(max(0,1-a*a))*rng.standard_normal((n,plays)))+noise/np.sqrt(samples)*rng.standard_normal((n,plays)); return (sd*x)[np.arange(n),s.argmax(1)].mean()*per_game
print(f"{'score':26s} agreement             seen   noise  worth of a pick, 8 plays x 8 tries (touchdowns a team a game)")
res={}
def line(nm,z):
    a,l,h,sd,seen,noise,B=agree(z); res[nm]=(z,B); print(f"{nm:26s} {a:.3f} [{l:.3f}, {h:.3f}]  {seen:.3f}  {noise:.3f}  {worth(a,seen,noise,sd):.3f}"); return sd
sd=line("before #909",cut); print("options truly differ by sd %.3f"%sd)
for nm,M in (("same facts, refitted",base),("shipped set of #909",ship),("all 99 facts",np.column_stack([base,E]))):
    for ridge in ((1000,) if "99" not in nm else (300,1000,3000,10000)):
        s,*_=fitted(M,half,ridge); line(f"{nm}, ridge {ridge}" if "99" in nm else nm,s)
keepT=K[:,1]
for t,n in enumerate(["sevens","street-bowl","gutter-bowl","beach-bowl"]):
    m=lambda i,t=t: keepT[roots[i][0][0,0]]==t; a=agree(res["shipped set of #909"][0],m); b=agree(cut,m); print(f"type {t}: before {b[0]:.2f}, shipped {a[0]:.2f} [{a[1]:.2f}, {a[2]:.2f}], options differ {a[3]:.3f}")
# learning curve of the shipped set and of all facts: fit on a share of the games, judge on fold 0 games
te=fold==0
for nm,M in (("shipped set",ship),("all 99 facts",np.column_stack([base,E]))):
    use=M.std(0)>1e-9; X=M[:,use]; D=dem(X); t=dem(half)[:,0]; sdv=D.std(0)+1e-9; D=D/sdv; tr=np.unique(gi[~te])
    for share in (0.25,0.5,1.0):
        r=[]
        for rep in range(4 if share<1 else 1):
            pick=np.isin(gi,rng.choice(tr,int(len(tr)*share),replace=False)); w=np.linalg.solve(D[pick].T@D[pick]+1000*np.eye(D.shape[1]),D[pick].T@t[pick]); z=(X/sdv)@w; r.append(agree(z,lambda i: fold[roots[i][0][0,0]]==0)[0])
        print(f"{nm}: fitted on {int(len(tr)*share)} games, agreement on {len(np.unique(gi[te]))} others {np.mean(r):.3f}")
