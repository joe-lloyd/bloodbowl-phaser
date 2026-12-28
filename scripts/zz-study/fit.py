import sys; src=open("rich.py").read().split('print("\\nshare of the half-time')[0]; exec(src); T_=open('rich.py').read(); exec('def paired'+T_.split('def paired')[1].split('for w in (4,10)')[0])
M=np.column_stack([base,E]); nn=bn+en; use=M.std(0)>1e-9; D=dem(M[:,use]); sd=D.std(0)+1e-9; D/=sd; t=dem(half)[:,0]
w=np.linalg.solve(D.T@D+1000*np.eye(D.shape[1]),D.T@t)/sd; full=np.zeros(len(nn)); full[use]=w
pred=M@full; bias=float((half-pred).mean())
json.dump({"names":nn,"weights":[float(v) for v in full],"bias":bias},open("judge.json","w")); print(len(half),"rows",len(np.unique(gid)),"games; bias",round(bias,4),"level error",round(float((half-pred-bias).std()),3))
s,*_=fitted(M,half,1000); print("cross-checked: today %.4f, new %.4f"%(r2(cut)[0],r2(s)[0]))
for k in (4,10): print("best of %d against today: %+.3f +- %.3f"%((k,)+paired(cut,s,k)[:2]))
