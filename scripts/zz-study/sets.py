import sys; sys.argv=["x","."]; src=open("rich.py").read().split('print("\\nshare of the half-time')[0]; exec(src)
T_=open('rich.py').read(); exec('def paired'+T_.split('def paired')[1].split('for w in (4,10)')[0])
M=np.column_stack([base,E]); nn=bn+en
full,*_=fitted(M,half,1000)
S35=['leadNow','turns','ours','oursCorners','oursInReach','theirs','theirsMarkers','rerollsOurs','rerollsTheirs','oursAtEnd','oursToGoalAtEnd','goneOurs','goneTheirs','ballpos','ours_hit','theirs_goalside','loose_ourtz','prone_them','ours_noturn','ours_canmake','loose_score','ours_reach','ours_dodge','ours_near3','ours_front','loose_ourscore','loose_near','prone_us','worth_them','theirs_reach','worth_us','theirs_one','theirs_two','ours_block','theirs_hit2']
add=['ballpos','ours_hit','theirs_goalside','loose_ourtz','prone_them','ours_noturn','ours_canmake','loose_score','ours_reach','ours_dodge','ours_near3','ours_front','loose_ourscore','loose_near']
sets={"35 terms":S35,"today's 28 + 6":bn+add[:6],"today's 28 + 14":bn+add,"today's 28 + 20":bn+add+['prone_us','worth_them','worth_us','theirs_reach','ours_block','theirs_one']}
print(len(half),"rows; full set explains %.4f"%r2(full)[0])
for n,k in sets.items():
    s,*_=fitted(M[:,[nn.index(a) for a in dict.fromkeys(k)]],half,1000)
    print(f"{n:18s} explains {r2(s)[0]:.4f}; against today best of 10 %+.3f +- %.3f; against the full set best of 4 %+.3f +- %.3f, best of 10 %+.3f +- %.3f"%(paired(cut,s,10)[:2]+paired(full,s,4)[:2]+paired(full,s,10)[:2]))
