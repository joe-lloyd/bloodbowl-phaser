import numpy as np, math
from math import erf, sqrt
Phi=lambda z: 0.5*(1+erf(z/sqrt(2)))
rng=np.random.default_rng(1)
N=39; se_full=0.89            # pooled points-share se of a full Hard lab (tg7e: +-1.75 at 95%)
sd_pair=se_full*math.sqrt(N)  # sd of one pair-slot (4 game types pooled)
looks=[10,15,20,25,30,35,39]
def run(theta, hi, lo, sims=20000):
    x=rng.normal(theta, sd_pair, size=(sims,N))
    cs=np.cumsum(x,axis=1)
    final=cs[:,-1]/N
    used=np.full(sims,N); dec=final>=0
    done=np.zeros(sims,bool)
    for n in looks[:-1]:
        m=cs[:,n-1]/n
        t=n/N
        pp=np.array([Phi(v/(se_full*math.sqrt((1-t)/t))) for v in m])
        stop=(~done)&((pp>hi)|(pp<lo))
        used[stop]=n; dec[stop]=pp[stop]>0.5; done|=stop
    return used.mean()/N, (dec!=(final>=0)).mean(), dec.mean(), (final>=0).mean()
print('current staged rule: stop at 10 pairs if estimate < -1.0, else run all 39')
for theta in [-2,-1,-0.5,0,0.5,1,2]:
    x=rng.normal(theta, sd_pair, size=(20000,N)); m10=x[:,:10].mean(axis=1); stop=m10<-1.0
    print(f"  true {theta:+.1f}: games used {np.where(stop,10,39).mean()/39:.2f}, ships {((~stop)&(x.mean(axis=1)>=0)).mean():.2f}")
for hi,lo in [(0.95,0.05),(0.975,0.10),(0.99,0.10)]:
    print(f'predictive-sign rule: stop when P(final >= 0) > {hi} or < {lo}; looks at {looks}')
    for theta in [-2,-1,-0.5,0,0.5,1,2]:
        u,flip,ship,shipfull=run(theta,hi,lo)
        print(f"  true {theta:+.1f}: games used {u:.2f}, decision differs from full run {flip:.3f}, ships {ship:.2f} (full run {shipfull:.2f})")
