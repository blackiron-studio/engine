// Stable full-resolution geometry, independent of the temporal jitter sequence.
// Octahedral world normal, visible outline index and through-wall selection index.
export const ART_MASK_FRAG = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec2 vUV;
flat in vec4 vTint;
uniform sampler2D uMap;
uniform float uCutoff, uIndex;
out vec4 outColor;
void main(){
 if(uCutoff>=0. && texture(uMap,vUV).a*vTint.a<uCutoff) discard;
 vec3 n=vNormal/max(1.e-6,dot(abs(vNormal),vec3(1.)));
 if(n.z<0.)n.xy=(1.-abs(n.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0.),n.xy));
 outColor=vec4(n.xy*.5+.5,uIndex/255.,uIndex/255.);
}`;
export const ART_POST_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 uv;
out vec4 outColor;
uniform sampler2D sceneTex, maskTex, depthTex, lutTex;
layout(std140) uniform Art {vec4 p[244];};
vec3 normalOf(vec2 rg){
 vec2 a=rg*2.-1.;
 vec3 n=vec3(a,1.-abs(a.x)-abs(a.y));
 n.xy-=clamp(-n.z,0.,1.)*sign(n.xy);
 return normalize(n);
}
float axial(float d){
 float a=p[8].x,b=p[8].y;
 return p[8].z>.5?mix(a,b,d):a*b/max(.000001,mix(b,a,d));
}
vec3 world(vec2 tc,float z){
 vec4 q=mat4(p[10],p[11],p[12],p[13])*vec4(tc*2.-1.,z*2.-1.,1.);
 return q.xyz/q.w;
}
vec3 shade(vec3 c,vec2 tc){
 vec4 mask=texture(maskTex,tc);
 float d=texture(depthTex,tc).x;
 vec3 n=normalOf(mask.xy);
 vec2 px=1./vec2(textureSize(maskTex,0));
 if(p[8].w>.5 && d<1.){
   vec3 w=world(tc,d);
   float occ=0.,block=0.;
   float r=p[6].y,bias=p[6].w;
   mat4 vp=mat4(p[14],p[15],p[16],p[17]);
   vec4 center=vp*vec4(w,1.);
   float radius=.5*r*length(vec3(vp[0].y,vp[1].y,vp[2].y))/max(.0001,center.w);
   vec2 dir=vec2(1.,0.);
   for(int i=1;i<=8;i++){
     float t=float(i)/8.;
     if(p[7].w>0.){
       dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
       vec2 q=tc+dir*radius*t*vec2(px.x/px.y,1.);
       if(all(greaterThan(q,vec2(0.))) && all(lessThan(q,vec2(1.)))){
         float z=texture(depthTex,q).r;
         vec3 delta=world(q,z)-w;
         float l=length(delta);
         occ+=max(0.,dot(n,delta)-bias)/max(.00001,l)*pow(max(0.,1.-l/r),p[6].z);
       }
     }
     if(p[6].x>0. && dot(n,p[9].xyz)>.01){
       vec3 ray=w+p[9].xyz*(r*t)+n*bias;
       vec4 clip=vp*vec4(ray,1.);
       vec3 q=clip.xyz/max(.00001,clip.w)*.5+.5;
       if(all(greaterThan(q,vec3(0.))) && all(lessThan(q,vec3(1.)))){
         float z=texture(depthTex,q.xy).r;
         if(z<q.z && distance(world(q.xy,z),ray)<r*.55)
           block=max(block,pow(1.-t*.85,p[6].z));
       }
     }
   }
   c=mix(c,p[7].rgb,clamp(occ*p[7].w*.65+block*p[6].x,0.,1.));
 }
 int id=int(round(mask.b*255.)), hidden=int(round(mask.a*255.));
 if(id>0){
   int i=84+(id-1)*3;
   vec4 ink=p[i],s=p[i+1];
   float edge=0.;
   for(int k=0;k<8;k++){
     float a=3.14159265*.25*float(k);
     vec2 q=tc+vec2(cos(a),sin(a))*px*max(s.x,1.);
     vec4 neighbor=texture(maskTex,q);
     float dz=abs(axial(texture(depthTex,q).x)-axial(d))/max(.0001,axial(d));
     float dn=1.-dot(n,normalOf(neighbor.xy));
     if(abs(mask.b-neighbor.b)>.002 || dz>s.y || dn>s.z)edge=1.;
   }
   c=mix(c,ink.rgb,max(s.w,edge*ink.w*min(1.,s.x)));
 }
 if(hidden>0 && hidden!=id){
   int i=84+(hidden-1)*3;
   c=mix(c,p[i].rgb,p[i+2].x);
 }
 return c;
}
vec3 entry(ivec3 v,int size){return texelFetch(lutTex,ivec2(v.x+size*v.z,v.y),0).rgb;}
vec3 sliceAt(ivec3 a,ivec3 b,int z,int size,vec2 t){
 return mix(mix(entry(ivec3(a.xy,z),size),entry(ivec3(b.x,a.y,z),size),t.x),
            mix(entry(ivec3(a.x,b.y,z),size),entry(ivec3(b.xy,z),size),t.x),t.y);
}
float threshold(ivec2 xy){
 int mode=int(p[1].w);
 if(mode==0)return 0.;
 if(mode==3){
   int index=(xy.x&15)+(xy.y&15)*16;
   return (p[180+index/4][index%4]+.5)/256.-.5;
 }
 int rank=0,steps=mode+1;
 for(int k=0;k<3;k++){
   if(k>=steps)break;
   int x=(xy.x>>k)&1,y=(xy.y>>k)&1;
   rank=4*rank+2*(x^y)+y;
 }
 return (float(rank)+.5)/(mode==1?16.:64.)-.5;
}
void main(){
 ivec2 at=ivec2(gl_FragCoord.xy);
 vec2 tc=uv;
 if(p[19].w>0.){
   vec2 v=uv*2.-1.;
   tc+=v*dot(v,v)*.08*p[19].w;
   if(any(lessThanEqual(tc,vec2(0.)))||any(greaterThanEqual(tc,vec2(1.)))){outColor=vec4(0.,0.,0.,1.);return;}
 }
 vec3 c=texture(sceneTex,tc).rgb;
 if(p[19].x>.5)c=shade(c,tc);
 float l=dot(c,vec3(.2126,.7152,.0722));
 vec3 weights=vec3(max(0.,1.-2.*l),1.-abs(2.*l-1.),max(0.,2.*l-1.));
 c=mix(vec3(l),c,p[0].y)*(p[3].rgb*weights.x+p[4].rgb*weights.y+p[5].rgb*weights.z);
 c=clamp((c-.5)*p[0].x+.5,0.,1.);
 int size=int(p[0].w);
 if(size>1){
   vec3 q=c*float(size-1),t=fract(q);
   ivec3 a=ivec3(q),b=min(a+1,ivec3(size-1));
   c=mix(c,mix(sliceAt(a,b,a.z,size,t.xy),sliceAt(a,b,b.z,size,t.xy),t.z),p[18].y);
 }
 float grain=fract(52.982*fract(dot(vec2(at),vec2(.06711056,.00583715))))-.5;
 c+=grain*p[0].z;
 if((at.y&1)==1)c*=1.-p[19].y;
 if(p[19].z>0.){vec3 phosphor=vec3(1.-p[19].z);phosphor[at.x%3]=1.;c*=phosphor;}
 float offset=threshold(at)*p[2].x*dot(weights,p[2].yzw);
 if(p[1].x>0.)c=floor(c*p[1].xyz+.5+offset)/p[1].xyz;
 else c+=offset*(p[18].x>0.?.125:1./255.);
 if(p[18].x>0.){
   float best=1.e6;
   vec3 match=c;
   for(int i=0;i<64;i++){
     if(float(i)>=p[18].x)break;
     vec3 delta=c-p[20+i].rgb;
     float cost=dot(delta*delta,vec3(.3,.59,.11));
     if(cost<best){best=cost;match=p[20+i].rgb;}
   }
   c=match;
 }
 outColor=vec4(clamp(c,0.,1.),1.);
}`;
