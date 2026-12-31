// Alle Shader. Schalter je Qualitätsstufe (siehe quality.js):
// DIRECT = ohne Nachbearbeitung direkt auf den Bildschirm, SH = Schattenproben (0 = nur Ball), NL = Zahl der Lampen, HQ = 0..3
const glsl = String.raw;

export const COMMON = glsl`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
layout(std140) uniform F {
  mat4 VP, SM;
  vec4 cam, sun, sunC, amb, gnd, zen, hzS, hzA, ball, ph[2], cr, cu, cf, misc, lampC, lp[6];
};
float ss(float a,float b,float x){ x=clamp((x-a)/(b-a),0.,1.); return x*x*(3.-2.*x); } // wie smoothstep, aber auch fallend erlaubt
// Hangformel, Zwilling von terrain.js
float ctr(float d){ return 12.*sin(.011*d+ph[0].x)+6.*sin(.023*d+ph[0].y); }
float hgt(float x,float d){
  float u=x-ctr(d), t=max(abs(u)-9.,0.);
  float b=.2+.8*(.5+.5*sin(.006*d+ph[1].y+(u>0.?2.4:0.))), e=min(t*.1,1.);
  return -.18*d-cf.w+1.6*sin(.05*d+ph[0].z)+2.5*sin(.021*d+ph[0].w)
    +.16*sin(.31*d+ph[1].x+x*.2)*sin(x*.37)
    +t*t/(t+14.)*b*.95
    +e*(1.6*sin(.083*d+ph[1].z+x*.06)*sin(x*.11)+.6*sin(.19*d+ph[1].w-x*.23));
}
`;

export const FCOMMON = COMMON + glsl`
uniform sampler2D tN; uniform sampler2DShadow tS; uniform sampler2D tT;
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
vec3 tone(vec3 c){ c*=hzS.w; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
vec3 fin(vec3 c){
#ifdef DIRECT
  return tone(c)+(h12(gl_FragCoord.xy)-.5)/200.;
#else
  return min(c,vec3(60.));
#endif
}
vec3 fogc(vec3 d){ float s=max(dot(d,sun.xyz),0.); s*=s; return mix(hzA.rgb,hzS.rgb,s*s*.55+s*.3+.05); }
vec3 fog(vec3 c,vec3 P){ vec3 v=P-cam.xyz; float d=length(v); float f=1.-exp(-pow(d*hzA.w,1.6)); return mix(c,fogc(v/d),f); }
vec3 skyBase(vec3 d){
  float y=max(d.y,0.), s=max(dot(d,sun.xyz),0.);
  vec3 c=mix(fogc(d),zen.rgb,1.-exp(-y*4.2));
  c+=sunC.rgb*(pow(s,12.)*.05+pow(s,90.)*.12+pow(s,900.)*.5)*misc.y;
  return c;
}
float ballShade(vec3 P){ vec3 v=ball.xyz-P; float b=dot(v,sun.xyz); return b<0.?1.:ss(.75,1.25,length(v-sun.xyz*b)/ball.w); }
float shade(vec3 P,vec3 N){
#if SH==0
  return mix(1.,ballShade(P),sunC.w);
#else
  vec3 p=(SM*vec4(P+N*.09,1.)).xyz*.5+.5;
  vec2 e=abs(p.xy-.5); float edge=ss(.42,.49,max(e.x,e.y));
  if(edge>=1.||p.z>1.) return 1.;
  float s;
#if SH==1
  s=texture(tS,p);
#else
  vec2 t=1./vec2(textureSize(tS,0)); s=0.;
  #if SH==2
  s=(texture(tS,p+vec3(t.x*.7,t.y*.3,0))+texture(tS,p+vec3(-t.x*.3,t.y*.7,0))+texture(tS,p+vec3(-t.x*.7,-t.y*.3,0))+texture(tS,p+vec3(t.x*.3,-t.y*.7,0)))*.25;
  #else
  float a=h12(gl_FragCoord.xy)*6.283; mat2 m=mat2(cos(a),sin(a),-sin(a),cos(a))*1.9;
  for(int i=0;i<9;i++){ float r=sqrt((float(i)+.5)/9.), g=float(i)*2.4; s+=texture(tS,p+vec3(m*vec2(cos(g),sin(g))*r*t,0)); }
  s/=9.;
  #endif
#endif
  return mix(s,1.,edge);
#endif
}
vec3 lamps(vec3 P,vec3 N){
  vec3 c=vec3(0);
#if NL>0
  for(int i=0;i<NL;i++){ vec3 v=lp[i].xyz-P; float d2=dot(v,v), R=lp[i].w; if(d2<R*R){ float w=1.-d2/(R*R); c+=w*w/(1.+d2*.12)*(max(dot(N,v)/sqrt(d2),0.)*.75+.25); } }
#endif
  return c*lampC.rgb*amb.w;
}
// weicher Kontaktschatten unter dem Ball
float ballAO(vec3 P,vec3 N){ vec3 v=ball.xyz-P; float d2=dot(v,v), r2=ball.w*ball.w; return 1.-clamp(r2/d2*max(dot(N,v)/sqrt(d2)+.25,0.),0.,.85); }
vec3 snowLit(vec3 P,vec3 N,vec3 V,float sh,float ao,vec3 alb){
  float nl=dot(N,sun.xyz), w=max((nl+.18)/1.18,0.);
  vec3 a=mix(gnd.rgb,amb.rgb,N.y*.5+.5);
  float back=pow(max(dot(-V,sun.xyz),0.),3.)*.22;                 // Licht, das durch die Kristalle nach vorn streut
  return alb*((sunC.rgb*(w*mix(vec3(.55,.75,1.)*.25,vec3(1),ss(0.,.35,w))+back*w)*sh)+a*ao+lamps(P,N));
}
float glint(vec3 p,vec3 N,vec3 V,float dist,float scale){
  vec3 q=p*scale, c=floor(q), h=h33(c);
  float k=ss(.42,.1,length(fract(q)-.5-(h-.5)*.4));
  vec3 n=normalize(N+(h-.5)*1.5), H=normalize(sun.xyz+V);
  return k*pow(max(dot(n,H),0.),160.)*step(.45,h.x);
}
`;

// ---------- Schneefläche ----------
export const terrainVS = COMMON + glsl`
in vec2 a; out vec3 vP; out vec3 vN; out float vU;
void main(){
  float d=a.y, x=ctr(d)+a.x, y=hgt(x,d); const float e=.4;
  vN=vec3(hgt(x-e,d)-hgt(x+e,d),2.*e,hgt(x,d+e)-hgt(x,d-e));
  vP=vec3(x,y,-d); vU=a.x; gl_Position=VP*vec4(vP,1.);
}`;
// Aufgelegte Flecken: 0 = Tiefschneehaufen, 1 = Eis
export const patchVS = COMMON + glsl`
in vec2 a; in vec4 iA; in vec4 iB; out vec3 vP; out vec3 vN; out float vU; out vec4 vQ;
float H(vec2 q){
  float x=iA.x+q.x*iA.z, d=iA.y+q.y*iA.w, h=hgt(x,d);
  if(iB.x<.5){ float r=dot(q,q), m=max(1.-r,0.); h+=iB.y*m*m*(1.+.25*sin(q.x*7.+iB.z)*sin(q.y*6.-iB.z)); }
  return h+.015;
}
void main(){
  vec2 e=vec2(.06,0); vec3 p=vec3(iA.x+a.x*iA.z,H(a),-(iA.y+a.y*iA.w));
  vN=vec3((H(a-e.xy)-H(a+e.xy))/iA.z,.12,(H(a+e.yx)-H(a-e.yx))/iA.w);
  vP=p; vU=p.x-ctr(-p.z); vQ=vec4(a,iB.x,iB.z); gl_Position=VP*vec4(p,1.);
}`;
export const snowFS = FCOMMON + glsl`
in vec3 vP; in vec3 vN; in float vU; out vec4 o;
#ifdef PATCH
in vec4 vQ;
#endif
void main(){
  vec3 P=vP, N=normalize(vN), V=cam.xyz-P; float dist=length(V); V/=dist;
  float s=sun.w-P.z; vec2 w=vec2(P.x,s);
  float near=exp(-dist*.035), au=abs(vU);
  vec4 n1=texture(tN,w*.0625), n2=texture(tN,w*.25+.37);
  float al=1., powder=ss(6.2,8.8,au+(n1.b-.5)*2.5);
#ifdef PATCH
  float r=length(vQ.xy);
  if(vQ.z>.5){
    // Eis: dunkle Tiefe, Risse, Himmelsspiegelung
    float edge=1.-ss(.72,.92,r+(n2.b-.5)*.35); if(edge<.01) discard;
    vec3 nn=normalize(N+vec3(n1.r-.5,0,n1.g-.5)*.12);
    vec3 R=reflect(-V,nn); R.y=abs(R.y);
    float fr=.04+.96*pow(clamp(1.-dot(nn,V),0.,1.),5.);
    vec2 q=w*.3515625-V.xz/max(V.y,.2)*.12; float cr1=abs(texture(tN,q*.5).b-.5), cr2=abs(texture(tN,w*.2099609375+.6).b-.5);
    float crack=ss(.035,.0,cr1)*.5+ss(.02,.0,cr2)*.6;
    float sh=shade(P,N);
    vec3 deep=mix(vec3(.03,.13,.2),vec3(.16,.4,.52),n1.b);
    vec3 c=deep*(amb.rgb*1.1+sunC.rgb*max(dot(N,sun.xyz)+.1,0.)*sh*.8+lamps(P,nn))+crack*(amb.rgb+sunC.rgb*sh*.3)*.5;
    c=mix(c,skyBase(R),clamp(fr*1.1+.06,0.,1.));
    c+=sunC.rgb*pow(max(dot(R,sun.xyz),0.),220.)*4.*sh+lamps(P,nn)*fr;
    c*=ballAO(P,N);
    float fro=ss(.35,.8,r+(n2.b-.5)*.6);
    c=mix(c,snowLit(P,N,V,sh,1.,vec3(.86,.91,.97)),fro*.55);
    o=vec4(fin(fog(c,P)),edge); return;
  }
  al=1.-ss(.6,.98,r); powder=1.;
#endif
  // Relief: Pulver neben der Bahn, Raupenrillen auf der Bahn
  vec2 g=(n1.rg-.5)*mix(.12,.75,powder)+(n2.rg-.5)*mix(.14,.5,powder)*near;
#if HQ>0
  vec4 n3=texture(tN,w*1.5); g+=(n3.rg-.5)*.38*exp(-dist*.1);
  float rib=(1.-powder)*exp(-dist*.09)*ss(.25,.5,n1.b+.12);
  g.x+=cos(vU*41.)*.34*rib;
#endif
  float tr=0., ao=1.;
#ifndef PATCH
  if(-P.z<0.6){
    vec4 t=texture(tT,vec2(s/128.,.5)); float q=(vU-t.r)/max(t.g,.05), aq=abs(q);
    tr=t.b*(1.-ss(.9,1.1,aq))*ss(.6,-.2,-P.z);
    float berm=t.b*ss(1.,1.15,aq)*(1.-ss(1.2,1.7,aq))*step(-P.z,0.);
    g*=1.-tr*.55; g.x+=-q*tr*.75-sign(q)*berm*.7*(aq>1.3?-1.:1.);
    g+=(n2.gr-.5)*tr*.5; ao-=tr*.2*(1.-q*q*.4);
  }
#endif
  N=normalize(N+vec3(g.x,0,g.y));
  float sh=shade(P,normalize(vN));
  ao*=ballAO(P,N)*(.82+.36*n1.b*mix(.6,1.,powder));
  vec3 alb=mix(vec3(.87,.92,.98),vec3(.93,.955,.985),powder)*(1.-.05*n2.b);
  vec3 c=snowLit(P,N,V,sh,ao,alb);
#if HQ>1
  float f=exp(-dist*.13); if(f>.03){ vec3 gp=vec3(P.x,.013,s); c+=sunC.rgb*sh*(glint(gp,N,V,dist,26.)*9.+glint(gp+7.,N,V,dist,61.)*6.)*f; }
#elif HQ>0
  float gl=texture(tN,w*2.).a; c+=sunC.rgb*sh*ss(.93,1.,gl)*pow(max(dot(-V,sun.xyz)*.5+.5,0.),4.)*exp(-dist*.18)*.9;
#endif
  o=vec4(fin(fog(c,P)),al);
}`;

// ---------- Gegenstände (instanziert) ----------
const OBJ_IN = glsl`
in vec3 a; in vec4 aN; in vec4 aC; in vec4 aE; in vec3 iP; in vec3 iS; in vec4 iQ; in vec4 iT;
uniform vec4 uM; // Drehpunkt Beine, Drehpunkt Arme, Ausschlag, Wiegen im Wind
vec3 rot(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void bend(inout vec3 p,inout vec3 n){
  float k=floor(aN.w+.5); // Körperteil: 1/2 Beine gegengleich, 3/4 Arme gegengleich
  if(k>.5&&k<5.){ float g=mod(k,2.)<.5?-1.:1., t=g*sin(iT.w)*uM.z, y=k>2.5?uM.y:uM.x; if(k>2.5)t=-t;
    float c=cos(t),s=sin(t); p.y-=y; p.yz=mat2(c,s,-s,c)*p.yz; p.y+=y; n.yz=mat2(c,s,-s,c)*n.yz; }
  if(uM.w>0.){ float t=cam.w*1.3+iP.x*.3+iT.w; p.x+=sin(t)*p.y*p.y*uM.w; p.z+=cos(t*.8)*p.y*p.y*uM.w*.6; }
}`;
export const objVS = COMMON + OBJ_IN + glsl`
out vec3 vP; out vec3 vN; out vec3 vO; out vec4 vC; out vec4 vE; out vec3 vT;
void main(){
  vec3 p=a, n=aN.xyz; bend(p,n); vO=a*iS; p=rot(iQ,p*iS)+iP; vN=rot(iQ,n/iS); vP=p; vC=aC; vE=aE; vT=iT.rgb;
  gl_Position=VP*vec4(p,1.);
}`;
export const depthVS = COMMON + OBJ_IN + glsl`void main(){ vec3 p=a, n=aN.xyz; bend(p,n); gl_Position=SM*vec4(rot(iQ,p*iS)+iP,1.); }`;
export const depthFS = `precision mediump float; void main(){}`;
export const objFS = FCOMMON + glsl`
in vec3 vP; in vec3 vN; in vec3 vO; in vec4 vC; in vec4 vE; in vec3 vT; out vec4 o;
void main(){
  vec3 N=normalize(vN), V=cam.xyz-vP; float dist=length(V); V/=dist;
  vec4 n=texture(tN,vO.xz*.71+vO.y*vec2(.43,.57));
  vec3 alb=vC.rgb*vC.rgb; alb=mix(alb,alb*vT*vT,step(.5,vE.b));
#if HQ>0
  float wood=vE.g; if(wood>0.){ float l=fract(vO.y*3.6), gr=texture(tN,vec2((vO.x+vO.z)*.05,vO.y*1.7)).b; alb*=mix(1.,(.55+gr*.9)*ss(0.,.13,l)*(1.-.35*ss(.75,1.,l)),wood); N.y+=(.5-l)*.5*wood*exp(-dist*.05); N=normalize(N); }
  N=normalize(N+(n.rgr-.5)*.35*(1.-wood*.6)*exp(-dist*.03));
#endif
  float sn=vC.a>.99?ss(-.1,.3,N.y+(n.b-.5)*.3):ss(.3,.6,N.y-(1.-vC.a)*.62+(n.b-.5)*.8)*step(.01,vC.a);
  float sh=shade(vP,normalize(vN));
  float nl=dot(N,sun.xyz), ao=vC.a>0.?mix(.55,1.,ss(-.6,.5,N.y)):1.;
  vec3 A=mix(gnd.rgb,amb.rgb,N.y*.5+.5)*ao, L=lamps(vP,N);
  vec3 H=normalize(V+sun.xyz);
  vec3 c=alb*(sunC.rgb*sh*max((nl+.12)/1.12,0.)+A+L)+sunC.rgb*sh*step(0.,nl)*pow(max(dot(N,H),0.),40.)*.09;
  c+=alb*sunC.rgb*vE.a*sh*pow(max(dot(-V,sun.xyz),0.),4.)*1.3;                  // durchscheinende Nadeln
  if(sn>.003) c=mix(c,snowLit(vP,N,V,sh,ao,vec3(.92,.95,.985)),sn);
  float rim=pow(clamp(1.-dot(N,V),0.,1.),3.); c+=rim*(amb.rgb*.12+hzS.rgb*.06);
  c+=vE.r*vC.rgb*vC.rgb*lampC.rgb*(.35+amb.w)*2.2*(1.-sn);
  o=vec4(fin(fog(c,vP)),1.);
}`;

// ---------- Schneeball ----------
const BALL_IN = glsl`
in vec3 a; uniform vec4 uQ; uniform vec4 uL; // Drehung; uL = Verformung
vec3 rot(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
float bump(vec3 p){ return .035*sin(p.x*5.1+p.y*3.)*sin(p.y*4.7-p.z*2.)+.025*sin(p.z*7.3+p.x*4.)*sin(p.x*6.1-p.y*5.)+.012*sin(p.x*13.+p.z*9.)*sin(p.y*12.-p.x*7.); }
vec3 place(){ vec3 p=rot(uQ,a*(1.+bump(a)))*ball.w; p.y*=uL.x; p.xz*=uL.y; return p+ball.xyz; }`;
export const ballVS = COMMON + BALL_IN + glsl`out vec3 vP; out vec3 vA; void main(){ vP=place(); vA=a; gl_Position=VP*vec4(vP,1.); }`;
export const ballDepthVS = COMMON + BALL_IN + glsl`void main(){ gl_Position=SM*vec4(place(),1.); }`;
export const ballFS = FCOMMON + glsl`
in vec3 vP; in vec3 vA; uniform vec4 uQ; out vec4 o;
vec3 rot(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
vec4 tri(vec3 p,vec3 w){ return texture(tN,p.yz)*w.x+texture(tN,p.zx)*w.y+texture(tN,p.xy)*w.z; }
void main(){
  vec3 A=normalize(vA), w=pow(abs(A),vec3(4.)); w/=w.x+w.y+w.z;
  float k=.16+.12*ball.w; vec4 a=tri(A*k,w), b=tri(A*k*3.7+.3,w);
  vec3 g=vec3(a.r-.5,a.g-.5,a.b-.5)*1.1+vec3(b.g-.5,b.b-.5,b.r-.5)*.7;
  vec3 N=normalize(rot(uQ,normalize(A+g*.75))), G=normalize(vP-ball.xyz), V=cam.xyz-vP; float dist=length(V); V/=dist;
  float sh=1.;
#if SH>0
  sh=shade(vP+G*.12*ball.w,G);
#endif
  float ao=mix(.42,1.,ss(-1.,.35,G.y))*(.72+.5*b.b)*(.85+.3*a.b);
  vec3 alb=vec3(.93,.955,.985)*mix(.88,1.,ss(.32,.5,b.b));
  float dirt=ss(.71,.76,b.r*.6+a.g*.4); alb=mix(alb,vec3(.16,.12,.08),dirt*.75);
  vec3 c=snowLit(vP,N,V,sh,ao,alb);
  float rim=pow(clamp(1.-dot(G,V),0.,1.),3.); c+=rim*(sunC.rgb*max(dot(-V,sun.xyz)+.3,0.)*.35*sh+amb.rgb*.12);
#if HQ>1
  c+=sunC.rgb*sh*glint(A*ball.w+3.,G,V,dist,34.)*8.*exp(-dist*.08);
#endif
  o=vec4(fin(fog(c,vP)),1.);
}`;

// ---------- Berge am Horizont ----------
export const mountVS = COMMON + glsl`
in vec3 a; in vec3 aN; uniform vec2 uR; out vec3 vW; out vec3 vN; out vec3 vL; out float vD;
void main(){
  mat2 m=mat2(uR.x,uR.y,-uR.y,uR.x); vec3 p=a; p.xz=m*p.xz; vec3 n=aN; n.xz=m*n.xz; vW=p; vN=n; vL=a; vD=length(a.xz)/10.;
  gl_Position=VP*vec4(cam.xyz+p*90.,1.); gl_Position.z=gl_Position.w*(.9994+.0005*vD);
}`;
export const mountFS = FCOMMON + glsl`
in vec3 vW; in vec3 vN; in vec3 vL; in float vD; out vec4 o;
void main(){
  vec3 d=normalize(vW), N=normalize(vN);
  vec4 a=texture(tN,vL.xz*.55+vL.y*.3), b=texture(tN,vec2(vL.x+vL.z,vL.y*1.3)*1.7);
  N=normalize(N+vec3(a.r-.5,(b.b-.5)*.3,a.g-.5)*1.15+vec3(b.r-.5,0,b.g-.5)*.8);
  vec4 e=texture(tN,vL.xz*3.1+vL.y); float snow=ss(.40,.56,normalize(vN).y+(a.b-.5)*.22+(b.b-.5)*.34+(e.b-.5)*.3+vL.y*.05);
  float nl=dot(N,sun.xyz), lit=ss(-.05,.5,nl)*max(nl+.1,0.);
  vec3 alb=mix(vec3(.05,.058,.08),vec3(.9,.93,.98),snow);
  vec3 c=alb*(sunC.rgb*lit*1.15+mix(gnd.rgb,amb.rgb,N.y*.5+.5)*.9);
  vec3 f=mix(fogc(d),hzA.rgb,.45);
  float mist=exp(-max(vL.y+.75,0.)*1.9), air=.1+.3*vD;
  c=mix(c,f,clamp(max(mist*1.15,air),0.,1.));
  o=vec4(fin(c),1.);
}`;

// ---------- Himmel ----------
export const skyVS = COMMON + glsl`out vec3 vD; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.; vD=cf.xyz+cr.xyz*p.x*cr.w+cu.xyz*p.y*cu.w; gl_Position=vec4(p,.99995,1.); }`;
export const skyFS = FCOMMON + glsl`
in vec3 vD; out vec4 o;
void main(){
  vec3 d=normalize(vD); vec3 c=skyBase(d); float y=max(d.y,0.), t=cam.w;
  float sd=dot(d,sun.xyz); c+=sunC.rgb*ss(.99955,.99975,sd)*misc.y*misc.y*22.;
  if(gnd.w>.01){
    vec3 q=d*150., i=floor(q), h=h33(i); float k=length(fract(q)-.5-(h-.5)*.6);
    c+=gnd.w*ss(.13,.0,k)*step(.82,h.z)*(.65+.35*sin(t*(1.+h.x*3.)+h.y*40.))*ss(.02,.3,y)*vec3(.8+.4*h.x,.95,1.25-.3*h.x)*1.6;
#if HQ>0
    vec2 m=vec2(dot(d,normalize(vec3(.8,.0,-.6))),d.y); float bq=(d.y*.8-d.x*.55-.32)*3.2, band=exp(-bq*bq); c+=gnd.w*band*pow(texture(tN,d.xy*.6).b,2.)*vec3(.09,.1,.16)*.8*ss(0.,.3,y);
#endif
  }
#if HQ>0
  vec2 cp=d.xz/(d.y+.16); float n=texture(tN,cp*.055+vec2(t*.0006,0)).b*.6+texture(tN,cp*vec2(.11,.23)+.4).b*.4;
  float cl=ss(.5,.78,n)*ss(.0,.16,d.y)*misc.z;
  vec3 cc=mix(amb.rgb*.7+zen.rgb*.5,sunC.rgb*(.22+.5*pow(max(sd,0.),6.))+hzS.rgb*.55,.62);
  c=mix(c,cc,cl*.72);
  if(zen.w>.01&&d.y>.02){
  #if HQ>2
    const int M=18;
  #else
    const int M=11;
  #endif
    vec3 au=vec3(0); float j=h12(gl_FragCoord.xy);
    for(int k=0;k<M;k++){ float f=(float(k)+j)/float(M), hh=.55+f*.9; vec2 p=d.xz/(d.y+.06)*hh;
      float w=texture(tN,p*vec2(.05,.035)+vec2(t*.004,t*.002)).b, v=texture(tN,p*vec2(.33,.05)+vec2(t*.01,w*.4)).b;
      float s=ss(.1,.0,abs(w-.5))*(.35+v*1.1); au+=s*exp(-f*2.4)*mix(vec3(.08,1.,.42),vec3(.55,.15,.95),ss(.15,.9,f)); }
    c+=au/float(M)*3.2*zen.w*ss(.02,.22,d.y);
  }
#endif
  o=vec4(fin(c),1.);
}`;

// ---------- Pulverschnee, Rauch, Lichthöfe ----------
export const partVS = COMMON + glsl`
in vec4 iA; in vec4 iB; out vec2 vC; out vec4 vK; out vec3 vP;
void main(){ vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vC=p; vK=iB; vP=iA.xyz; if(iB.y<2.5) vK.x*=ss(1.2,5.,length(iA.xyz-cam.xyz));
  float c=cos(iB.w),s=sin(iB.w); vec2 q=mat2(c,s,-s,c)*p*iA.w; vec3 P=iA.xyz+cr.xyz*q.x+cu.xyz*q.y; gl_Position=VP*vec4(P,1.);
  vec4 n=VP*vec4(P+normalize(cam.xyz-P)*iA.w*1.4,1.); if(iB.y<2.5&&n.w>.4) gl_Position.z=n.z/n.w*gl_Position.w; }`;
export const partFS = FCOMMON + glsl`
in vec2 vC; in vec4 vK; in vec3 vP; out vec4 o; // vK: Deckkraft, Art (0 Schnee, 1 Rauch, 2 Nadeln, 3 Lichthof), Rand
void main(){
  float r=dot(vC,vC); if(r>1.) discard; float a=(1.-r); 
  if(vK.y>2.5){ a=a*a*a*a*.3+ss(.03,.0,r)*.4; vec3 c=lampC.rgb*a*vK.x*amb.w; o=vec4(fin(c)*
#ifdef DIRECT
  a
#else
  1.
#endif
  ,0.); return; }
  vec3 V=normalize(vP-cam.xyz); float f=max(dot(V,sun.xyz),0.);
  float n=texture(tN,vC*.13+vK.w).b; a*=vK.x*ss(.1,.9,a+(n-.5)*1.7);
  vec3 c=vK.y>1.5?vec3(.02,.035,.02):vec3(.9,.94,1.)*(amb.rgb*.85+sunC.rgb*(.34+f*f*f*1.1)+lamps(vP,vec3(0,1,0))*.6)*(vK.y>.5?.55:1.);
  c=fin(fog(c,vP)); o=vec4(c*a,a);
}`;
export const flakeVS = COMMON + glsl`
in vec4 a; uniform vec4 uW; out float vA; // uW: Verschiebung, Pixelhöhe
void main(){ vec3 B=vec3(34.,20.,44.); vec3 p=mod(a.xyz*B+uW.xyz+vec3(sin(cam.w+a.w*50.),0,cos(cam.w*.8+a.w*31.))*.35-cam.xyz,B)-B*.5; p.z-=12.; p+=cam.xyz;
  gl_Position=VP*vec4(p,1.); float s=uW.w*(.012+.018*a.w)/gl_Position.w; gl_PointSize=clamp(s,1.,28.); vA=min(s,1.)*ss(38.,16.,gl_Position.w)*ss(.8,3.,gl_Position.w); }`;
export const flakeFS = FCOMMON + glsl`in float vA; out vec4 o; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=vA*ss(1.,.2,r)*.75; o=vec4(fin(amb.rgb*1.1+sunC.rgb*.35)*a,a); }`;

// ---------- Nachbearbeitung ----------
export const fsVS = glsl`out vec2 v; void main(){ v=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(v*2.-1.,0,1); }`;
export const downFS = glsl`precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform vec4 u; // u: Texel, erste Stufe
void main(){ vec2 e=u.xy; vec3 c=texture(t,v).rgb*4.; c+=texture(t,v+e).rgb+texture(t,v-e).rgb+texture(t,v+vec2(e.x,-e.y)).rgb+texture(t,v+vec2(-e.x,e.y)).rgb; c/=8.;
  if(u.z>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(u.z*.7,u.z*2.2,l); c=min(c,vec3(12.)); } o=vec4(c,1.); }`;
export const upFS = glsl`precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform vec4 u;
void main(){ vec2 e=u.xy; vec3 c=(texture(t,v+vec2(e.x,0)).rgb+texture(t,v-vec2(e.x,0)).rgb+texture(t,v+vec2(0,e.y)).rgb+texture(t,v-vec2(0,e.y)).rgb)*2.+texture(t,v+e*.5).rgb+texture(t,v-e*.5).rgb+texture(t,v+vec2(e.x,-e.y)*.5).rgb+texture(t,v+vec2(-e.x,e.y)*.5).rgb; o=vec4(c/12.*u.z,1.); }`;
export const rayFS = glsl`precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform vec4 u; // u: Sonnenort, Stärke
void main(){ vec2 d=(u.xy-v)/28.*.9; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5); vec2 p=v+d*j; vec3 c=vec3(0); float w=1.; for(int i=0;i<28;i++){ c+=min(texture(t,p).rgb,vec3(3.))*w; w*=.95; p+=d; } o=vec4(c/28.*u.z,1.); }`;
export const postFS = FCOMMON + glsl`in vec2 v; out vec4 o; uniform sampler2D t; uniform sampler2D tB; uniform sampler2D tR; uniform vec4 u; // u: Glühen, Strahlen, Tempo, Treffer
void main(){
  vec2 q=v-.5; float r2=dot(q,q); vec3 c=texture(t,v).rgb;
#if HQ>2
  vec2 e=q*r2*(.006+u.w*.05); c.r=texture(t,v-e).r; c.b=texture(t,v+e).b;
#endif
  c+=texture(tB,v).rgb*u.x;
#if HQ>2
  c+=texture(tR,v).rgb*u.y;
#endif
  c*=1.-r2*.62;
  c=tone(c); c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,1.07);
  o=vec4(c+(h12(gl_FragCoord.xy+fract(cam.w)*61.)-.5)/150.,1.);
}`;

// Rauschtextur, einmal beim Start auf der Grafikkarte gerechnet: RG = Neigung, B = Höhe, A = Funkeln. Kachelt.
export const noiseFS = glsl`precision highp float; precision highp int; in vec2 v; out vec4 o;
float h(ivec2 p,int f,int k){ p=((p%f)+f)%f; uint n=uint(p.x)*1597334677u^uint(p.y)*3812015801u^uint(k)*2798796415u; n=(n^(n>>15u))*2246822519u; n^=n>>13u; return float(n&65535u)/65535.; }
float H(vec2 p){ float s=0.,a=.5; int f=4; for(int k=0;k<6;k++){ vec2 q=p*float(f); ivec2 i=ivec2(floor(q)); vec2 t=fract(q); t=t*t*(3.-2.*t);
  s+=a*mix(mix(h(i,f,k),h(i+ivec2(1,0),f,k),t.x),mix(h(i+ivec2(0,1),f,k),h(i+ivec2(1,1),f,k),t.x),t.y); a*=.52; f*=2; } return s; }
void main(){ float e=1./256.; vec2 g=vec2(H(v-vec2(e,0))-H(v+vec2(e,0)),H(v-vec2(0,e))-H(v+vec2(0,e))); o=vec4(g*3.5+.5,clamp((H(v)-.5)*1.45+.5,0.,1.),h(ivec2(v*256.),256,9)); }`;
