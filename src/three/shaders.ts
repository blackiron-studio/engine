const SKIN_VERTEX = `
layout(location=10) in vec4 aBones;
layout(location=11) in vec4 aWeights;
uniform highp sampler2D uBones;
uniform bool uSkinned;
mat4 palette(int j,int col){
  return mat4(texelFetch(uBones,ivec2(col,j),0),texelFetch(uBones,ivec2(col+1,j),0),
              texelFetch(uBones,ivec2(col+2,j),0),texelFetch(uBones,ivec2(col+3,j),0));
}
vec3 deform(vec3 a,bool normal){
  if(!uSkinned)return a;
  vec3 p=vec3(0.);
  for(int i=0;i<4;i++){
    if(aWeights[i]<=0.)continue;
    int j=int(aBones[i]);
    p+=aWeights[i]*(normal?transpose(mat3(palette(j,4)))*a:(palette(j,0)*vec4(a,1.)).xyz);
  }
  return normal?normalize(p):p/dot(aWeights,vec4(1.));
}
`;
// Both passes must bend the same vertices, including near and projector shadows.
const WORLD_MOTION = `
uniform vec3 uMotion, uWind;
uniform vec4 uObstacle;
uniform float uGrass;
vec3 displace(vec3 p){
 float t=uMotion.x;
 if(uMotion.y!=0. || uGrass>0.){
   float flex=max(aPosition.y+.5,0.);
   if(uGrass>0.){
     // Every five consecutive vertices share a GPU-generated root offset and growth factor.
     // The patch transform and blade ID are stable across batching and draw order changes.
     vec2 id=aModel[3].xz;
     float seed=fract(dot(id,vec2(.1823,.6345))+float(gl_VertexID/5)*.618034);
     vec2 jitter=fract(vec2(seed,seed+.39)*vec2(23.79,11.67))-.5;
     p.xz+=jitter*.34*vec2(length(aModel[0].xz),length(aModel[2].xz));
     float growth=.72+.56*seed;
     p.y=aModel[3].y+(p.y-aModel[3].y)*growth;
     flex=aUV.y*aUV.y*growth;
     vec2 delta=p.xz-uObstacle.xz;
     float r=length(delta);
     if(uObstacle.w>0.){
       float bend=flex*(1.-smoothstep(.0,uObstacle.w,r))*(1.-smoothstep(.25,1.3,abs(p.y-uObstacle.y)));
       p.xz+=delta/max(.05,r)*bend*.33;
       p.y-=bend*.16;
     }
   }
   vec2 wave=vec2(sin(t*1.7+p.z*.7+p.x),cos(t+p.x*.6));
   float gust=.5+.5*sin(dot(p.xz,vec2(.41,.37))-t*1.8+wave.x*.55);
   p.xz+=uMotion.y*flex*(wave*.47+uWind.xy*(.38+uWind.z*gust*.58));
 }
 if(uMotion.z!=0.){
   p.y+=uMotion.z*(sin(p.x*2.+t)*.6+cos(p.z*3.+t*1.4)*.4+.16*sin(dot(p.xz,vec2(4.,2.))-t*1.8));
 }
 return p;
}
`;
export const MESH3D_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
${SKIN_VERTEX}
layout(location=1) in vec3 aNormal;
layout(location=7) in vec2 aUV;
out vec2 vUV;
layout(location=12) in vec2 aUV1;
out vec2 vUV1;
layout(location=2) in mat4 aModel;
layout(location=6) in vec4 aTint;
layout(location=8) in float aGlow;
layout(location=9) in vec4 aUVRect;
uniform highp int uShading;
uniform mat4 uViewProjection;
${WORLD_MOTION}
uniform mat4 uLightMatrix;
uniform vec3 uEye, uRight, uUp;
uniform vec2 uDrift;
uniform float uParticle;
out vec3 vPosition;
out vec3 vNormal;
out vec4 vShadow;
flat out vec4 vTint;
flat out float vGlow;
void main(){
  vec4 world=vec4(displace((aModel*vec4(deform(aPosition,false),1.0)).xyz),1.);
  if(uParticle>0.){
    bool rain=uParticle<1.5;
    float t=uMotion.x, phase=aPosition.z*31.;
    vec3 span=vec3(31.,23.,31.);
    vec3 travel=vec3(uDrift.x,-(rain?16.:1.2)*(1.+aPosition.x*.26)*t,uDrift.y);
    if(!rain)travel.xz+=vec2(sin(phase+t),cos(phase+t*1.7))*.53;
    vec3 center=mod(aPosition*span+travel-uEye+span*.5,span)-span*.5;
    float fade=1.-smoothstep(.33,.5,max(max(abs(center.x)/span.x,abs(center.y)/span.y),abs(center.z)/span.z));
    float size=fade*smoothstep(.6,2.,length(center))*(.7+aPosition.y*.6);
    vec2 quad=aUV-.5;
    vec3 extent=rain?uRight*quad.x*.014+vec3(-uWind.x/16.,1.,-uWind.y/16.)*quad.y*.46
      :uRight*quad.x*.085+uUp*quad.y*.084*(.75+.25*cos(t*4.+phase));
    world=vec4(uEye+center+extent*size,1.);
  }
  vPosition=world.xyz;
  vUV=aUVRect.xy+aUV*aUVRect.zw;
  vTint=aTint;vUV1=aUV1;
  vGlow=aGlow;
  if(uShading==2){
    vNormal=vec3(0.0);
    vShadow=vec4(0.0);
  }else{
    vNormal=transpose(inverse(mat3(aModel)))*deform(aNormal,true);
    vShadow=uLightMatrix*world;
  }
  gl_Position=uViewProjection*world;
}
`;
export const DEPTH3D_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
${SKIN_VERTEX}
layout(location=7) in vec2 aUV;
out vec2 vUV;
layout(location=2) in mat4 aModel;
layout(location=9) in vec4 aUVRect;
uniform mat4 uViewProjection;
${WORLD_MOTION}
void main(){vUV=aUVRect.xy+aUV*aUVRect.zw;gl_Position=uViewProjection*vec4(displace((aModel*vec4(deform(aPosition,false),1.0)).xyz),1.);}
`;
export const DEPTH3D_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uAlphaCutoff;
uniform float uOpacity;
void main(){if(uAlphaCutoff>=0.0 && (uHasMap>0.5 ? texture(uMap,vUV).a : 1.0)*uOpacity<uAlphaCutoff)discard;}
`;
export const MESH3D_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
in vec3 vPosition;
in vec2 vUV1;
in vec3 vNormal;
in vec4 vShadow;
flat in vec4 vTint;
flat in float vGlow;
layout(location=0) out vec4 outColor;
uniform sampler2D uOcclusion, uDetail, uBounce, uTerrain;
uniform vec2 uBank;
uniform float uParticle, uGrass, uFieldSize;
uniform vec2 uRain;
uniform sampler2D uSurfaceField;
float hashCell(vec2 p){
 vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));
 v+=dot(v,v.yzx+33.33);
 return fract((v.x+v.y)*v.z);
}
float variation(vec2 p){
 vec2 a=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hashCell(a),hashCell(a+vec2(1.,0.)),f.x),
            mix(hashCell(a+vec2(0.,1.)),hashCell(a+1.),f.x),f.y);
}
uniform float uField, uFieldGain;
uniform vec3 uSurface;
uniform vec3 uMotion;
#ifdef HDR
layout(location=1) out vec4 outSurface;
uniform highp sampler2D uClusters;
uniform vec4 uBounds;
uniform vec4 uViewZ;
uniform sampler2D uProbe;
uniform float uProbeGain;
uniform highp sampler2DShadow uNearShadow;
uniform mat4 uNearMatrix;
uniform float uCascade;
uniform highp sampler2DShadow uProjector;
uniform mat4 uLens;
uniform vec4 uSource;
uniform vec3 uPower;
#endif
uniform vec3 uColor;
uniform float uRoughness;
uniform float uMetallic;
uniform vec3 uEmissive;
uniform float uOpacity;
uniform highp int uShading;
uniform float uToneMapped;
uniform vec3 uLobe;
uniform float uLambertAmbient;
uniform float uLambertDiffuse;
uniform vec3 uEye;
uniform vec3 uAmbient;
uniform vec3 uGround;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uCurve;
uniform vec4 uAir; // uniform extinction, layer density, base height, height falloff
uniform vec4 uAirLight; // solar scatter and orthographic view direction
uniform float uExposure;
uniform int uPointCount;
uniform vec4 uPointPositionRange[8];
uniform vec3 uPointColor[8];
uniform highp sampler2DShadow uShadow;
uniform float uShadowEnabled;
uniform float uShadowTexel;
uniform float uShadowBias;
uniform float uReceiveShadow;
#ifdef LOCAL_LIGHTS
vec4 lightCone;
#ifdef HDR
float lightTile;
uniform highp sampler2DShadow uLocalShadow;
uniform mat4 uLocalMatrix[16];
uniform float uLocalTexel[6];
uniform vec2 uLocalStep;
#else
uniform vec4 uPointCone[8];
#endif
#endif
#ifdef CASCADES
uniform mat4 uSunMatrix[4];
uniform vec4 uSunRect[4], uSunInfo[4];
uniform vec2 uSunEdge;
uniform int uSunCount;
#endif
uniform sampler2D uMap;
uniform sampler2D uNormalMap;
uniform sampler2D uMetallicRoughnessMap;
uniform sampler2D uEmissiveMap;
uniform vec4 uMaps;
uniform float uAlphaCutoff;
uniform float uBlendAlpha;
float surfaceAlpha;
float roughness;
float metallic;
vec3 emission;
const float PI=3.14159265359;
vec3 linearColor(vec3 c){return pow(c,vec3(2.2));}
vec3 strand;
// Keep the diffuse response independent of specular, texture detail and emission.
uniform vec4 uArt[16];
vec3 diffuseResponse(float nl){
 if(uArt[3].x==0.)return vec3(nl);
 float levels=uArt[0].x-1.;
 float x=nl;
 if(levels>0.){
   float t=x*levels,w=max(.00001,.5*uArt[0].y);
   x=(floor(t)+smoothstep(.5-w,.5+w,fract(t)))/levels;
 }
 vec3 k=vec3(1.);
 if(uArt[3].y>1.){
   float t=x*(uArt[3].y-1.);
   int i=min(int(t),int(uArt[3].y)-2);
   k=mix(uArt[4+i].rgb,uArt[5+i].rgb,t-float(i));
 }
 return x*k;
}
float shadow(vec3 N);
vec3 accents(vec3 c,vec3 n,vec3 v){
 if(uArt[3].x==0.)return c;
 float key=max(0.,dot(n,uSunDirection))*shadow(n);
 vec3 tint=mix(uArt[2].rgb,vec3(1.),key);
 float rim=pow(clamp(1.-dot(n,v),0.,1.),uArt[2].w);
 return max(vec3(0.),(c-.18)*uArt[0].w+.18)*tint+rim*uArt[1].rgb*uArt[1].w;
}
vec3 brdf(vec3 N,vec3 V,vec3 L,vec3 radiance,vec3 base){
  float nl=max(dot(N,L),0.0),nv=max(dot(N,V),0.001);
  if(nl<=0.0 && uLobe.x!=1.)return vec3(0.0);
  vec3 H=(V+L)/max(length(V+L),1.e-5);
  float nh=max(dot(N,H),0.0),vh=max(dot(V,H),0.0);
  float a=max(0.045,roughness*roughness),a2=a*a;
  float denom=nh*nh*(a2-1.0)+1.0;
  float D=a2/(PI*denom*denom);
  float k=(roughness+1.0)*(roughness+1.0)/8.0;
  float G=(nv/(nv*(1.0-k)+k))*(nl/(nl*(1.0-k)+k));
  vec3 F0=mix(vec3(0.04),base,metallic);
  // Rounding can push the cosine past 1 where the light sits at the eye, and a negative base is NaN.
  vec3 F=F0+(1.0-F0)*pow(max(0.0,1.0-vh),5.0);
  vec3 spec=D*G*F/max(4.0*nv*nl,0.001);
  vec3 diffuse=(1.0-F)*(1.0-metallic)*base/PI;
  vec3 lit=(diffuse+spec)*nl;
  if(uArt[3].x>0.)lit=diffuse*diffuseResponse(nl)+spec*nl*uArt[0].z;
  if(uLobe.x==1.){
    // Wrapped diffuse and wavelength-dependent Beer attenuation through thin tissue.
    float mu=dot(N,L);
    vec3 tr=exp(-vec3(1.0,3.8,6.0)*uLobe.z/max(.25,-mu));
    float wrap=max(0.,(mu+.44)/1.44)/1.44;
    lit+=uLobe.y*diffuse*(wrap-nl+max(-mu,0.)*tr);
  }else if(uLobe.x==2.){
    float a1=dot(strand,H)+.12, a2=a1-.34;
    float width=.065+.31*roughness;
    float primary=exp(-a1*a1/(width*width))/width;
    float secondary=exp(-a2*a2/(2.*width*width))/width;
    lit=mix(lit,nl*(diffuse+(.19*primary+base*.32*secondary)/PI),uLobe.y);
  }else if(uLobe.x==3.){
    float inv=1./max(roughness,.12);
    float sheen=(2.+inv)*pow(max(1.-nh*nh,0.),.5*inv)/(2.*PI);
    lit+=uLobe.y*sqrt(base)*sheen*nl/max(.01,4.*(nl+nv-nl*nv));
  }
  return lit*radiance;
}
#ifdef CASCADES
vec3 inCascade(int i,vec3 N){
  float slope=1.-max(0.,dot(N,uSunDirection));
  return (uSunMatrix[i]*vec4(vPosition+N*uSunInfo[i].x*(.5+1.5*slope),1.)).xyz;
}
float sampleCascade(int i,vec3 q){
  vec2 uv=(q.xy*.5+.5)*uSunRect[i].zw+uSunRect[i].xy;
  float z=q.z*.5+.5-uSunInfo[i].y;
  if(uShadowTexel==0.)return texture(uShadow,vec3(uv,z));
  vec2 d=.6666667*uShadowTexel*vec2(1.,-1.);
  return .25*(texture(uShadow,vec3(uv+d.xx,z))+texture(uShadow,vec3(uv+d.xy,z))
             +texture(uShadow,vec3(uv+d.yx,z))+texture(uShadow,vec3(uv+d.yy,z)));
}
float farShadow(vec3 N){
  if(uShadowEnabled<.5||uReceiveShadow<.5)return 1.;
  for(int i=0;i<4;i++){
    if(i>=uSunCount)break;
    vec3 q=inCascade(i,N);
    float e=max(abs(q.x),abs(q.y));
    if(e>=uSunEdge.y||q.z>=1.)continue;
    float lit=sampleCascade(i,q),fade=smoothstep(uSunEdge.x,uSunEdge.y,e);
    if(fade>0.)lit=mix(lit,i+1<uSunCount?sampleCascade(i+1,inCascade(i+1,N)):1.,fade);
    return lit;
  }
  return 1.;
}
#else
float farShadow(vec3 N){
  if(uShadowEnabled<0.5||uReceiveShadow<0.5)return 1.0;
  vec3 p=vShadow.xyz/vShadow.w*0.5+0.5;
  if(p.z<=0.0||p.z>=1.0||any(lessThan(p.xy,vec2(0.0)))||any(greaterThan(p.xy,vec2(1.0))))return 1.0;
  float bias=max(uShadowBias*(1.0-dot(N,uSunDirection)),uShadowBias*0.25);
  if(uShadowTexel==0.0)return texture(uShadow,vec3(p.xy,p.z-bias));
  // Four bilinear comparisons cover the old 3x3 footprint at texel centres,
  // with continuous interpolation between samples as silhouettes move.
  vec2 stepUV=vec2(0.6666667,-0.6666667)*uShadowTexel;
  float refZ=p.z-bias;
  return 0.25*(texture(uShadow,vec3(p.xy+stepUV.xx,refZ))
              +texture(uShadow,vec3(p.xy+stepUV.xy,refZ))
              +texture(uShadow,vec3(p.xy+stepUV.yx,refZ))
              +texture(uShadow,vec3(p.xy+stepUV.yy,refZ)));
}
#endif
float shadow(vec3 N){
 float lit=farShadow(N);
 #ifdef HDR
 if(uCascade>.5 && uReceiveShadow>.5){
   vec3 q=(uNearMatrix*vec4(vPosition,1.)).xyz*.5+.5;
   float fade=smoothstep(.4,.5,max(abs(q.x-.5),abs(q.y-.5)));
   if(q.z>0. && q.z<1. && fade<1.)lit=mix(texture(uNearShadow,q-vec3(0.,0.,uShadowBias*.45)),lit,fade);
 }
 #endif
 return lit;
}
bool pointData(int i,out vec3 delta,out float range,out vec3 radiance){
 #ifdef HDR
 if(i>=uPointCount)return false;
 ivec2 tile=ivec2(gl_FragCoord.xy*uBounds.xy);
 int slice=int(clamp(log2(max(1.,dot(uViewZ,vec4(vPosition,1.))*uBounds.z))*uBounds.w,0.,7.));
 int id=int(texelFetch(uClusters,ivec2(tile.x*6+i/4,4+slice*9+tile.y),0)[i%4])-1;
 if(id<0)return false;
 vec4 pr=texelFetch(uClusters,ivec2((id%32)*2,id/32),0);
 #ifdef LOCAL_LIGHTS
 vec4 power=texelFetch(uClusters,ivec2((id%32)*2+1,id/32),0);
 radiance=power.rgb;
 lightTile=power.a;
 lightCone=texelFetch(uClusters,ivec2(64+id%32,id/32),0);
 #else
 radiance=texelFetch(uClusters,ivec2((id%32)*2+1,id/32),0).rgb;
 #endif
 #else
 if(i>=uPointCount||i>=8)return false;
 vec4 pr=uPointPositionRange[i];
 radiance=uPointColor[i];
 #ifdef LOCAL_LIGHTS
 lightCone=uPointCone[i];
 #endif
 #endif
 delta=pr.xyz-vPosition;range=pr.w;return true;
}
#ifdef LOCAL_LIGHTS
#ifdef HDR
// Nine bilinear comparisons on a 3x3 grid, weighted like a tent: a soft edge about four texels wide.
float localShadow(vec3 N,vec3 L,float dist){
 if(lightTile<.5||uReceiveShadow<.5)return 1.;
 int tile=int(lightTile+.5)-1;
 float texel=dist*uLocalTexel[tile<4?tile:4+(tile-4)/6];
 if(tile>=4){
   vec3 a=abs(L);
   tile+=a.x>=a.y&&a.x>=a.z?(L.x<0.?0:1):a.y>=a.z?(L.y<0.?2:3):(L.z<0.?4:5);
 }
 vec3 at=vPosition+N*texel*(1.+2.*(1.-max(0.,dot(N,L))));
 vec4 clip=uLocalMatrix[tile]*vec4(at,1.);
 if(clip.w<=0.)return 1.;
 vec3 q=clip.xyz/clip.w;
 float sum=0.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)
   sum+=float((2-abs(x))*(2-abs(y)))*texture(uLocalShadow,vec3(q.xy+vec2(x,y)*uLocalStep,q.z));
 return sum/16.;
}
#endif
float localLight(vec3 N,vec3 L,float dist){
 float cone=clamp(lightCone.w-dot(lightCone.xyz,L),0.,1.);
 cone*=cone;
 #ifdef HDR
 if(cone>0.)cone*=localShadow(N,L,dist);
 #endif
 return cone;
}
#endif
vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}
// All modes finish in linear color so fog/post behavior stays consistent. Materials
// that bypass tone mapping also bypass exposure, preserving authored palette values.
// Analytic integral of an exponential layer. Start from the denser endpoint
// to keep the exponential bounded for steep rays and near-horizontal views.
vec3 atmosphere(vec3 color){
  // Chord length inside each sphere, clipped to the camera-to-surface segment.
  for(int i=0;i<4;i++){
    if(float(i)>=uArt[3].z)break;
    vec4 sphere=uArt[8+2*i],fog=uArt[9+2*i];
    vec3 r=vPosition-uEye;
    bool ortho=dot(uAirLight.yzw,uAirLight.yzw)>.5;
    float len=ortho?max(0.,dot(r,uAirLight.yzw)):length(r);
    vec3 dir=ortho?uAirLight.yzw:r/max(.0001,len);
    vec3 delta=sphere.xyz-vPosition;
    float t=-dot(delta,dir);
    float h=sqrt(max(0.,sphere.w*sphere.w-dot(delta,delta)+t*t));
    float chord=max(0.,min(len,t+h)-max(0.,t-h));
    color=mix(color,linearColor(fog.rgb),1.-exp(-chord*fog.w));
  }
  if(uAir.x<=0. && uAir.y<=0.)return color;
  vec3 ray=vPosition-uEye;
  bool parallel=dot(uAirLight.yzw,uAirLight.yzw)>.5;
  float dist=parallel?max(0.,dot(ray,uAirLight.yzw)):length(ray);
  vec3 dir=parallel?uAirLight.yzw:ray/max(.0001,dist);
  float startY=vPosition.y-dir.y*dist;
  float dh=abs(dir.y*dist)*uAir.w;
  float average=dh<.001?1.-.5*dh:(1.-exp(-dh))/dh;
  float density=uAir.y*exp(clamp((uAir.z-min(startY,vPosition.y))*uAir.w,-30.,10.));
  float opacity=1.-exp(-dist*(uAir.x+density*average));
  float phase=.5775/pow(max(.1225,1.4225-1.3*dot(dir,uSunDirection)),1.5);
  vec3 light=linearColor(uFogColor)+uSunColor*(uAirLight.x*.12*phase);
  return mix(color,light,opacity);
}
void finishColor(vec3 color){
  color=atmosphere(color);
  #ifdef HDR
  if(uToneMapped<.5){
    vec3 y=clamp(color,0.,.999);
    // Invert the display curve for authored palette materials.
    if(uCurve<1.5){
      vec3 a=2.51-2.43*y,b=.03-.59*y;
      color=(-b+sqrt(b*b+.56*a*y))/(2.*a*uExposure)+max(color-1.,vec3(0.));
    }else if(uCurve<2.5)color=y/((1.-y)*uExposure);
    else color=color/uExposure;
  }
  #else
  if(uToneMapped>0.5){
    vec3 x=max(vec3(0.),color*uExposure);
    color=uCurve<1.5?aces(x):(uCurve<2.5?x/(1.+x):min(x,vec3(1.)));
  }
  #endif
  float fog=1.0-exp(-uFogDensity*length(uEye-vPosition));
  color=mix(color,linearColor(uFogColor),clamp(fog,0.0,1.0));
  #ifndef HDR
  color=pow(max(color,vec3(0.0)),vec3(1.0/2.2));
  #endif
  outColor=vec4(color*surfaceAlpha,surfaceAlpha);
}
void main(){
  #ifdef HDR
  outSurface=vec4(0.);
  #endif
  vec4 texel=uMaps.x>0.5?texture(uMap,vUV):vec4(1.0);
  float alpha=texel.a*uOpacity*vTint.a;
  if(uParticle>0.){
    float r=length(vUV*2.-1.);
    alpha*=1.-smoothstep(.25,1.,r);
  }
  if(uAlphaCutoff>=0.0 && alpha<uAlphaCutoff)discard;
  surfaceAlpha=uBlendAlpha>0.5?alpha:1.0;
  vec4 mr=uMaps.z>0.5?texture(uMetallicRoughnessMap,vUV):vec4(1.0);
  roughness=clamp(uRoughness*mr.g,0.04,1.0);
  metallic=clamp(uMetallic*mr.b,0.0,1.0);
  emission=uEmissive*(uMaps.w>0.5?linearColor(texture(uEmissiveMap,vUV).rgb):vec3(1.0));
  vec3 palette=uColor*vTint.rgb*texel.rgb;
  float field=0.;
  if(uFieldSize>0.)field=texture(uSurfaceField,vPosition.xz/uFieldSize+.5).r;
  if(uBank.x>0.){
    vec3 axis=pow(abs(normalize(vNormal)),vec3(4.));
    axis/=max(.001,axis.x+axis.y+axis.z);
    vec3 cliff=texture(uTerrain,vPosition.zy*.37).rgb*axis.x+
               texture(uTerrain,vPosition.xz*.37).rgb*axis.y+
               texture(uTerrain,vPosition.xy*.37).rgb*axis.z;
    float slope=1.-abs(normalize(vNormal).y);
    float edge=vPosition.y-uBank.y+.19*(texel.g-.5);
    float beach=1.-smoothstep(-.2,.35,edge);
    float paint=max(field,max(smoothstep(.04,.26,slope),beach));
    palette=mix(palette,cliff*mix(vec3(1.),vec3(1.34,1.17,.82),beach),paint);
    roughness=mix(roughness,.41,beach);
  }
  if(uGrass>0.)palette*=mix(vec3(.32,.44,.28),vec3(1.26,1.18,.88),vUV.y);
  if(uMotion.z!=0. && uFieldSize>0.){
    float t=uMotion.x;
    vec2 p=vPosition.xz;
    float ripple=sin(p.x*6.+t*2.+cos(p.y*4.-t))+cos(p.y*5.+t+sin(p.x*3.+t));
    float depth=clamp(field+.044*ripple,0.,1.);
    float foam=(1.-smoothstep(.045,.18,depth))*(.54+.46*sin(depth*61.-t*3.+ripple));
    palette=mix(vec3(.32,.86,.79),palette,smoothstep(.03,.85,depth));
    palette+=vec3(.17,.24,.21)*pow(max(0.,.5*ripple),4.)*(1.-depth);
    palette=mix(palette,vec3(.91,.99,1.),foam);
    roughness=mix(roughness,.64,foam);
  }
  if(uSurface.y>0.)palette*=texture(uDetail,vUV*uSurface.y).rgb*2.;
  vec3 base=linearColor(palette);
  emission+=base*vGlow;
  // A uniform branch avoids normal, BRDF, point-light, and shadow work for unlit
  // markings, particles, and effects; this is not a final mix after all lighting.
  if(uShading==2){finishColor(base+emission);return;}
  vec3 N=normalize(vNormal);
  if(!gl_FrontFacing)N=-N;
  if(uGrass>0.)N=normalize(vec3(N.x*.6,abs(N.y)+.4,N.z*.6));
  strand=vec3(0.,1.,0.);
  if(uMaps.y>0.5 || uLobe.x==2.){
    vec3 dp1=dFdx(vPosition),dp2=dFdy(vPosition);
    vec2 duv1=dFdx(vUV),duv2=dFdy(vUV);
    vec3 T=dp1*duv2.y-dp2*duv1.y,B=-dp1*duv2.x+dp2*duv1.x;
    float det=duv1.x*duv2.y-duv1.y*duv2.x;
    if(abs(det)>0.000001 && dot(T,T)>0.000001 && dot(B,B)>0.000001){
      T=normalize(T*sign(det)); B=normalize(B*sign(det));
      strand=B;
      if(uMaps.y>0.5)N=normalize(mat3(T,B,N)*(texture(uNormalMap,vUV).xyz*2.0-1.0));
    }
  }
  if(uMotion.z!=0.){
    vec2 p=vPosition.xz;
    float t=uMotion.x;
    vec2 grad=1.2*vec2(cos(p.x*2.+t),-sin(p.y*3.+t*1.4))+vec2(.64,.32)*cos(dot(p,vec2(4.,2.))-t*1.8);
    grad+=.39*vec2(cos(p.y*13.+p.x*8.+t*3.),sin(p.x*11.+p.y*4.-t*2.));
    N=normalize(N-uMotion.z*vec3(grad.x,0.,grad.y));
  }
  if(uRain.x>0. && N.y>.45){
    vec2 p=vPosition.xz;
    float mask=variation(p*.65)*.7+variation(p*2.2)*.3;
    float pool=uRain.x*smoothstep(.32,.59,mask)*smoothstep(.55,.95,N.y);
    roughness=mix(roughness,.08,pool);
    base*=1.-pool*.36;
    N=normalize(mix(N,vec3(0.,1.,0.),pool*.65));
    if(uRain.y>0.){
      vec2 cell=p*1.85,d=fract(cell)-.5;
      float age=fract(uMotion.x*1.83+hashCell(floor(cell)));
      float ring=(length(d)-age*.43)*46.;
      vec2 slope=d*sin(ring)*exp(-abs(ring)*.49)*(1.-age)*uRain.y*pool*.85;
      N=normalize(N+vec3(slope.x,0.,slope.y));
    }
  }
  #ifdef HDR
  // Transparent fragments do not write depth. Preserve the underlying normal and gloss too.
  if(uBlendAlpha<.5){
    // Reserve the high bit for tissue, the remaining seven bits hold gloss.
    float bits=max(1.,round(127.*(1.-roughness)));
    if(uShading==0 && uLobe.x==1. && uLobe.y>0.)bits+=128.;
    outSurface=vec4(N*.5+.5,bits/255.);
  }
  #endif
  if(uShading==1){
    vec3 lighting=vec3(uLambertAmbient);
    lighting+=uLambertDiffuse*uSunColor*diffuseResponse(max(dot(N,uSunDirection),0.0))*shadow(N);
    for(int i=0;i<24;i++){
    vec3 delta,radiance;float range;
    if(!pointData(i,delta,range,radiance))break;
    float dist=length(delta);
    if(dist>=range)continue;
      float falloff=pow(clamp(1.0-pow(dist/range,4.0),0.0,1.0),2.0)/(1.0+dist*dist);
      #ifdef LOCAL_LIGHTS
      falloff*=localLight(N,delta/max(dist,.0001),dist);
      #endif
      lighting+=uLambertDiffuse*radiance*falloff*diffuseResponse(max(dot(N,delta/max(dist,0.0001)),0.0));
    }
    finishColor(accents(linearColor(palette*lighting),N,normalize(uEye-vPosition))+emission);
    return;
  }
  vec3 V=normalize(uEye-vPosition);
  vec3 hemi=mix(linearColor(uGround),linearColor(uAmbient),N.y*0.5+0.5);
  if(uField>0.){
    vec2 q=vPosition.xz/uField;
    hemi+=uFieldGain*texture(uBounce,q*.5+.5).rgb*(1.-smoothstep(.85,1.,max(abs(q.x),abs(q.y))))/(1.+abs(vPosition.y)*.65);
  }
  vec3 color=base*hemi*(1.0-0.65*metallic);
  // Environment reflection from the sky/ground hemisphere: smooth and metallic surfaces pick up
  // the sky instead of going black where no light hits them directly.
  vec3 R=reflect(-V,N);
  vec3 envColor=mix(linearColor(uGround),linearColor(uAmbient),smoothstep(-0.25,0.65,R.y));
  #ifdef HDR
  if(uProbeGain>0.){
    vec2 polar=vec2(atan(R.z,R.x)*(.5/PI)+.5,acos(clamp(R.y,-1.,1.))/PI);
    envColor=linearColor(textureLod(uProbe,polar,roughness*6.).rgb)*uProbeGain;
  }
  #endif
  vec3 F0=mix(vec3(0.04),base,metallic);
  float nvEnv=max(dot(N,V),0.0);
  vec3 envFresnel=F0+(max(vec3(1.0-roughness),F0)-F0)*pow(max(0.0,1.0-nvEnv),5.0);
  color+=envColor*envFresnel*(1.0-roughness*0.75)*(uArt[3].x>0.?uArt[0].z:1.);
  if(uSurface.x>0.)color*=mix(1.,texture(uOcclusion,uSurface.z>.5?vUV1:vUV).r,uSurface.x);
  color+=brdf(N,V,uSunDirection,uSunColor,base)*shadow(N);
  for(int i=0;i<24;i++){
    vec3 delta,radiance;float range;
    if(!pointData(i,delta,range,radiance))break;
    float dist=length(delta);
    if(dist>=range)continue;
    float falloff=pow(clamp(1.0-pow(dist/range,4.0),0.0,1.0),2.0)/(1.0+dist*dist);
    #ifdef LOCAL_LIGHTS
    falloff*=localLight(N,delta/max(dist,.0001),dist);
    #endif
    color+=brdf(N,V,delta/max(dist,0.0001),radiance*falloff,base);
  }
  #ifdef HDR
  if(uSource.w>0.){
    vec4 clip=uLens*vec4(vPosition,1.);
    vec3 toLamp=uSource.xyz-vPosition;
    float dist=length(toLamp);
    if(clip.w>.15 && dist<uSource.w){
      vec3 q=clip.xyz/clip.w;
      float radial=1.-smoothstep(.42,.99,length(q.xy));
      float att=(1.-smoothstep(uSource.w*.6,uSource.w,dist))/(1.+dist*dist);
      float visibility=texture(uProjector,q*.5+.5-vec3(0.,0.,.0004));
      color+=brdf(N,V,toLamp/dist,uPower*radial*visibility*att,base);
    }
  }
  #endif
  finishColor(accents(color,N,V)+emission);
}
`;
