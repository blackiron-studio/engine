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
uniform vec3 uMotion;
vec3 displace(vec3 p){
 float t=uMotion.x;
 if(uMotion.y!=0.)p.xz+=uMotion.y*max(aPosition.y+.5,0.)*vec2(sin(t*1.7+p.z*.7+p.x),cos(t+p.x*.6));
 if(uMotion.z!=0.)p.y+=uMotion.z*(sin(p.x*2.+t)*.6+cos(p.z*3.+t*1.4)*.4);
 return p;
}
uniform mat4 uLightMatrix;
out vec3 vPosition;
out vec3 vNormal;
out vec4 vShadow;
flat out vec4 vTint;
flat out float vGlow;
void main(){
  vec4 world=vec4(displace((aModel*vec4(deform(aPosition,false),1.0)).xyz),1.);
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
uniform vec3 uMotion;
vec3 displace(vec3 p){
 float t=uMotion.x;
 if(uMotion.y!=0.)p.xz+=uMotion.y*max(aPosition.y+.5,0.)*vec2(sin(t*1.7+p.z*.7+p.x),cos(t+p.x*.6));
 if(uMotion.z!=0.)p.y+=uMotion.z*(sin(p.x*2.+t)*.6+cos(p.z*3.+t*1.4)*.4);
 return p;
}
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
uniform float uField;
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
uniform float uLambertAmbient;
uniform float uLambertDiffuse;
uniform vec3 uEye;
uniform vec3 uAmbient;
uniform vec3 uGround;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uExposure;
uniform int uPointCount;
uniform vec4 uPointPositionRange[8];
uniform vec3 uPointColor[8];
uniform highp sampler2DShadow uShadow;
uniform float uShadowEnabled;
uniform float uShadowTexel;
uniform float uShadowBias;
uniform float uReceiveShadow;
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
vec3 brdf(vec3 N,vec3 V,vec3 L,vec3 radiance,vec3 base){
  float nl=max(dot(N,L),0.0),nv=max(dot(N,V),0.001);
  if(nl<=0.0)return vec3(0.0);
  vec3 H=normalize(V+L);
  float nh=max(dot(N,H),0.0),vh=max(dot(V,H),0.0);
  float a=max(0.045,roughness*roughness),a2=a*a;
  float denom=nh*nh*(a2-1.0)+1.0;
  float D=a2/(PI*denom*denom);
  float k=(roughness+1.0)*(roughness+1.0)/8.0;
  float G=(nv/(nv*(1.0-k)+k))*(nl/(nl*(1.0-k)+k));
  vec3 F0=mix(vec3(0.04),base,metallic);
  vec3 F=F0+(1.0-F0)*pow(1.0-vh,5.0);
  vec3 spec=D*G*F/max(4.0*nv*nl,0.001);
  vec3 diffuse=(1.0-F)*(1.0-metallic)*base/PI;
  return (diffuse+spec)*radiance*nl;
}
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
 radiance=texelFetch(uClusters,ivec2((id%32)*2+1,id/32),0).rgb;
 #else
 if(i>=uPointCount||i>=8)return false;
 vec4 pr=uPointPositionRange[i];
 radiance=uPointColor[i];
 #endif
 delta=pr.xyz-vPosition;range=pr.w;return true;
}
vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}
// All modes finish in linear color so fog/post behavior stays consistent. Materials
// that bypass tone mapping also bypass exposure, preserving authored palette values.
void finishColor(vec3 color){
  #ifdef HDR
  if(uToneMapped<.5){
    vec3 y=clamp(color,0.,.999);
    // Invert the display curve for authored palette materials.
    vec3 a=2.51-2.43*y,b=.03-.59*y;
    color=(-b+sqrt(b*b+.56*a*y))/(2.*a*uExposure)+max(color-1.,vec3(0.));
  }
  #else
  if(uToneMapped>0.5)color=aces(color*uExposure);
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
  if(uAlphaCutoff>=0.0 && alpha<uAlphaCutoff)discard;
  surfaceAlpha=uBlendAlpha>0.5?alpha:1.0;
  vec4 mr=uMaps.z>0.5?texture(uMetallicRoughnessMap,vUV):vec4(1.0);
  roughness=clamp(uRoughness*mr.g,0.04,1.0);
  metallic=clamp(uMetallic*mr.b,0.0,1.0);
  emission=uEmissive*(uMaps.w>0.5?linearColor(texture(uEmissiveMap,vUV).rgb):vec3(1.0));
  vec3 palette=uColor*vTint.rgb*texel.rgb;
  if(uBank.x>0.){
    float slope=1.-abs(normalize(vNormal).y);
    float edge=vPosition.y-uBank.y+.13*(texel.g-.5);
    float sand=max(smoothstep(.04,.26,slope),1.-smoothstep(-.2,.35,edge));
    palette=mix(palette,texture(uTerrain,vUV*1.6).rgb,sand);
  }
  if(uSurface.y>0.)palette*=texture(uDetail,vUV*uSurface.y).rgb*2.;
  vec3 base=linearColor(palette);
  emission+=base*vGlow;
  // A uniform branch avoids normal, BRDF, point-light, and shadow work for unlit
  // markings, particles, and effects; this is not a final mix after all lighting.
  if(uShading==2){finishColor(base+emission);return;}
  vec3 N=normalize(vNormal);
  if(!gl_FrontFacing)N=-N;
  if(uMaps.y>0.5){
    vec3 dp1=dFdx(vPosition),dp2=dFdy(vPosition);
    vec2 duv1=dFdx(vUV),duv2=dFdy(vUV);
    vec3 T=dp1*duv2.y-dp2*duv1.y,B=-dp1*duv2.x+dp2*duv1.x;
    float det=duv1.x*duv2.y-duv1.y*duv2.x;
    if(abs(det)>0.000001 && dot(T,T)>0.000001 && dot(B,B)>0.000001){
      T=normalize(T*sign(det)); B=normalize(B*sign(det));
      N=normalize(mat3(T,B,N)*(texture(uNormalMap,vUV).xyz*2.0-1.0));
    }
  }
  if(uMotion.z!=0.){
    N=normalize(N+uMotion.z*vec3(-2.*cos(vPosition.x*2.+uMotion.x),0.,3.*sin(vPosition.z*3.+uMotion.x*1.4)));
  }
  #ifdef HDR
  outSurface=vec4(N*.5+.5,max(.01,1.-roughness));
  #endif
  if(uShading==1){
    vec3 lighting=vec3(uLambertAmbient);
    lighting+=uLambertDiffuse*uSunColor*max(dot(N,uSunDirection),0.0)*shadow(N);
    for(int i=0;i<24;i++){
    vec3 delta,radiance;float range;
    if(!pointData(i,delta,range,radiance))break;
    float dist=length(delta);
    if(dist>=range)continue;
      float falloff=pow(clamp(1.0-pow(dist/range,4.0),0.0,1.0),2.0)/(1.0+dist*dist);
      lighting+=uLambertDiffuse*radiance*falloff*max(dot(N,delta/max(dist,0.0001)),0.0);
    }
    finishColor(linearColor(palette*lighting)+emission);
    return;
  }
  vec3 V=normalize(uEye-vPosition);
  vec3 hemi=mix(linearColor(uGround),linearColor(uAmbient),N.y*0.5+0.5);
  if(uField>0.){
    vec2 q=vPosition.xz/uField;
    hemi+=texture(uBounce,q*.5+.5).rgb*(1.-smoothstep(.85,1.,max(abs(q.x),abs(q.y))))/(1.+abs(vPosition.y)*.65);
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
  vec3 envFresnel=F0+(max(vec3(1.0-roughness),F0)-F0)*pow(1.0-nvEnv,5.0);
  color+=envColor*envFresnel*(1.0-roughness*0.75);
  if(uSurface.x>0.)color*=mix(1.,texture(uOcclusion,uSurface.z>.5?vUV1:vUV).r,uSurface.x);
  color+=brdf(N,V,uSunDirection,uSunColor,base)*shadow(N);
  for(int i=0;i<24;i++){
    vec3 delta,radiance;float range;
    if(!pointData(i,delta,range,radiance))break;
    float dist=length(delta);
    if(dist>=range)continue;
    float falloff=pow(clamp(1.0-pow(dist/range,4.0),0.0,1.0),2.0)/(1.0+dist*dist);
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
  finishColor(color+emission);
}
`;
