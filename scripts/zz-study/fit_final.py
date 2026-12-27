import sys; sys.argv=["x","."]; src=open("rich.py").read().split('print("\\nshare of the half-time')[0]; exec(src)
T_=open('rich.py').read(); exec('def paired'+T_.split('def paired')[1].split('for w in (4,10)')[0])
new=dict(zip(["ballToGoal","oursHit","oursReachers","oursCanMake","oursDodge","oursNear","oursAhead","theirsGoalside","theirsProne","looseOurs","looseTheyScore","looseWeScore","looseCloser"],["ballpos","ours_hit","ours_reach","ours_canmake","ours_dodge","ours_near3","ours_front","theirs_goalside","prone_them","loose_ourtz","loose_score","loose_ourscore","loose_near"]))
drive=K[:,5]==1; over=drive&(np.abs(cut-lead)<1e-6)&(K[:,6]==1)
f_=lambda n:F[:,names.index(n)]
hl=X8[:,18]/6.0; restart=np.where(drive&~over&(hl<1),recv*hl,0)
cols=names+list(new); M=np.column_stack([F,E[:,[en.index(new[n]) for n in new]]]); M=np.column_stack([M,restart]); cn=cols+["RESTART"]
M[:,cn.index("turns")]=0
print(len(half),"rows",len(np.unique(gid)),"games; drives",drive.sum(),"of them match over",over.sum(),"; restart counted on",(restart!=0).sum())
keep=~over
def solve(rows,ridge=1000.0):
    r=ri[rows]; A=M[rows]; t=half[rows]; n=np.maximum(np.bincount(r,minlength=len(R)),1)
    D=np.column_stack([A[:,c]-(np.bincount(r,A[:,c],minlength=len(R))/n)[r] for c in range(A.shape[1])]); y=t-(np.bincount(r,t,minlength=len(R))/n)[r]
    sd=D.std(0); use=sd>1e-9; D=D[:,use]/sd[use]; w=np.zeros(A.shape[1]); w[use]=np.linalg.solve(D.T@D+ridge*np.eye(use.sum()),D.T@y)/sd[use]; return w,float((t-A@w).mean())
s=np.zeros(len(half))
for f in range(5):
    w,b=solve(keep&(fold!=f)); te=fold==f; s[te]=np.where(over[te],lead[te],M[te]@w+b)
print("explains %.4f (today %.4f)"%(r2(s)[0],r2(cut)[0]))
for k in (4,10): print("best of %d against today: %+.3f +- %.3f"%((k,)+paired(cut,s,k)[:2]))
show("today",cut,truth=half,wides=(4,10)); show("game form",s,truth=half,wides=(4,10))
w,b=solve(keep); out={n:float(v) for n,v in zip(cn,w)}; out["lead"]-=1.0; rs=out.pop("RESTART"); out["bias"]=b; json.dump(out,open("refit.json","w")); print("HAND_OVER_RESTART",round(rs,4)); print(json.dumps({k:round(v,4) for k,v in out.items()}))
