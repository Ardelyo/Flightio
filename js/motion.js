// Render between the last two solver ticks without passing interpolated
// coordinates back into physics. Reuse buffers across frames.
export class Motion {
  remember(a){
    this.before ??= new Float64Array(a.nodes.length*2);
    this.current ??= new Float64Array(this.before.length);
    this.breaks=a.stats.breaks; this.main=a.mainComp;
    this.x=a.cx;this.y=a.cy;
    for(const n of a.nodes){
      this.before[2*n.id]=n.x;
      this.before[2*n.id+1]=n.y;
    }
  }
  render(a,alpha,draw){
    if(this.breaks!==a.stats.breaks || this.main!==a.mainComp || alpha>=1) return draw();
    const x=a.cx,y=a.cy,k=1-alpha;
    a.cx+=(this.x-x)*k; a.cy+=(this.y-y)*k;
    for(const n of a.nodes){
      const i=2*n.id;
      this.current[i]=n.x; this.current[i+1]=n.y;
      n.x+=(this.before[i]-n.x)*k; n.y+=(this.before[i+1]-n.y)*k;
    }
    try {draw();}
    finally {
      a.cx=x;a.cy=y;
      for(const n of a.nodes){n.x=this.current[2*n.id];n.y=this.current[2*n.id+1];}
    }
  }
}
