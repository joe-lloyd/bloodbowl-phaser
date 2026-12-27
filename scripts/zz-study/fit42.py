import sys; sys.argv=["x","."]; src=open("rich.py").read().split('print("\\nshare of the half-time')[0]; exec(src)
add=['ballpos','ours_hit','theirs_goalside','loose_ourtz','prone_them','ours_noturn','ours_canmake','loose_score','ours_reach','ours_dodge','ours_near3','ours_front','loose_ourscore','loose_near']
M=np.column_stack([base,E]); nn=bn+en; ix=[nn.index(a) for a in bn+add]; M=M[:,ix]; nn=[nn[i] for i in ix]; use=M.std(0)>1e-9; D=dem(M[:,use]); sd=D.std(0)+1e-9; D/=sd; t=dem(half)[:,0]
w=np.linalg.solve(D.T@D+1000*np.eye(D.shape[1]),D.T@t)/sd; full=np.zeros(len(nn)); full[use]=w; pred=M@full; bias=float((half-pred).mean())
json.dump({"names":nn,"weights":[float(v) for v in full],"bias":bias},open("judge3.json","w")); print(len(half),"rows",len(np.unique(gid)),"games")
for n,v in zip(nn,full): print(f"  {n:18s} {v:+.4f}")
