// Ortak GLSL. Işık: masa üstü lambanın panelleri alan ışığı olarak örneklenir,
// top gölgeleri küre kapağı örtüşmesiyle analitik hesaplanır (gölge haritası yok),
// parlak yüzeylerin yansımaları toplara, ıstakaya, çuhaya, ahşaba ve lambaya ışın izler.
export const NB = 23, NL = 8;

export const VERT = /* glsl */`
out vec3 vP; out vec3 vN; out vec2 vUv; out vec3 vO; out vec3 vON;
#ifdef INST
in float iid; flat out int vId;
uniform vec4 uBall[${NB}]; uniform float uR;
#endif
#ifdef VCOL
in vec3 color; out vec3 vC;
#endif
void main(){
  vUv = uv; vO = position; vON = normal;
#ifdef VCOL
  vC = color;
#endif
#ifdef INST
  vId = int(iid + .5);
  vec4 b = uBall[vId];
  vec3 p = b.xyz + position * uR * b.w;
  vP = p; vN = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
#else
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz; vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
#endif
}`;

export const COMMON = /* glsl */`
#define NB ${NB}
#define NL ${NL}
#define PI 3.14159265
precision highp float; precision highp int; precision highp sampler2D;
in vec3 vP; in vec3 vN; in vec2 vUv; in vec3 vO; in vec3 vON;
layout(location=0) out vec4 oC;
uniform vec4 uBall[NB]; uniform vec4 uBallQ[NB]; uniform vec4 uBallC[NB]; uniform vec4 uBallM[NB];
uniform int uBallN; uniform float uR;
uniform vec3 uLP[NL]; uniform int uLN; uniform vec2 uLHalf; uniform vec3 uLCol; uniform float uLampOn;
uniform vec4 uPanel[3]; uniform int uPanelN; uniform float uLampY; uniform vec4 uHousing;
uniform vec3 uCueA, uCueB; uniform float uCueOn;
uniform samplerCube uEnv; uniform float uEnvI; uniform float uSpecBoost;
uniform vec4 uTable; uniform float uRailTop; uniform vec4 uPk[6]; uniform int uPkN;
uniform vec3 uClothC, uWoodC; uniform float uFloorY;
uniform vec3 uRLp[8]; uniform vec3 uRLc[8]; uniform int uRLn;
uniform sampler2D uDigits, uWoodT, uClothT, uNoiseT, uFloorT;
uniform float uTime; uniform float uSpots;

float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float hash31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 qrot(vec4 q, vec3 v){ return v + 2.*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
vec3 qinv(vec4 q, vec3 v){ return qrot(vec4(-q.xyz,q.w), v); }
float sq(float x){ return x*x; }
float fres(float c, float f0){ return f0 + (1.-f0)*pow(clamp(1.-c,0.,1.),5.); }

// Yakındaki toplar
int gN; int gI[9];
void gather(vec3 P, int self, float rad){
  gN = 0;
  for(int i=0;i<NB;i++){
    if(i>=uBallN) break;
    if(i==self || uBall[i].w<.5) continue;
    vec3 d = uBall[i].xyz - P;
    if(dot(d.xz,d.xz) < rad*rad && gN<9){ gI[gN]=i; gN++; }
  }
}
// Işık diskinin top tarafından kapatılan oranı
float sphOcc(vec3 P, vec3 L, float lr, vec3 C){
  vec3 d = C - P; float dl = length(d);
  if(dl <= uR*1.0005) return step(0., dot(d,L));
  float r2 = asin(clamp(uR/dl,0.,1.));
  float a = acos(clamp(dot(d/dl,L),-1.,1.));
  float mx = lr + r2; if(a>=mx) return 0.;
  float mn = abs(lr-r2);
  float full = r2>=lr ? 1. : sq(r2/lr);
  float t = 1.-clamp((a-mn)/(mx-mn),0.,1.);
  return full*t*t*(3.-2.*t);
}
float segDist(vec3 p, vec3 d, float dl, out float sOut){
  // ışın p+d*s (0..dl) ile ıstaka doğru parçası arası uzaklık
  vec3 v = uCueB-uCueA, w = p-uCueA;
  float b = dot(d,v), c = dot(v,v), e = dot(d,w), f = dot(v,w), den = c-b*b;
  float s = den>1e-6 ? clamp((b*f-c*e)/den,0.,dl) : 0.;
  float t = clamp((b*s+f)/c,0.,1.);
  s = clamp(b*t-e,0.,dl);
  sOut = s;
  return length(w+d*s-v*t);
}
float cueOcc(vec3 P, vec3 L, float dl, float lh){
  if(uCueOn<.5) return 0.;
  float s; float d = segDist(P,L,dl,s);
  float w = max(lh*s/max(dl-s,.05),.0015), rc = .0075;
  return clamp((rc+w-d)/(2.*w),0.,1.)*min(1.,rc/w*1.2);
}
/** Lamba panellerinden gelen ışınım (E). */
vec3 lampE(vec3 P, vec3 N, int self){
  if(uLampOn<.01) return vec3(0.);
  float e = 0.; float area = 4.*uLHalf.x*uLHalf.y, lh = sqrt(uLHalf.x*uLHalf.y);
  for(int l=0;l<NL;l++){
    if(l>=uLN) break;
    vec3 d = uLP[l]-P; float d2 = dot(d,d), dl = sqrt(d2); vec3 L = d/dl;
    // ufuk çizgisinde yumuşak geçiş
    float nl = dot(N,L); float hz = lh/dl; nl = nl>hz ? nl : sq(max(nl+hz,0.))/(4.*hz);
    if(nl<=0. || L.y<=0.) continue;
    float v = 1.;
#ifndef NOSHADOW
    float lr = atan(lh*1.12,dl);
    for(int k=0;k<gN;k++) v *= 1.-sphOcc(P,L,lr,uBall[gI[k]].xyz);
    v *= 1.-cueOcc(P,L,dl,lh);
#endif
#ifdef TABLE_SHADOW
    { float s=(TABLE_SHADOW-P.y)/L.y; if(s>0. && s<dl){ vec2 q=abs(P.xz+L.xz*s)-uTable.xy-uTable.zz*1.0-vec2(uTable.w); float w=max(lh*s/max(dl-s,.05),.01); float ins=max(q.x,q.y); v*=smoothstep(-w,w,ins); } }
#endif
    e += nl*L.y*area/d2*v;
  }
  return uLCol*e;
}
float ballAO(vec3 P, vec3 N){
  float a = 1.;
  for(int k=0;k<gN;k++){
    vec3 d = uBall[gI[k]].xyz-P; float d2=dot(d,d), dl=sqrt(d2);
    float c = dot(N,d)/dl; float s = uR*uR/d2;
    a *= 1.-clamp((c*.5+.5)*clamp(c+uR/dl,0.,1.)*s,0.,.98);
  }
  return a;
}
vec3 envAt(vec3 d, float lod){ return textureLod(uEnv, d, lod).rgb*uEnvI; }
vec3 envDiff(vec3 N){ return envAt(N,6.)*.75+envAt(vec3(N.x,abs(N.y),N.z),7.)*.25; }

vec3 roomE(vec3 P, vec3 N){
  vec3 e = vec3(0.);
  for(int i=0;i<8;i++){ if(i>=uRLn) break; vec3 d=uRLp[i]-P; float d2=dot(d,d)+.02; float l=dot(N,d)/sqrt(d2); e += uRLc[i]*max(l*.85+.15,0.)/d2; }
  return e;
}

// ---- top görünümü: numara, çizgi, falso noktaları yerel yönden hesaplanır
vec3 ballAlbedo(int id, vec3 l, float w){
  vec4 c = uBallC[id], m = uBallM[id];     // m: numara, çizgili, stil, -
  vec3 col = c.rgb; vec3 iv = vec3(.87,.82,.70);
  if(m.z<1.5 && m.z>.5){                    // havuz topu
    if(m.y>.5) col = mix(col, iv, smoothstep(.52-w,.52+w,abs(l.y)));
    if(m.x>.5){
      vec2 q = vec2(l.x>0.? -l.z : l.z, l.y)/.36; float r=length(q);
      float in1 = 1.-smoothstep(1.-w*3.,1.+w*3.,r);
      if(in1>0.){
        float n = m.x-1.; vec2 cell = vec2(mod(n,8.), floor(n/8.));
        vec2 t = clamp(q*.5+.5,0.02,.98); 
        float ink = textureLod(uDigits, vec2((cell.x+t.x)/8., 1.-(cell.y+1.-t.y)/2.), log2(max(w*180.,1.))).r;
        col = mix(col, mix(iv*1.02, vec3(.012), ink), in1);
      }
    }
  } else if(uSpots>.5 && m.z>2.5){          // falso noktaları (karom ve isteka topu)
    vec3 a = abs(l); float mx = max(a.x,max(a.y,a.z));
    float r = acos(clamp(mx,0.,1.)); float s = 1.-smoothstep(.17-w,.17+w,r);
    vec3 sc = m.w>.5 ? vec3(.86,.80,.68) : vec3(.55,.012,.014);
    if(m.z>3.5) sc = vec3(.5,.012,.014);
    col = mix(col, sc, s);
  }
  return col;
}

// ---- ışın izlemeli yansıma
float iSphere(vec3 ro, vec3 rd, vec3 c){ vec3 o=ro-c; float b=dot(o,rd), q=dot(o,o)-uR*uR, h=b*b-q; return h<0.?-1.:-b-sqrt(h); }
float iCue(vec3 ro, vec3 rd, out float tt){
  vec3 ba=uCueB-uCueA, oa=ro-uCueA; float ra=.0085;
  float baba=dot(ba,ba), bard=dot(ba,rd), baoa=dot(ba,oa), rdoa=dot(rd,oa), oaoa=dot(oa,oa);
  float a=baba-bard*bard, b=baba*rdoa-baoa*bard, c=baba*oaoa-baoa*baoa-ra*ra*baba, h=b*b-a*c;
  if(h<0.) return -1.; float t=(-b-sqrt(h))/a, y=baoa+t*bard; tt=y/baba; return (y>0.&&y<baba)?t:-1.;
}
float panelHit(vec3 ro, vec3 rd, float soft, out float house){
  house=0.; if(rd.y<=.02) return 0.;
  float t=(uLampY-ro.y)/rd.y; if(t<0.) return 0.; vec2 q=ro.xz+rd.xz*t; float s=0., w=.004+soft*t;
  for(int i=0;i<3;i++){ if(i>=uPanelN) break; vec2 d=uPanel[i].zw-abs(q-uPanel[i].xy); s=max(s,smoothstep(-w,w,d.x)*smoothstep(-w,w,d.y)); }
  vec2 h=uHousing.zw-abs(q-uHousing.xy); house=smoothstep(-w,w,h.x)*smoothstep(-w,w,h.y);
  return s;
}
vec3 sky(vec3 ro, vec3 rd, float rough){
  float h; float s=panelHit(ro,rd,rough*.7,h)*uLampOn;
  vec3 e=envAt(rd,rough*7.);
  e=mix(e,vec3(.012),h);
  return e+uLCol*s*uSpecBoost;
}
vec3 lampESimple(vec3 P, vec3 N){
  float e=0., area=4.*uLHalf.x*uLHalf.y;
  for(int l=0;l<NL;l++){ if(l>=uLN) break; vec3 d=uLP[l]-P; float d2=dot(d,d); vec3 L=d/sqrt(d2); e+=max(dot(N,L),0.)*max(L.y,0.)*area/d2; }
  return uLCol*e*uLampOn;
}
vec3 clothRad(vec3 p){
  float ao=1.;
  for(int i=0;i<NB;i++){ if(i>=uBallN) break; if(uBall[i].w<.5) continue; vec3 d=uBall[i].xyz-p; float d2=dot(d,d); ao*=1.-clamp(uR*uR/d2*1.35-.05,0.,.95); }
  for(int k=0;k<6;k++){ if(k>=uPkN) break; ao*=smoothstep(uPk[k].z-.004,uPk[k].z+.004,length(p.xz-uPk[k].xy)); }
  return uClothC*(lampESimple(p,vec3(0,1,0))*ao+envAt(vec3(0,1,0),7.)*PI*.5*ao)/PI;
}
vec3 trace(vec3 ro, vec3 rd, int self, float rough){
  float tm=1e9; int id=-1;
  for(int i=0;i<NB;i++){ if(i>=uBallN) break; if(i==self||uBall[i].w<.5) continue; float t=iSphere(ro,rd,uBall[i].xyz); if(t>1e-4&&t<tm){ tm=t; id=i; } }
  float ct; float cueHit=0.;
  if(uCueOn>.5){ float t=iCue(ro,rd,ct); if(t>1e-4&&t<tm){ tm=t; id=-2; } }
  // çuha düzlemi ve bant yüzü
  vec3 col; bool hit=false; float tb=1e9;
  vec2 H=uTable.xy;
  if(abs(ro.x)<H.x+.001 && abs(ro.z)<H.y+.001 && ro.y<uRailTop+.03){
    vec2 tw=(sign(rd.xz)*H-ro.xz)/(abs(rd.xz)+1e-6)*sign(rd.xz)*sign(rd.xz);
    tw=abs((sign(rd.xz)*H-ro.xz)/(rd.xz+sign(rd.xz+1e-9)*1e-6));
    float wl=min(tw.x,tw.y); float yw=ro.y+rd.y*wl;
    float tf=rd.y<-1e-4?-ro.y/rd.y:1e9;
    if(tf<wl){ tb=tf; if(tf<tm){ col=clothRad(ro+rd*tf); hit=true; } }
    else if(yw<uRailTop){ tb=wl; if(wl<tm){ vec3 p=ro+rd*wl; vec3 n=tw.x<tw.y?vec3(-sign(rd.x),0.,0.):vec3(0.,0.,-sign(rd.z)); n=normalize(n+vec3(0,.35,0)); col=uClothC*(lampESimple(p,n)+.25*uLCol*.3)/PI*(.45+.55*clamp(yw/uRailTop,0.,1.)); hit=true; } }
  }
  if(!hit && rd.y<-1e-4){
    float t=(uRailTop-ro.y)/rd.y;
    if(t>1e-4&&t<tm){ vec2 a=abs(ro.xz+rd.xz*t)-H; float o=uTable.z+uTable.w; if(max(a.x,a.y)<o){ if(max(a.x,a.y)<0.){ float tf=-ro.y/rd.y; if(tf<tm){col=clothRad(ro+rd*tf);hit=true;tb=tf;} } else { vec3 p=ro+rd*t; col=(max(a.x,a.y)<uTable.z?uClothC:uWoodC)*lampESimple(p,vec3(0,1,0))/PI; hit=true; tb=t; } } }
  }
  if(id>=0 && tm<tb){
    vec3 p=ro+rd*tm, n=(p-uBall[id].xyz)/uR; vec3 a=ballAlbedo(id,qinv(uBallQ[id],n),.02);
    vec3 e=lampESimple(p,n)+envDiff(n)*PI*.6;
    e+=uClothC*lampESimple(vec3(p.x,0.,p.z),vec3(0,1,0))*max(.5-.5*n.y,0.)*.7;
    vec3 r2=reflect(rd,n); float h; float s=panelHit(p,r2,.0,h);
    float f=fres(max(dot(-rd,n),0.),.045);
    return a*e/PI*(1.-f)+f*(uLCol*s*uSpecBoost*uLampOn+envAt(r2,2.));
  }
  if(id==-2 && tm<tb){ vec3 p=ro+rd*tm; return mix(vec3(.62,.44,.26),vec3(.1,.03,.015),smoothstep(.5,.55,ct))*(lampESimple(p,vec3(0,.8,0))+.1)/PI; }
  if(hit) return col;
  return sky(ro,rd,rough);
}
`;

export const BALL_FRAG = /* glsl */`
flat in int vId;
void main(){
  vec3 C=uBall[vId].xyz, N=normalize(vP-C), V=normalize(cameraPosition-vP);
  vec3 P=C+N*uR; vec3 l=qinv(uBallQ[vId],N);
  vec3 alb=ballAlbedo(vId,l,length(fwidth(l))*.6+.0008);
  gather(C,vId,uR*7.);
  // yarı saydam reçine: ışık sınırda hafifçe yumuşar
  vec3 e=lampE(P+N*.0006,normalize(N+vec3(0,.10,0)),vId);
  float ao=ballAO(P,N);
  vec3 amb=envDiff(N)*PI*ao;
  // çuhadan seken ışık
  float dn=.5-.5*N.y; vec3 fl=lampESimple(vec3(P.x,0.,P.z),vec3(0,1,0));
  float self=mix(1.,.28,sq(max(-N.y,0.)));
  vec3 bounce=uClothC*fl*dn*self*ao*.95;
  float con=smoothstep(-.012,.02,P.y/ max(uR,.001)*.1+.0);
  vec3 dif=alb*(e+amb+bounce)/PI;
  float nv=max(dot(N,V),0.);
  vec3 R=reflect(-V,N);
  // çok ince yüzey pürüzü
  float F=min(fres(max(nv,.05),.046),.62);
  vec3 sp=trace(P+N*.0002,R,vId,.015+min(length(fwidth(N)),1.)*.22);
  float cont=1.; if(R.y<0.) cont=mix(.35,1.,smoothstep(-.98,-.3,N.y));
  vec3 c=dif*(1.-F)+sp*F*cont;
  oC=vec4(c,1.);
}`;

export const CLOTH_FRAG = /* glsl */`
uniform vec4 uMarks;      // x: çizgi x'i, y: D yarıçapı, z: nokta seti, w: çizgi var mı
uniform vec4 uSpot[7]; uniform int uSpotN; uniform float uNap; uniform float uH;
float lineAA(float d,float w){ float f=fwidth(d)+1e-6; return 1.-smoothstep(w-f*.5,w+f*.7,abs(d)); }
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP); if(dot(N,V)<0.) N=-N;
  float dist=length(cameraPosition-vP);
  // kumaş dokusu
  vec2 uvc = abs(N.y)>.55 ? vP.xz : (abs(N.x)>abs(N.z)? vec2(vP.z,vP.y+vP.x):vec2(vP.x,vP.y+vP.z));
  vec4 t=texture(uClothT,uvc*46.), t2=texture(uClothT,uvc.yx*11.3+.37);
  vec4 nz=texture(uNoiseT,uvc*1.7), nz2=texture(uNoiseT,uvc*.61+.3);
  float df=exp(-dist*.9);
  vec3 n=normalize(N+(vec3(t.x-.5,0.,t.y-.5)*.55*df+vec3(t2.x-.5,0.,t2.y-.5)*.12));
  vec3 alb=uClothC;
  float lum=.93+.14*(t.z-.5)*df*2.2+.10*(nz.r-.5)+.09*(nz2.g-.5)+.05*(t2.z-.5);
  if(uNap>.5) lum+= .05*(nz.b-.5)+.035*V.x*.6;    // çuha yatımı: yöne göre ton
  alb*=lum;
  alb=mix(alb,alb*vec3(1.05,1.02,.96)+vec3(.006),smoothstep(.5,.9,nz.g)*.35);
  // tebeşir tozu
  vec4 sp=texture(uNoiseT,uvc*9.); float dust=smoothstep(.79,.86,sp.a)*smoothstep(.35,.7,nz.r);
  alb=mix(alb,vec3(.35,.5,.62),dust*.045);
  if(N.y>.9 && vP.y<.004){
    vec2 q=vP.xz; vec3 mk= uNap>.5?vec3(.62,.66,.58):vec3(.75,.77,.76);
    float m=0.;
    if(uMarks.w>.5){ m=max(m,lineAA(q.x-uMarks.x,.0011)*step(abs(q.y),uTable.y+.02)); }
    if(uMarks.y>.0){ vec2 d=q-vec2(uMarks.x,0.); if(d.x<0.) m=max(m,lineAA(length(d)-uMarks.y,.0011)); }
    alb=mix(alb,mk,m*.62*(.75+.5*(t.z-.5)));
    for(int i=0;i<7;i++){ if(i>=uSpotN) break; float r=length(q-uSpot[i].xy); float f=fwidth(r)+1e-5; float s=1.-smoothstep(uSpot[i].z-f,uSpot[i].z+f,r); alb=mix(alb,uSpot[i].w>.5?vec3(.02):mk,s*.72); }
  }
  gather(vP,-1,.34);
  vec3 e=lampE(vP+N*.0004,n,-1);
  float ao=ballAO(vP,N);
  // bant dibinde kapanma
  vec2 q=uTable.xy-abs(vP.xz); float wd=max(min(q.x,q.y),0.);
  float cavity=1.;
  if(vP.y<.004) { cavity=1.-.62*(1.-wd/sqrt(wd*wd+uH*uH*1.2)); if(min(q.x,q.y)<0.) cavity*=.25; }
  else cavity=mix(.42,1.,smoothstep(.0,uH,vP.y));
  for(int k=0;k<6;k++){ if(k>=uPkN) break; float r=length(vP.xz-uPk[k].xy)-uPk[k].z; cavity*=mix(.35,1.,smoothstep(-.012,.03,r)); }
  e*=mix(1.,cavity,.55);
  vec3 amb=(envDiff(N)*PI+uLCol*.045*uLampOn)*ao*cavity;
  vec3 c=alb*(e+amb)/PI;
  // komşu toplardan renk sekmesi
  for(int k=0;k<gN;k++){ vec3 d=uBall[gI[k]].xyz-vP; float d2=dot(d,d); c+=alb*uBallC[gI[k]].rgb*uLCol*.055*uR*uR/d2*smoothstep(.9,2.4,sqrt(d2)/uR); }
  // tüy parlaması
  float nv=max(dot(N,V),0.); float sh=pow(1.-nv,3.2);
  c+= (uClothC*.65+.05)*sh*(e+amb)*(uNap>.5?.20:.13)*(.7+.6*t.z*df);
  oC=vec4(c,1.);
}`;

export const SOLID_FRAG = /* glsl */`
// Genel yüzey: ahşap, metal, deri, plastik, duvar
uniform vec3 uAlb; uniform float uRough, uMetal, uCoat; uniform int uTex; uniform float uScale; uniform float uEmis; uniform vec4 uSight; uniform float uAOY; uniform sampler2D uMap;
#ifdef VCOL
in vec3 vC;
#endif
vec3 wood(vec2 uv, vec3 tint, out float g){ vec4 t=texture(uWoodT,uv); g=t.a; vec3 w=t.rgb*t.rgb; return w*tint; }
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP); if(dot(N,V)<0.) N=-N;
  vec3 alb=uAlb; float rough=uRough, coat=uCoat, metal=uMetal, g=.5;
#ifdef VCOL
  alb*=vC;
#endif
  float pearl=0.;
  if(uTex==1){                       // küpeşte: yön, gönye ve sedef işaretler
    vec2 a=abs(vP.xz)-uTable.xy; bool endr=a.x>a.y;
    vec2 u=endr?vec2(vP.z,vP.x+vP.y):vec2(vP.x,vP.z+vP.y);
    alb=wood(u*vec2(.55,1.9)+(endr?vec2(.31,.17):vec2(0.)),uAlb,g);
    float m=abs(a.x-a.y); if(uPkN==0){ float f=fwidth(m); alb*=mix(.35,1.,smoothstep(.0,.0009+f,m)); }
    if(N.y>.8){
      vec2 s; float dd;
      if(!endr){ float k=vP.x/(uTable.x/4.), r=floor(k+.5); s=vec2((k-r)*uTable.x/4.,a.y-uSight.x); dd=(abs(r)<uSight.y&&!(uPkN>0&&r==0.))?1.:0.; }
      else { float k=vP.z/(uTable.y/2.), r=floor(k+.5); s=vec2((k-r)*uTable.y/2.,a.x-uSight.x); dd=(abs(r)<uSight.z)?1.:0.; }
      float d=uSight.w>.5?abs(s.x)*1.0+abs(s.y)*.62-.0062:length(s)-.0052; float f=fwidth(d)+1e-6;
      pearl=dd*(1.-smoothstep(-f*.6,f*.6,d));
      float ring=dd*(1.-smoothstep(-f*.6,f*.6,d-.0011));
      alb=mix(alb,vec3(.03,.02,.015),ring);
      vec3 pc=vec3(.80,.78,.72)+.10*cos(6.28*(vec3(0.,.33,.67)+dot(V,vec3(1.3,.7,2.1))*.8+s.x*60.));
      alb=mix(alb,pc,pearl);
    }
  } else if(uTex==2){ alb=wood(vUv*vec2(uScale,uScale*2.2),uAlb,g); }
  else if(uTex==3){                  // deri
    vec4 t=texture(uNoiseT,vUv*uScale); N=normalize(N+(vec3(t.x,t.y,t.z)-.5)*.22); alb*=.8+.4*t.r; }
  else if(uTex==4){ vec4 t=texture(uNoiseT,vP.xz*uScale+vP.y*uScale); alb*=.86+.28*t.g; rough=clamp(rough+(t.r-.5)*.25,.02,1.); }
  else if(uTex==5){ vec4 t=texture(uNoiseT,vUv*vec2(1.,60.)); alb*=.8+.4*t.r; }
  else if(uTex==6){ vec3 t=texture(uMap,vUv).rgb; alb=t*t*.8; }
  gather(vP,-1,.3);
  vec3 e=lampE(vP+N*.0008,N,-1);
  vec3 rm=roomE(vP,N);
  float ao=ballAO(vP,N);
  if(uAOY>-50.) ao*=mix(.25,1.,smoothstep(0.,.55,vP.y-uFloorY))*mix(.35,1.,smoothstep(-.02,-.5,vP.y-uRailTop)*0.+1.);
  vec3 amb=envDiff(N)*PI*ao;
  float nv=max(dot(N,V),0.); vec3 R=reflect(-V,N);
  vec3 dif=alb*(e+rm+amb)/PI*(1.-metal);
  vec3 F0=mix(vec3(.045),alb,metal);
  float fr=pow(1.-nv,5.);
  vec3 sp=vec3(0.);
  float ga=min(length(fwidth(N)),.8);          // eğrilik kaynaklı kırpışmayı söndür
  float rr=clamp(mix(rough,rough*.6,pearl)+ga*.55,0.,1.);
#ifdef TRACE
  if(coat>.01||rough<.45){ vec3 q=trace(vP+N*.0004,R,-1,rr); sp=q*(F0+(1.-F0)*fr*(1.-rough*.7)); if(coat>.01){ sp*=mix(1.,coat,1.-metal); } }
  else sp=sky(vP,R,rr)*(F0+(1.-F0)*fr*(1.-rough));
#else
  sp=envAt(R,rr*7.)*(F0+(1.-F0)*fr*(1.-rough*.8));
  { float h; sp+=uLCol*panelHit(vP,R,rr*.7,h)*uLampOn*uSpecBoost*(F0+(1.-F0)*fr)*(1.-rough*.7); }
#endif
  vec3 c=dif+min(sp,vec3(2.4))*mix(1.,ao,.6);
  c+=alb*uEmis;
  oC=vec4(c,1.);
}`;

export const CUE_FRAG = /* glsl */`
uniform vec3 uCueWood; uniform vec3 uCueInlay;
void main(){
  // vUv.y uçtan mesafe (m), vUv.x çevre 0..1
  float s=vUv.y, a=vUv.x*6.2831853;
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
  vec3 alb; float coat=1., rough=.12, metal=0.;
  vec4 w=texture(uWoodT,vec2(s*.8,vUv.x*.12+.1)); vec3 w2=w.rgb*w.rgb;
  float lum=dot(w2,vec3(.4));
  if(s<.006){ alb=vec3(.05,.17,.34)*(.7+.6*texture(uNoiseT,vUv*vec2(3.,40.)).r); coat=0.; rough=1.; }
  else if(s<.0085){ alb=vec3(.02); rough=.5; }
  else if(s<.030){ alb=vec3(.86,.83,.75); rough=.2; }
  else if(s<.735){ alb=vec3(.72,.52,.30)*(.72+lum*.9); rough=.22; }
  else if(s<.745){ alb=vec3(.75,.74,.72); metal=1.; rough=.18; }
  else if(s<.752){ alb=vec3(.015); }
  else if(s<1.06){
    // sivri kakma desenli ön kabza
    float k=abs(fract(vUv.x*4.)-.5)*2.; float h=1.03-(s-.752)/.27;
    float p=step(k,1.-(s-.76)/.25*1.0>0.? (1.-(1.03-s)/.27)*1.0:0.);
    float q=(s-.79)/.24; float in1=1.-smoothstep(0.,.03,k-q); float in2=1.-smoothstep(0.,.03,k-q+.10); float in3=1.-smoothstep(0.,.03,k-q+.17);
    alb=uCueWood*(.55+lum*1.3); alb=mix(alb,uCueInlay,in1); alb=mix(alb,vec3(.02,.012,.01),in2); alb=mix(alb,vec3(.78,.75,.68),in3*.0);
    alb=mix(alb,uCueWood*(.35+lum),in3);
  }
  else if(s<1.068){ alb=vec3(.75,.74,.72); metal=1.; rough=.2; }
  else if(s<1.30){ float th=fract(s*900.+a*.16); alb=vec3(.035,.035,.04)*(.6+.8*smoothstep(.1,.5,th)*smoothstep(.95,.6,th))+.02*step(.8,fract(a*20.+s*300.)); coat=0.; rough=.8; }
  else if(s<1.308){ alb=vec3(.75,.74,.72); metal=1.; rough=.2; }
  else if(s<1.43){ alb=uCueWood*(.5+lum*1.2); float r=smoothstep(.003,.002,abs(s-1.335))+smoothstep(.003,.002,abs(s-1.40)); alb=mix(alb,vec3(.8,.77,.7),clamp(r,0.,1.)); float k=abs(fract(vUv.x*8.)-.5); float d=k*.6+abs(s-1.3675)*22.-.24; alb=mix(alb,uCueInlay,1.-smoothstep(0.,.03,d)); }
  else { alb=vec3(.02); rough=.7; coat=0.; }
  gather(vP,-1,.3);
  vec3 e=lampE(vP+N*.0005,N,-1);
  vec3 fl=uClothC*lampESimple(vec3(vP.x,0.,vP.z),vec3(0,1,0))*(.5-.5*N.y)*.8;
  vec3 dif=alb*(e+envDiff(N)*PI+fl+roomE(vP,N)*.6)/PI*(1.-metal);
  float nv=max(dot(N,V),0.); vec3 R=reflect(-V,N);
  vec3 F0=mix(vec3(.045),alb,metal); vec3 F=F0+(1.-F0)*pow(1.-nv,5.)*(1.-rough*.6);
  vec3 sp=(coat>.5||metal>.5)?trace(vP+N*.0004,R,-1,rough*.5):sky(vP,R,rough);
  oC=vec4(dif+sp*F*(coat>.5||metal>.5?1.:.35),1.);
}`;

export const FLOOR_FRAG = /* glsl */`
uniform vec4 uBox[10]; uniform int uBoxN;    // cx,cz,hx,hz: yere basan nesneler
void main(){
  vec3 V=normalize(cameraPosition-vP), N=vec3(0,1,0);
  vec4 t=texture(uFloorT,vP.xz*.5); vec4 nz=texture(uNoiseT,vP.xz*.35), n2=texture(uNoiseT,vP.xz*2.3);
  vec3 alb=t.rgb*t.rgb; float rough=.16+.22*nz.r*t.a+.1*(n2.g-.5);
  N=normalize(vec3((t.a-.5)*.003+(nz.g-.5)*.0025,1.,(nz.b-.5)*.0025));
  vec3 e=lampE(vP,vec3(0,1,0),-1);
  float ao=1.;
  { vec2 q=abs(vP.xz)-uTable.xy-vec2(uTable.z+uTable.w); float d=length(max(q,0.))+min(max(q.x,q.y),0.); ao*=mix(.16,1.,smoothstep(-.55,.85,d)); }
  for(int i=0;i<10;i++){ if(i>=uBoxN) break; vec2 q=abs(vP.xz-uBox[i].xy)-uBox[i].zw; float d=length(max(q,0.))+min(max(q.x,q.y),0.); ao*=mix(.22,1.,smoothstep(-.02,.22,d)); }
  vec3 dif=alb*(e+roomE(vP,vec3(0,1,0))*ao+envDiff(vec3(0,1,0))*PI*ao)/PI;
  vec3 R=reflect(-V,N); float nv=max(dot(N,V),0.); float F=fres(nv,.04);
  // yansımada masa gövdesi
  vec3 rf=envAt(R,rough*6.); 
  { float tt=(-.12-vP.y)/max(R.y,1e-3); vec2 q=abs(vP.xz+R.xz*tt)-uTable.xy-vec2(uTable.z+uTable.w); float d=max(q.x,q.y); float w=.02+rough*.5*tt; rf=mix(uWoodC*.02,rf,smoothstep(-w,w,d)); 
    float tl=(uLampY-vP.y)/max(R.y,1e-3); float h; rf+=uLCol*panelHit(vP,R,.05+rough*.5,h)*uLampOn*uSpecBoost*.22*smoothstep(-w,w,d); }
  oC=vec4(dif+rf*F*(.55+.45*ao),1.);
}`;

export const EMIT_FRAG = /* glsl */`
uniform vec3 uAlb; uniform float uEmis; uniform sampler2D uMap; uniform float uUseMap;
void main(){ vec3 c=uAlb; if(uUseMap>.5){ vec3 t=texture(uMap,vUv).rgb; c*=t*t; } oC=vec4(c*uEmis,1.); }`;
