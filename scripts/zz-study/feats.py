import numpy as np
S=61; G=25
# slot fields
PRES,AL,AC,MA,ST,AG,PA,AV,ACT,PRO,STU,HOLD,TZN,TZ,DB,F3,F6,FR1,NEAR,ROOT,TRAP=range(21)
SK={n:21+i for i,n in enumerate("BLOCK DODGE SURE_HANDS GUARD TACKLE MIGHTY_BLOW SURE_FEET SPRINT CATCH PASS STAND_FIRM CLAWS FRENZY WRESTLE SIDESTEP HORNS JUGGERNAUT LEAP STRIP_BALL STUNTY BIG_HAND EXTRA_ARMS BONE_HEAD REALLY_STUPID DIVING_TACKLE SHADOWING PRO FEND NO_BALL TENTACLES DAUNTLESS PREHENSILE_TAIL THICK_SKULL REGENERATION BALL_AND_CHAIN SECRET_WEAPON DISTURBING_PRESENCE ON_THE_BALL TITCHY BREAK_TACKLE".split())}
def block_ok(diff,ablock,dblock,ddodge,atackle):
    # rough chance that a block puts the defender down, from strength ratio class -2..2
    dice={-2:-3,-1:-2,0:1,1:2,2:3}
    p=np.where(ddodge&~atackle,2/6,3/6)-0; p=np.where(dblock&~ablock,p,np.where(ablock&~dblock,p+1/6,p))
    d=np.clip(diff,-2,2)
    return np.select([d==-2,d==-1,d==0,d==1,d==2],[p**3,p**2,p,1-(1-p)**2,1-(1-p)**3])
def cls(a,d):
    return np.select([a>2*d,a>d,a==d,2*a>=d],[2,1,0,-1],-2)
def build(X):
    n=len(X); g=X[:,:G].astype(np.float32); T=X[:,G:].reshape(n,2,8,S).astype(np.float32)
    o,t=T[:,0],T[:,1]; have=g[:,9]>0; they=g[:,10]>0; loose=g[:,11]>0; bal=g[:,13:15]
    W,H,half2,tu,tt,lead=g[:,15],g[:,16],g[:,17],g[:,18],g[:,19],g[:,20]-8
    far=W-1
    up=lambda a:(a[:,:,PRES]>0)&(a[:,:,ACT]>0)
    ou,tu_=up(o),up(t)
    xy=lambda a:(a[:,:,AL],a[:,:,AC])
    ox,oy=xy(o); tx,ty=xy(t)
    D=np.maximum(np.abs(ox[:,:,None]-tx[:,None,:]),np.abs(oy[:,:,None]-ty[:,None,:])) # ours x theirs
    big=99.0; Dm=np.where(ou[:,:,None]&tu_[:,None,:],D,big)
    tacks=lambda a:a[:,:,TZ]>0
    # their hits on each of ours next turn: adjacency now, plus one blitz
    def hits(a,au,atz,d,dz,Dad,present):
        # a attackers (n,8), d defenders; Dad attackers x defenders
        n8=np.zeros((n,8,8),np.float32)
        adj=(Dad<=1)
        helpers=adj.sum(1)[:,None,:]-adj   # friends of attacker next to defender
        diff=cls(a[:,:,None,ST]+helpers,np.maximum(d[:,None,:,ST],1))
        p=block_ok(diff,a[:,:,None,SK["BLOCK"]]>0,d[:,None,:,SK["BLOCK"]]>0,d[:,None,:,SK["DODGE"]]>0,a[:,:,None,SK["TACKLE"]]>0)
        reach=Dad-1<=a[:,:,None,MA]; far1=(Dad-1<=a[:,:,None,MA]+2)&~reach
        leave=np.where(a[:,:,None,TZN]>0,np.where(adj,1.0,np.clip((7-a[:,:,None,AG])/6,1/6,5/6)),1.0)
        go=np.where(adj,1.0,np.where(reach,leave,np.where(far1,leave*0.7,0)))
        ok=au[:,:,None]&(d[:,None,:,PRES]>0)&present[:,None,:]
        return np.where(ok,p,0)*adj, np.where(ok,p*go,0)
    tb,tz=hits(t,tu_,None,o,None,np.swapaxes(Dm,1,2),ou)      # theirs on ours: block now, blitz
    ob,oz=hits(o,ou,None,t,None,Dm,tu_)
    f={}
    turns=tu  # our turns left after this one
    f["turnsUs"]=tu/6; f["turnsThem"]=tt/6
    late=lambda x:x
    hold=o[:,:,HOLD]>0; thold=t[:,:,HOLD]>0
    cx=lambda a,h,c:(a[:,:,c]*h).sum(1)
    c_ma=cx(o,hold,MA); c_goal=cx(o,hold,AL); c_st=cx(o,hold,ST)
    need=np.ceil(np.maximum(0,c_goal-2)/np.maximum(1,c_ma)); need=np.where(c_goal==0,0,np.maximum(1,need))
    f["ours_canmake"]=have*(need<=tu); f["ours_spare"]=have*np.clip(tu-need,-2,3)*(need<=tu); f["ours_need"]=have*np.minimum(need,6)
    f["ours_turns"]=have*tu/6; f["ours_noturn"]=have*(tu==0)
    f["ours_goalturn"]=have*c_goal/25*tu/6
    # best hit on our carrier, count of reachers, cover
    onc=(tz*hold[:,None,:]).sum(2); s=np.sort(onc,1)
    f["ours_hit"]=have*s[:,-1]; f["ours_hit2"]=have*s[:,-2]; f["ours_reach"]=have*(onc>0).sum(1)/4
    blockc=(tb*hold[:,None,:]).sum(2).max(1); f["ours_block"]=have*blockc
    f["ours_st"]=have*(c_st-3); f["ours_ag"]=have*(cx(o,hold,AG)-3); f["ours_dodge"]=have*cx(o,hold,SK["DODGE"]); f["ours_blk"]=have*cx(o,hold,SK["BLOCK"]); f["ours_sure"]=have*cx(o,hold,SK["SURE_HANDS"]); f["ours_ma"]=have*(c_ma-6)
    d_c=np.where(ou&~hold,np.maximum(np.abs(ox-bal[:,[0]]),np.abs(oy-bal[:,[1]])),big)
    f["ours_near1"]=have*(d_c<=1).sum(1); f["ours_near3"]=have*(d_c<=3).sum(1)
    td=np.where(tu_,np.maximum(np.abs(tx-bal[:,[0]]),np.abs(ty-bal[:,[1]])),big)
    f["ours_front"]=have*((tx<bal[:,[0]])&tu_&(np.abs(ty-bal[:,[1]])<=3)).sum(1)
    # our receivers: open players who could score next turn from a pass or hand-off
    could=ou&~hold&(ox<=o[:,:,MA]+1)&(o[:,:,SK["NO_BALL"]]==0); f["ours_deep"]=have*np.minimum(2,could.sum(1)); f["ours_deepopen"]=have*np.minimum(2,(could&(o[:,:,TZN]==0)).sum(1))
    # their carrier
    t_ma=cx(t,thold,MA); t_goal=np.where(they,far-cx(t,thold,AL),0); tneed=np.where(t_goal<=0,0,np.maximum(1,np.ceil(np.maximum(0,t_goal-2)/np.maximum(1,t_ma))))
    f["theirs_canmake"]=they*(tneed<=tt); f["theirs_one"]=they*(t_goal<=t_ma); f["theirs_two"]=they*((t_goal<=t_ma+2)&(t_goal>t_ma)); f["theirs_spare"]=they*np.clip(tt-tneed,-2,3)*(tneed<=tt); f["theirs_turns"]=they*tt/6; f["theirs_need"]=they*np.minimum(tneed,6)
    onh=(oz*thold[:,None,:]).sum(2); s=np.sort(onh,1); f["theirs_hit"]=they*s[:,-1]; f["theirs_hit2"]=they*s[:,-2]; f["theirs_reach"]=they*(onh>0).sum(1)/4
    f["theirs_goalside"]=they*(((ox>bal[:,[0]])&ou).sum(1)); f["theirs_wall"]=they*(((ox>bal[:,[0]])&ou&(np.abs(oy-bal[:,[1]])<=2)).sum(1)); f["theirs_tz"]=they*(np.where(ou,np.maximum(np.abs(ox-bal[:,[0]]),np.abs(oy-bal[:,[1]])),big)<=1).sum(1)
    f["theirs_tzopen"]=they*((np.where(ou,np.maximum(np.abs(ox-bal[:,[0]]),np.abs(oy-bal[:,[1]])),big)<=1).sum(1)==0)
    tcould=tu_&~thold&(far[:,None]-tx<=t[:,:,MA]+1)&(t[:,:,SK["NO_BALL"]]==0); f["theirs_deep"]=they*np.minimum(2,tcould.sum(1))
    # loose
    od=np.where(ou&(o[:,:,SK["NO_BALL"]]==0),np.maximum(np.abs(ox-bal[:,[0]]),np.abs(oy-bal[:,[1]])),big); tdn=np.where(tu_&(t[:,:,SK["NO_BALL"]]==0),td,big)
    f["loose_their_get"]=loose*np.minimum(3,(tdn<=t[:,:,MA]).sum(1)); f["loose_can"]=loose*((tdn<=t[:,:,MA]).any(1)); f["loose_score"]=loose*((tdn+(far-bal[:,0])[:,None]<=t[:,:,MA]+2).any(1)); f["loose_ourscore"]=loose*((od+bal[:,[0]]<=o[:,:,MA]+2).any(1))*(tu>0)
    f["loose_ourtz"]=loose*np.minimum(3,(od<=1).sum(1)); f["loose_theirtz"]=loose*np.minimum(3,(tdn<=1).sum(1)); f["loose_goal"]=loose*(bal[:,0]/25-.5); f["loose_turns"]=loose*tu/6; f["loose_near"]=loose*np.clip(tdn.min(1)-od.min(1),-6,6)/6
    # hits on everybody else
    worth=lambda a:(a[:,:,ST]+a[:,:,MA]/2+a[:,:,AV]/4+a[:,:,21:].sum(2)/2)/8
    hb=tb.max(1); f["hits_on_us"]=(hb).sum(1); f["hits_worth"]=(hb*worth(o)).sum(1); f["hits_us_next"]=ob.max(1).sum(1); f["blitz_on_us"]=(tz.max(1)*worth(o)).max(1)
    f["stunned_us"]=((o[:,:,STU]>0)).sum(1); f["prone_us"]=((o[:,:,PRO]>0)).sum(1); f["stunned_them"]=((t[:,:,STU]>0)).sum(1); f["prone_them"]=((t[:,:,PRO]>0)).sum(1)
    f["worth_us"]=(worth(o)*ou).sum(1); f["worth_them"]=(worth(t)*tu_).sum(1)
    f["marked_us"]=((o[:,:,TZN]>0)&ou).sum(1); f["marked_them"]=((t[:,:,TZN]>0)&tu_).sum(1)
    f["ahead_us"]=((ox<W[:,None]/2)&ou).sum(1); f["back_us"]=((ox>=W[:,None]*.7)&ou).sum(1)
    f["ballpos"]=(have*c_goal+they*(far-0*far-cx(t,thold,AL)*0)-0)*0+np.where(have|they|loose,bal[:,0]/25,0)
    names=list(f); return names,np.column_stack([np.asarray(f[k],np.float32) for k in names])
