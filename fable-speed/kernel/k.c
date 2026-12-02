#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#define W 20
#define H 11
#define CELLS (W*H)
#define STEPS 9
#define NORMAL 7
static unsigned int seed=12345;
static inline unsigned int rnd(){ seed^=seed<<13; seed^=seed>>17; seed^=seed<<5; return seed; }
static double best[(STEPS+1)*CELLS]; static int parent[(STEPS+1)*CELLS];
static unsigned char occ[CELLS], tz[CELLS]; static int nb[CELLS][8], nbn[CELLS];
static const double DODGE[5]={5.0/6,4.0/6,3.0/6,2.0/6,1.0/6};
int main(int argc,char**argv){
  int iters=argc>1?atoi(argv[1]):200000;
  for(int c=0;c<CELLS;c++){int x=c%W,y=c/W;nbn[c]=0;for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;int nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=W||ny>=H)continue;nb[c][nbn[c]++]=ny*W+nx;}}
  double acc=0; struct timespec t0,t1; clock_gettime(CLOCK_MONOTONIC,&t0);
  for(int it=0;it<iters;it++){
    memset(occ,0,CELLS); memset(tz,0,CELLS);
    for(int i=0;i<13;i++){int c=rnd()%CELLS;occ[c]=1;if(i<7){for(int j=0;j<nbn[c];j++)tz[nb[c][j]]++;}}
    int start=rnd()%CELLS; occ[start]=0;
    for(int i=0;i<(STEPS+1)*CELLS;i++)best[i]=-1;
    best[start]=1;
    for(int k=0;k<STEPS;k++){
      double rush=k>=NORMAL?5.0/6:1.0; double*cur=best+k*CELLS,*nxt=best+(k+1)*CELLS; int*par=parent+(k+1)*CELLS;
      for(int c=0;c<CELLS;c++){double p=cur[c]; if(p<0)continue; int leaves=tz[c]>0;
        for(int j=0;j<nbn[c];j++){int n=nb[c][j]; if(occ[n])continue; double ch=rush; if(leaves){int z=tz[n];ch*=DODGE[z>4?4:z];} double q=p*ch; if(q>nxt[n]){nxt[n]=q;par[n]=c;}}}
    }
    for(int c=0;c<CELLS;c++){double b=0;for(int k=1;k<=STEPS;k++){double v=best[k*CELLS+c];if(v>b+1e-9)b=v;}acc+=b;}
  }
  clock_gettime(CLOCK_MONOTONIC,&t1);
  double ms=(t1.tv_sec-t0.tv_sec)*1e3+(t1.tv_nsec-t0.tv_nsec)/1e6;
  printf("C: %d searches %.0f ms, %.2f us each, acc=%.3f\n",iters,ms,ms*1000/iters,acc);
}
