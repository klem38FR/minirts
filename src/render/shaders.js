// Nuanceurs GLSL ES 3.00. L'ordre des matières est celui de MATS dans blender/lib.py.
const COMMON = `
uniform mat4 uVP; uniform vec3 uEye; uniform float uTime; uniform vec3 uSun; uniform mat4 uLVP;
uniform float uGround;   // 0 vue isométrique, 1 hauteur de tête
`;
const NOISE = `
float h31(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float n2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm2(vec2 p){return n2(p)*.5+n2(p*2.03+7.)*.27+n2(p*4.1+3.)*.15+n2(p*8.3)*.08;}
`;
// Éclairage, ombres, brouillard de guerre, brume et tonalité, communs à toutes les surfaces.
const LIGHT = `
uniform highp sampler2DShadow uShadow; uniform sampler2D uFog; uniform vec3 uHaze; uniform float uFogOn; uniform float uShOn; uniform float uHazeD;
vec3 lin(vec3 c){return c*c*(c*.305306+.682171)+c*.012523;}
float shadow(vec3 w,vec3 n){
 if(uShOn<.5)return 1.;
 vec4 s=uLVP*vec4(w+n*.045,1.);vec3 q=s.xyz*.5+.5;
 if(q.x<0.||q.y<0.||q.x>1.||q.y>1.||q.z>1.)return 1.;
 vec2 t=1./vec2(textureSize(uShadow,0));float a=0.;
 a+=texture(uShadow,vec3(q.xy+vec2(-.8,-.4)*t,q.z));a+=texture(uShadow,vec3(q.xy+vec2(.4,-.8)*t,q.z));
 a+=texture(uShadow,vec3(q.xy+vec2(.8,.4)*t,q.z));a+=texture(uShadow,vec3(q.xy+vec2(-.4,.8)*t,q.z));a*=.25;
 vec2 e=smoothstep(vec2(.5),vec2(.44),abs(q.xy-.5));return mix(1.,a,e.x*e.y);}
vec3 sky(vec3 d){float h=max(d.y,0.);vec3 c=mix(vec3(.62,.72,.80),vec3(.16,.33,.62),pow(h,.55));return c+vec3(1.,.8,.5)*pow(max(dot(d,uSun),0.),40.)*.25;}
vec3 amb(vec3 n){return mix(vec3(.19,.16,.115),vec3(.32,.38,.48),n.y*.5+.5);}
vec3 tone(vec3 c){c*=1.02;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}
vec2 fogAt(vec2 w){vec2 u=w/128.,t=vec2(.75/64.);return(texture(uFog,u+t*vec2(.7,.3)).rg+texture(uFog,u+t*vec2(-.3,.7)).rg+texture(uFog,u+t*vec2(-.7,-.3)).rg+texture(uFog,u+t*vec2(.3,-.7)).rg)*.25;}
vec3 finish(vec3 c,vec3 w){
 float d=distance(w,uEye);
 if(uFogOn>.5){vec2 f=fogAt(w.xz);float l=dot(c,vec3(.3,.55,.15));
  c=mix(mix(vec3(l),c,.45)*vec3(.40,.44,.52),c,smoothstep(.1,.9,f.r));
  c=mix(mix(vec3(.010,.013,.017),uHaze*.55,uGround),c,smoothstep(.12,.85,f.g));}
 c=mix(c,uHaze,(1.-exp(-pow(d/uHazeD,1.6)))*uGround);
 return tone(c);}
`;

export const objVS = (skin, depth) => `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0)in vec4 aPos;layout(location=1)in vec4 aNrm;layout(location=2)in vec4 aCol;layout(location=3)in uvec4 aBone;layout(location=4)in uvec4 aWgt;
layout(location=5)in vec4 i0;layout(location=6)in vec4 i1;layout(location=7)in vec4 i2;layout(location=8)in vec4 i3;
${COMMON}
uniform vec4 uMesh;
${skin ? 'uniform sampler2D uAnim;uniform float uBlend;' : ''}
${depth ? 'out float vY;flat out vec2 vCl;' : 'out vec3 vW,vN,vR,vRN;out vec4 vC;flat out ivec2 vM;flat out vec4 vI;flat out vec3 vX;flat out vec2 vT;'}
${
  skin
    ? `mat4x3 bone(int r,uint b){int x=int(b)*3;vec4 a=texelFetch(uAnim,ivec2(x,r),0),c=texelFetch(uAnim,ivec2(x+1,r),0),d=texelFetch(uAnim,ivec2(x+2,r),0);return transpose(mat3x4(a,c,d));}
mat4x3 pose(int r){vec3 w=vec3(aWgt.xyz)/255.;mat4x3 m=bone(r,aBone.x)*w.x;if(aWgt.y>0u)m+=bone(r,aBone.y)*w.y;if(aWgt.z>0u)m+=bone(r,aBone.z)*w.z;return m;}`
    : ''
}
void main(){
 int part=int(aBone.w),mat=int(aWgt.w),mask=int(i1.z);
 vec3 p=aPos.xyz*uMesh.w+uMesh.xyz,n=aNrm.xyz;vec3 rp=p;
 if(part>0&&((mask>>part)&1)==0){gl_Position=vec4(2.,2.,2.,1.);${depth ? 'vY=0.;vCl=vec2(1e3,1.);' : 'vW=vN=vR=vRN=vec3(0);vC=vec4(0);vM=ivec2(0);vI=vec4(0);vX=vec3(1e3,1,0);vT=vec2(0);'}return;}
${
  skin
    ? ` mat4x3 m=pose(int(i2.x));if(i2.z>.01){mat4x3 k=pose(int(i2.y));m=m*(1.-i2.z)+k*i2.z;}
 if(uBlend>.5&&i3.y>.01){mat4x3 k=pose(int(i3.x));m=m*(1.-i3.y)+k*i3.y;}
 p=m*vec4(p,1.);n=mat3(m)*n;`
    : ` float sw=float(aWgt.x)/255.;
 if(i2.x!=0.||i2.y!=0.){float c=cos(i2.x),s=sin(i2.x);p=vec3(p.x,p.y*c-p.z*s,p.y*s+p.z*c);n=vec3(n.x,n.y*c-n.z*s,n.y*s+n.z*c);}`
}
 p*=i1.x;float c=cos(i0.w),s=sin(i0.w);mat3 ry=mat3(c,0,-s,0,1,0,s,0,c);p=ry*p+i0.xyz;n=ry*n;
${
  skin
    ? ''
    : ` if(sw>0.){float t=uTime,ph=p.x*.35+p.z*.27;
  if(mat==23||mat==18)p+=sw*vec3(.13*sin(t*4.6-sw*6.+i0.x),.05*sin(t*3.7-sw*5.+i0.z),.16*sin(t*4.6-sw*6.+1.+i0.x))*i1.x;
  else if(mat==17)p+=sw*vec3(sin(t*13.+ph*9.),.6*sin(t*17.+ph*7.),cos(t*11.+ph*9.))*.09;
  else p.xz+=sw*vec2(sin(t*1.15+ph)+.35*sin(t*3.1+ph*4.+rp.y*2.),cos(t*.95+ph*1.3)+.3*sin(t*2.7+ph*5.))*.13*i1.x;}`
}
 gl_Position=${depth ? 'uLVP' : 'uVP'}*vec4(p,1.);
 ${depth ? 'vY=rp.y;vCl=i3.zw;' : 'vW=p;vN=n;vR=rp;vRN=aNrm.xyz;vC=aCol;vM=ivec2(mat,part);float g=floor(i2.w/10.+.001);vT=vec2(mod(g,8.),floor(g/8.));vI=vec4(i1.y,i1.w,i2.w-g*10.,i1.x);vX=vec3(i3.z,i3.w,0.);'}
}`;

export const depthFS = `#version 300 es
precision highp float;in float vY;flat in vec2 vCl;void main(){if(vY>vCl.x||vCl.y<.6)discard;}`;

export const objFS = `#version 300 es
precision highp float;precision highp int;
in vec3 vW,vN,vR,vRN;in vec4 vC;flat in ivec2 vM;flat in vec4 vI;flat in vec3 vX;flat in vec2 vT;out vec4 o;
${COMMON}${NOISE}${LIGHT}
uniform float uRound,uAlpha;uniform vec4 uTint;
const vec3 AZ=vec3(.024,.066,.285),GU=vec3(.40,.020,.018),OR=vec3(.72,.44,.075);
float el(vec2 p,vec2 c,vec2 r){return length((p-c)/r)-1.;}
float motif(vec2 p,float t){  // fleur de lis ou croix pattée
 if(t<.5){p.x=abs(p.x);float d=el(p,vec2(0,.22),vec2(.15,.55));d=min(d,max(el(p,vec2(.30,.16),vec2(.27,.34)),-el(p,vec2(.36,.0),vec2(.17,.27))));d=min(d,max(abs(p.x)-.30,abs(p.y+.20)-.06)*6.);d=min(d,el(p,vec2(0,-.42),vec2(.09,.26)));return min(d,el(p,vec2(.19,-.40),vec2(.10,.15)));}
 p=abs(p);if(p.y>p.x)p=p.yx;return(p.y-(.07+p.x*.36))*6.+max(0.,p.x-.62)*20.;}
void main(){
 if(vR.y>vX.x)discard;
 float dc=distance(vW,uEye);
 float fade=vX.y;if(uGround>.2&&vI.x<2.5)fade=min(fade,smoothstep(.35,1.5,dc));
 if(fade<.999){vec2 q=mod(floor(gl_FragCoord.xy),4.);float b=mod(q.x*2.+q.y*3.+floor(q.y*.5)*5.+floor(q.x*.5)*7.,16.)/16.+.03;if(b>fade)discard;}
 int m=vM.x;float team=vI.x,seed=vI.y;
 // Une normale nulle donnerait un pixel noir : on retombe sur celle de la facette.
 vec3 fn=cross(dFdx(vW),dFdy(vW)),gn=dot(vN,vN)>1e-6?vN:fn;if(!(dot(gn,gn)>1e-12))gn=vec3(0,1,0);
 vec3 N=normalize(gl_FrontFacing||m==16?gn:-gn),V=normalize(uEye-vW),p=vR,rn=dot(vRN,vRN)>1e-6?normalize(vRN):N;
 vec3 c=lin(vC.rgb);float ao=vC.a;float px=length(fwidth(vR));float det=1.-smoothstep(.01,.10,px),fin=1.-smoothstep(.0012,.007,px);
 float rough=.85,metal=0.,emis=0.,spec=.04,trans=0.;vec3 bump=vec3(0),rim=vec3(0);
 bool tm=m==3||m==4||m==13||m==23||m==25;
 if(tm){float l=dot(c,vec3(.3,.55,.15))/.0846;vec3 k=team>.5&&team<1.5?GU:AZ;if(m==13){k=team>.5&&team<1.5?vec3(.27,.034,.017):vec3(.034,.064,.165);}c=k*l;}
 else if((m==2||m==21||m==20)&&seed>0.){float v=fract(seed*7.31);c*=.82+.36*v;if(m==21)c=mix(c,c.ggg*mix(.35,1.9,step(.5,fract(seed*3.7))),step(.45,v)*.9);}
 bool mail=m==6;
 if(m==26||m==27||m==6){ // équipement : toile, cuir, fer, or, obsidienne
  float t=m==27?vT.y:vT.x,l=.62+.62*dot(vC.rgb,vec3(.33)),a=n3(p*9.),b=n3(p*70.);
  if(t<.5&&m!=27){c=vec3(.40,.325,.205)*l*(.82+.3*a);rough=.95;float q=abs(sin((p.x+p.y)*62.))*abs(sin((p.x-p.y)*62.));c*=mix(1.,.72+.45*smoothstep(.0,.35,q),fin);}
  else if(t<1.5){if(m==27){c=(t<.5?vec3(.16,.155,.15):vec3(.27,.135,.065))*l;metal=.65;rough=.5;}else{c=vec3(.215,.092,.036)*l*(.72+.42*a+.2*b*det);rough=.46;spec=.06;bump+=(vec3(n3(p*120.),n3(p*120.+3.),n3(p*120.+7.))-.5)*.25*fin;}}
  else if(t<2.5){c=vec3(.60,.64,.69)*l*(.80+.24*a);metal=.9;rough=.28+.14*b*det;}
  else if(t<3.5){c=vec3(.95,.62,.17)*l*(.84+.2*a);metal=.92;rough=.25+.1*b*det;rim=vec3(.20,.11,.02);}
  else{c=vec3(.020,.016,.032)*l*(.7+.7*a);metal=.0;spec=.16;rough=.14;rim=vec3(.20,.10,.40);vec3 k=floor(p*26.);bump+=(vec3(h31(k),h31(k+5.),h31(k+9.))-.5)*.34*det;}
  if(mail&&t>1.5){rough=max(rough,.42);vec2 q=(abs(rn.x)>.7?p.zy:p.xy)*vec2(95.,82.);float r=floor(q.y);q.x+=mod(r,2.)*.5;vec2 f=fract(q)-.5;float g=smoothstep(.20,.02,abs(length(f)-.36));c*=mix(.80,.30+1.25*g,fin);bump+=vec3(f.x,f.y,0)*g*1.1*fin;}
 }else if(m==11){ // appareil de pierre
  float nr=n3(p*2.2);
  if(det>0.){float u=uRound>.5?atan(p.z,p.x)*1.5:(abs(rn.x)>abs(rn.z)?p.z:p.x);float v=abs(rn.y)>.6?p.z:p.y;if(abs(rn.y)>.6)u=p.x;
   float row=floor(v/.29);u+=h21(vec2(row,3.))*.6+mod(row,2.)*.31;float bl=.52+.14*h21(vec2(row,9.));vec2 id=vec2(floor(u/bl),row);vec2 f=vec2(fract(u/bl)*bl,fract(v/.29)*.29);
   float e=min(min(f.x,bl-f.x),min(f.y,.29-f.y));e+=(n3(p*26.)-.5)*.012;float j=smoothstep(.006,.022,e);
   float hs=h21(id);c*=mix(1.,(.80+.34*hs)*mix(.52,1.,j)*(.88+.24*n3(p*19.)),det);c=mix(c,c*vec3(1.06,.98,.86),hs*.6);bump+=(vec3(n3(p*31.),n3(p*31.+9.),n3(p*31.+21.))-.5)*.38*det;}
  c*=.80+.36*nr;c=mix(c,vec3(.10,.13,.045),smoothstep(.62,.9,n3(p*1.4+4.))*smoothstep(1.4,.0,p.y)*.55);
 }else if(m==12){float a=n3(p*3.1),b=n3(p*11.),d=n3(p*41.);c*=.68+.34*a+.22*b+.16*d*det;bump+=(vec3(n3(p*17.),n3(p*17.+5.),n3(p*17.+11.))-.5)*.55*det;c=mix(c,vec3(.09,.13,.035)*(0.6+b),smoothstep(.55,.95,N.y)*smoothstep(.5,.75,a)*.6);
 }else if(m>=8&&m<=10){vec3 s=m==8?vec3(34,2.2,34):m==9?vec3(2.2,34,34):vec3(34,34,2.2);float g=n3(p*s),k=n3(p*s*.32+7.);c*=mix(1.,.62+.42*g+.32*k,max(det,.35));float ck=smoothstep(.76,.84,n3(p*s*.55+19.));c*=1.-.45*ck*det;bump+=(vec3(g)-.5)*rn.yzx*.35*det;rough=.78;
 }else if(m==13){float a=n3(p*5.);c*=.74+.36*a+.20*n3(p*38.)*det;c=mix(c,vec3(.17,.18,.07),smoothstep(.72,.95,n3(p*1.7+2.))*.32);bump+=(vec3(n3(p*24.),0.,n3(p*24.+8.))-.5)*.25*det;rough=.55;spec=.05;
 }else if(m==14||m==19){float g=n3(p*vec3(62,7,62)),b=n3(p*3.);c*=.60+.44*g*max(det,.4)+.40*b;bump+=(vec3(n3(p*vec3(80,9,80)),0.,n3(p*vec3(80,9,80)+4.))-.5)*.7*det;if(m==19){float q=n3(p*14.);c*=.75+.4*q;}
 }else if(m==15){c*=.80+.20*n3(p*2.4)+.14*n3(p*17.);c=mix(c,c*vec3(.72,.62,.48),smoothstep(.55,.85,n3(p*1.6+3.))*.45+smoothstep(.7,.0,p.y)*.35);bump+=(vec3(n3(p*28.),n3(p*28.+5.),n3(p*28.+9.))-.5)*.2*det;
 }else if(m==2||m==3||m==4||m==23){float w=n3(p*7.);c*=.84+.28*w;if(fin>0.){vec2 q=abs(rn.x)>.7?p.zy:p.xy;float th=sin(q.x*1500.)*sin(q.y*1500.);c*=1.+.20*th*fin;c*=mix(1.,.86+.28*n3(p*vec3(260,40,260)),fin);}rough=.95;
  if(m==4){vec2 q=abs(rn.z)>.72?p.xy:p.zy;q/=.215;float r=floor(q.y);q.x+=mod(r,2.)*.5;vec2 f=(fract(q)-.5)*2.15;float d=motif(f,team),aa=min(fwidth(d)+.02,.25);float g=1.-smoothstep(-aa,aa,d);c=mix(c,OR*(.75+.3*w),g*.95);rough=mix(rough,.5,g);}
 }else if(m==25){c*=.82+.3*n3(p*9.)*(.7+.5*n3(p*vec3(90,6,90)));float sc=smoothstep(.80,.86,n3(p*vec3(38,24,38)+3.));c=mix(c,vec3(.20,.13,.07),sc*det*.7);rough=.5;spec=.05;
 }else if(m==5||m==24){metal=m==5?.92:.72;rough=m==5?.30:.55;float s=n3(p*vec3(9)),k=n3(p*55.);c*=.78+.26*s;rough+=.18*k*det;bump+=(vec3(n3(p*21.),n3(p*21.+4.),n3(p*21.+8.))-.5)*.10*det;c=mix(c,vec3(.16,.075,.03),smoothstep(.72,.95,n3(p*13.+2.))*(m==24?.6:.16));
 }else if(m==18){metal=.95;rough=.32;c=lin(vec3(.95,.72,.30))*(.6+.6*dot(vC.rgb,vec3(.5)))*(.86+.2*n3(p*30.));
 }else if(m==7){c*=.70+.36*n3(p*11.)+.22*n3(p*95.)*max(fin,.3);rough=.58;spec=.045;bump+=(vec3(n3(p*140.),n3(p*140.+3.),n3(p*140.+7.))-.5)*.28*fin;
 }else if(m==1){c*=.92+.12*n3(p*36.)+.07*n3(p*220.)*fin;rough=.52;spec=.032;trans=.18;
 }else if(m==20){float g=n3(p*vec3(210,26,210));c*=.62+.72*g*max(fin,.4)+.12;rough=.5;bump+=(vec3(g)-.5)*vec3(.5,0,.5)*fin;
 }else if(m==21){c*=.80+.24*n3(p*6.)+.16*n3(p*vec3(120,30,120))*max(fin,.2);rough=.55;spec=.04;
 }else if(m==16){float lf=n3(p*vec3(9.,13.,9.)+seed*9.);c*=.40+.30*n3(p*3.+seed*30.)+.42*smoothstep(.25,.8,lf)*(1.-.6*fin);c=mix(c,c*vec3(.68,.74,.95),1.-uGround);bump+=(vec3(n3(p*8.),n3(p*8.+3.),n3(p*8.+7.))-.5)*.9*(1.-fin);c=mix(c,c*vec3(1.35,1.02,.55),fract(seed*5.3)*.30);trans=.55;rough=.62;spec=.03;
 }else if(m==17){emis=1.;float fl=.86+.14*sin(uTime*11.+p.x*7.+seed*40.)*sin(uTime*7.3+p.y*9.);c*=2.1*fl;
 }else if(m==22){rough=.10;spec=.06;}
 N=normalize(N+bump);
 vec3 L=uSun,H=normalize(L+V);float nl=dot(N,L),sh=shadow(vW,normalize(gl_FrontFacing?vN:-vN));
 float dif=trans>0.?max((nl+trans)/(1.+trans),0.):max(nl,0.);
 vec3 sunC=vec3(2.02,1.74,1.34);
 vec3 col=c*(1.-metal)*(sunC*dif*sh*mix(ao,1.,.55)+amb(N)*ao*1.12);
 col+=rim*pow(1.-max(dot(N,V),0.),3.2)*(.35+.65*sh)*ao;
 if(m==16)col+=c*vec3(1.1,1.25,.35)*pow(max(dot(-V,L),0.),3.)*sh*.9;
 vec3 F0=mix(vec3(spec),c,metal);float nh=max(dot(N,H),0.),a=rough*rough,a2=a*a,dn=nh*nh*(a2-1.)+1.;float D=a2/(3.14159*dn*dn);float fr=pow(1.-max(dot(N,V),0.),5.);
 col+=min(D*.25/max(.15,mix(max(nl,0.)*max(dot(N,V),0.),1.,.35)),18.)*F0*max(nl,0.)*sunC*sh;
 vec3 r=reflect(-V,N);col+=mix(mix(vec3(.13,.12,.09),sky(r)*1.05,smoothstep(-.25,.35,r.y)),amb(r),rough)*(F0+(max(vec3(1.-rough),F0)-F0)*fr)*ao*(metal>0.?1.25:m==16?.12:.8);
 col=mix(col,c,emis);
 col=mix(col,vec3(1.,.93,.85),vI.z*.07);col=mix(col,uTint.rgb,uTint.a);
 o=vec4(finish(col,vW),uAlpha);
}`;

// Silhouette des unités cachées derrière un bâtiment.
export const silFS = `#version 300 es
precision highp float;precision highp int;
in vec3 vW,vN,vR,vRN;in vec4 vC;flat in ivec2 vM;flat in vec4 vI;flat in vec3 vX;out vec4 o;
${COMMON}
void main(){vec3 N=normalize(vN),V=normalize(uEye-vW);float r=pow(1.-abs(dot(N,V)),1.6);
 vec3 c=vI.x>.5&&vI.x<1.5?vec3(1.,.34,.24):vec3(.45,.80,1.);float k=smoothstep(.25,.75,abs(fract((gl_FragCoord.x+gl_FragCoord.y)/7.)*2.-1.));
 // Hachures claires : lisibles même sur un toit de la même couleur.
 o=vec4(mix(c,vec3(1.),max(r*.8,k*.72)),.72+.26*r);}`;

export const terrVS = (depth) => `#version 300 es
precision highp float;layout(location=0)in vec3 aP;layout(location=1)in vec4 aN;layout(location=2)in vec4 aS;
${COMMON}out vec3 vW,vN;out vec4 vS;void main(){vW=aP;vN=aN.xyz;vS=aS;gl_Position=${depth ? 'uLVP' : 'uVP'}*vec4(aP,1.);}`;
export const terrFS = `#version 300 es
precision highp float;in vec3 vW,vN;in vec4 vS;out vec4 o;
${COMMON}${NOISE}${LIGHT}
void main(){
 vec2 p=vW.xz;vec3 N=normalize(vN);float px=length(fwidth(p)),det=1.-smoothstep(.02,.16,px),fin=1.-smoothstep(.002,.018,px);
 float a=fbm2(p*.11),b=fbm2(p*.55+9.),d=n2(p*3.7),e=n2(p*17.);
 vec3 g=mix(vec3(.046,.088,.025),vec3(.105,.134,.042),a);g=mix(g,vec3(.190,.180,.066),smoothstep(.52,.80,b)*.55);g*=.70+.34*d+.28*e*max(det,.3);
 if(fin>0.){float s=n2(vec2(p.x*85.+n2(p*9.)*9.,p.y*24.))*n2(vec2(p.x*31.,p.y*95.+n2(p*7.)*9.));g*=mix(1.,.55+1.6*s,fin);}
 float peb=smoothstep(.70,.80,n2(p*8.5+3.));
 vec3 di=mix(vec3(.165,.112,.060),vec3(.255,.185,.108),b)*(.66+.36*d+.28*e);di=mix(di,vec3(.27,.25,.215)*(.7+.5*e),peb*.55*max(det,.25));
 vec3 fo=mix(vec3(.060,.062,.022),vec3(.130,.088,.036),b)*(.62+.45*d+.45*e);fo=mix(fo,vec3(.23,.115,.035),smoothstep(.70,.82,n2(p*13.))*.5*det);
 vec3 sa=vec3(.36,.29,.18)*(.78+.2*d+.18*e);
 float k=(b-.5)*.55+(e-.5)*.30;
 vec3 c=mix(g,fo,smoothstep(.30,.72,vS.r+k*.7));float dd=smoothstep(.34,.62,vS.g+k);c=mix(c,di,dd);c=mix(c,sa,smoothstep(.30,.62,vS.b+k*.6));
 float wet=smoothstep(-.12,-.34,vW.y);c*=mix(1.,.42,wet);
 vec3 bp=vec3(n2(p*9.)-n2(p*9.+vec2(.35,0)),0.,n2(p*9.)-n2(p*9.+vec2(0,.35)))*.55*det+vec3(n2(p*38.)-n2(p*38.+vec2(.4,0)),0.,n2(p*38.)-n2(p*38.+vec2(0,.4)))*.45*fin;N=normalize(N+bp);
 float sh=shadow(vW,vec3(0,1,0));vec3 col=c*(vec3(2.02,1.74,1.34)*max(dot(N,uSun),0.)*sh+amb(N)*1.05*vS.a);
 o=vec4(finish(col,vW),1.);}`;

export const waterVS = `#version 300 es
precision highp float;layout(location=0)in vec2 aP;${COMMON}out vec3 vW;void main(){vW=vec3(aP.x,-.24,aP.y);gl_Position=uVP*vec4(vW,1.);}`;
export const waterFS = `#version 300 es
precision highp float;in vec3 vW;out vec4 o;${COMMON}${NOISE}${LIGHT}uniform sampler2D uH;
float wv(vec2 p){return n2(p*1.3+uTime*.35)*.6+n2(p*2.9-uTime*.5)*.3+n2(p*7.+uTime*.8)*.12;}
void main(){vec2 p=vW.xz;float h=texture(uH,(p*2.+.5)/257.).r,dep=-.24-h;if(dep<0.)discard;
 float e=.12;vec3 N=normalize(vec3(wv(p)-wv(p+vec2(e,0)),.55+uGround*.25,wv(p)-wv(p+vec2(0,e))));vec3 V=normalize(uEye-vW);
 float f=.04+.96*pow(1.-max(dot(N,V),0.),5.);vec3 r=reflect(-V,N);r.y=abs(r.y);
 vec3 c=mix(vec3(.085,.21,.185),vec3(.016,.075,.12),smoothstep(0.,.55,dep));float sh=shadow(vW,vec3(0,1,0));
 c=c*(vec3(1.5,1.4,1.15)*sh*.7+.45);c=mix(c,sky(r),f*.85+.06);c+=vec3(2.6,2.2,1.6)*pow(max(dot(r,uSun),0.),220.)*sh;
 float fo=smoothstep(.10,.0,dep+(n2(p*5.+uTime*.4)-.5)*.10);c=mix(c,vec3(.72,.77,.74),fo*.6);
 o=vec4(finish(c,vW),mix(.55,.95,smoothstep(0.,.45,dep)));}`;

export const skyVS = `#version 300 es
precision highp float;out vec2 q;void main(){q=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(q,.99999,1.);}`;
export const skyFS = `#version 300 es
precision highp float;in vec2 q;out vec4 o;${COMMON}${NOISE}${LIGHT}uniform mat4 uIVP;
void main(){vec4 a=uIVP*vec4(q,1.,1.);vec3 d=normalize(a.xyz/a.w-uEye);vec3 c=sky(d);
 if(d.y>0.){vec2 p=d.xz/(d.y+.16)*1.6+uTime*.006;float n=fbm2(p)+.35*fbm2(p*3.1)-.12;float k=smoothstep(.50,.80,n);c=mix(c,mix(vec3(.62,.66,.72),vec3(1.25,1.2,1.12),smoothstep(.9,.5,n)),k*smoothstep(.02,.22,d.y)*.85);}
 float an=atan(d.z,d.x);for(int i=0;i<3;i++){float fi=float(i);float hl=.018+.040*(2.-fi)*.5+.045*n2(vec2(an*(4.+fi*3.)+fi*11.,fi))+.012*n2(vec2(an*(23.+fi*17.),fi));c=mix(c,mix(vec3(.42,.52,.62),vec3(.20,.29,.22),fi*.42),smoothstep(hl+.003,hl-.003,d.y));}
 c=mix(uHaze,c,smoothstep(-.02,.09,d.y)*.75+.25*step(0.,d.y));o=vec4(tone(c),1.);}`;

// Décalques au sol : anneaux de sélection, marqueurs d'ordre, cases de placement, pointillés.
export const decVS = `#version 300 es
precision highp float;layout(location=5)in vec4 i0;layout(location=6)in vec4 i1;layout(location=7)in vec4 i2;${COMMON}uniform sampler2D uH;out vec2 q;out vec3 vW;flat out vec4 vC;flat out vec4 vK;
void main(){vec2 u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=u;vec2 s=i0.zw*u;float c=cos(i2.z),n=sin(i2.z);vec2 w=i0.xy+vec2(s.x*c-s.y*n,s.x*n+s.y*c);
 vW=vec3(w.x,max(texture(uH,(w*2.+.5)/257.).r,-.22)+.05+i2.w,w.y);gl_Position=uVP*vec4(vW,1.);gl_Position.z-=.0006*gl_Position.w*(1.-uGround*.8);vC=i1;vK=vec4(i2.xy,i0.zw);}`;
export const decFS = `#version 300 es
precision highp float;in vec2 q;in vec3 vW;flat in vec4 vC;flat in vec4 vK;out vec4 o;
void main(){float a=0.;int k=int(vK.x);
 if(k==0){float d=length(q),w=max(fwidth(d)*1.5,.07);a=smoothstep(1.,1.-w*.6,d)*smoothstep(1.-w*2.4,1.-w*1.6,d)+(1.-d)*step(d,1.)*.12;}
 else if(k==1){vec2 e=(1.-abs(q))*vK.zw;float m=min(e.x,e.y),l=max(e.x,e.y);float w=max(fwidth(m)*2.,.07);a=(1.-smoothstep(w,w*1.4,m))*(1.-smoothstep(.75,.85,l));a=max(a,(1.-smoothstep(0.,.5,m))*.16);}
 else if(k==2){vec2 e=(1.-abs(q));float m=min(e.x,e.y);a=m<.08?.9:.42;}
 else if(k==3){float d=length(q);a=smoothstep(1.,.75,d);}
 else {float d=length(q);a=smoothstep(1.,0.,d)*.6;}
 a*=vC.a;if(a<.01)discard;o=vec4(pow(vC.rgb,vec3(.9)),a);}`;

export const parVS = `#version 300 es
precision highp float;layout(location=5)in vec4 i0;layout(location=6)in vec4 i1;layout(location=7)in vec4 i2;${COMMON}uniform vec3 uR,uU;out vec2 q;out vec3 vW;flat out vec4 vC;flat out vec2 vK;
void main(){vec2 u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=u;float c=cos(i2.y),s=sin(i2.y);vec2 r=vec2(u.x*c-u.y*s,u.x*s+u.y*c)*i0.w;vW=i0.xyz+uR*r.x+uU*r.y;vC=i1;vK=i2.xz;gl_Position=uVP*vec4(vW,1.);}`;
export const parFS = `#version 300 es
precision highp float;in vec2 q;in vec3 vW;flat in vec4 vC;flat in vec2 vK;out vec4 o;${COMMON}${NOISE}${LIGHT}
void main(){float d=length(q);if(d>1.)discard;float a=vC.a;vec3 c=lin(vC.rgb);
 if(vK.x<.5){float n=n2(q*2.2+vK.y*17.)*.6+n2(q*5.+vK.y*9.)*.4;a*=smoothstep(1.,.15,d+(n-.5)*.7);c*=.75+.5*n;}
 else if(vK.x<1.5){a*=smoothstep(1.,.2,d);c*=2.6;}else{a*=step(d,.8);c*=1.2;}
 o=vec4(finish(c,vW),a);}`;
