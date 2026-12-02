const W=20,H=11,CELLS=W*H,STEPS=9,NORMAL=7;
let seed=12345>>>0; const rnd=()=>{seed^=seed<<13;seed>>>=0;seed^=seed>>>17;seed^=seed<<5;seed>>>=0;return seed;};
const best=new Float64Array((STEPS+1)*CELLS), parent=new Int32Array((STEPS+1)*CELLS), occ=new Uint8Array(CELLS), tz=new Uint8Array(CELLS);
const nb=new Int32Array(CELLS*8), nbn=new Int32Array(CELLS); const DODGE=new Float64Array([5/6,4/6,3/6,2/6,1/6]);
for(let c=0;c<CELLS;c++){const x=c%W,y=(c/W)|0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=W||ny>=H)continue;nb[c*8+nbn[c]++]=ny*W+nx;}}
function run(iters){let acc=0;
  for(let it=0;it<iters;it++){
    occ.fill(0);tz.fill(0);
    for(let i=0;i<13;i++){const c=rnd()%CELLS;occ[c]=1;if(i<7){for(let j=0;j<nbn[c];j++)tz[nb[c*8+j]]++;}}
    const start=rnd()%CELLS;occ[start]=0;best.fill(-1);best[start]=1;
    for(let k=0;k<STEPS;k++){const rush=k>=NORMAL?5/6:1;const co=k*CELLS,no=(k+1)*CELLS;
      for(let c=0;c<CELLS;c++){const p=best[co+c];if(p<0)continue;const leaves=tz[c]>0;const n8=nbn[c];
        for(let j=0;j<n8;j++){const n=nb[c*8+j];if(occ[n])continue;let ch=rush;if(leaves){const z=tz[n];ch*=DODGE[z>4?4:z];}const q=p*ch;if(q>best[no+n]){best[no+n]=q;parent[no+n]=c;}}}}
    for(let c=0;c<CELLS;c++){let b=0;for(let k=1;k<=STEPS;k++){const v=best[k*CELLS+c];if(v>b+1e-9)b=v;}acc+=b;}
  }return acc;}
run(20000); const iters=Number(process.argv[2]??200000); seed=12345; const t=performance.now(); const acc=run(iters); const ms=performance.now()-t;
console.log(`JS typed arrays: ${iters} searches ${ms.toFixed(0)} ms, ${(ms*1000/iters).toFixed(2)} us each, acc=${acc.toFixed(3)}`);
