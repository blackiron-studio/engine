struct Uniforms {
  vp: mat4x4<f32>, model: mat4x4<f32>, normal: mat4x4<f32>, light: mat4x4<f32>,
  color: vec4<f32>, material: vec4<f32>, emission: vec4<f32>, eye: vec4<f32>, ambient: vec4<f32>, ground: vec4<f32>, sun: vec4<f32>, sunColor: vec4<f32>, fog: vec4<f32>, maps: vec4<f32>, flags: vec4<f32>,
  points: array<vec4<f32>,8>, pointColors: array<vec4<f32>,8>,
  uvRect: vec4<f32>, glow: vec4<f32>, art: array<vec4<f32>,16>,
};
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var baseMap: texture_2d<f32>;
@group(0) @binding(2) var baseSampler: sampler;
@group(0) @binding(3) var normalMap: texture_2d<f32>;
@group(0) @binding(4) var normalSampler: sampler;
@group(0) @binding(5) var mrMap: texture_2d<f32>;
@group(0) @binding(6) var mrSampler: sampler;
@group(0) @binding(7) var emissionMap: texture_2d<f32>;
@group(0) @binding(8) var emissionSampler: sampler;
@group(0) @binding(9) var shadowMap: texture_depth_2d;
struct Vertex { @location(0) position:vec3<f32>, @location(1) normal:vec3<f32>, @location(2) uv:vec2<f32> };
struct Instance {
  @location(3) model0:vec4<f32>, @location(4) model1:vec4<f32>, @location(5) model2:vec4<f32>, @location(6) model3:vec4<f32>,
  @location(7) normal0:vec4<f32>, @location(8) normal1:vec4<f32>, @location(9) normal2:vec4<f32>, @location(10) normal3:vec4<f32>,
  @location(11) color:vec4<f32>, @location(12) mirror:f32, @location(13) uvRect:vec4<f32>, @location(14) glow:f32,
};
struct Out { @builtin(position) clip:vec4<f32>, @location(0) position:vec3<f32>, @location(1) normal:vec3<f32>, @location(2) uv:vec2<f32>, @location(3) shadow:vec4<f32>, @location(4) color:vec4<f32>, @location(5) @interpolate(flat) mirror:f32, @location(6) @interpolate(flat) glow:f32 };
fn clipDepth(p:vec4<f32>)->vec4<f32>{return vec4(p.xy,(p.z+p.w)*0.5,p.w);}
// Uniform padding carries animation data while retaining v1/v2 packet sizes.
fn sway(pos:vec4<f32>, height:f32)->vec4<f32>{
  var p=pos;
  let t=u.glow.y;
  if(u.glow.z!=0.0){
    let bend=u.glow.z*max(height,0.0);
    p.x+=bend*sin(t*1.7+p.z*0.7+p.x);
    p.z+=bend*cos(t+p.x*0.6);
  }
  if(u.glow.w!=0.0){
    p.y+=u.glow.w*(0.6*sin(p.x*2.0+t)+0.4*cos(p.z*3.0+t*1.4));
  }
  return p;
}
@vertex fn vs(v:Vertex)->Out {
  var o:Out;let p=sway(u.model*vec4(v.position,1.0),v.position.y);o.clip=clipDepth(u.vp*p);o.position=p.xyz;o.normal=(u.normal*vec4(v.normal,0.0)).xyz;o.uv=u.uvRect.xy+v.uv*u.uvRect.zw;o.shadow=u.light*p;o.color=u.color;o.mirror=u.flags.w;o.glow=u.glow.x;return o;
}
@vertex fn depth_vs(v:Vertex)->Out {
  var o:Out;let p=sway(u.model*vec4(v.position,1.0),v.position.y);o.clip=clipDepth(u.light*p);o.position=p.xyz;o.normal=v.normal;o.uv=u.uvRect.xy+v.uv*u.uvRect.zw;o.shadow=vec4(0.0);o.color=u.color;o.mirror=u.flags.w;o.glow=0.0;return o;
}
@vertex fn vs_instanced(v:Vertex,i:Instance)->Out {
  let model=mat4x4<f32>(i.model0,i.model1,i.model2,i.model3);
  let normal=mat4x4<f32>(i.normal0,i.normal1,i.normal2,i.normal3);
  var o:Out;let p=sway(model*vec4(v.position,1.0),v.position.y);o.clip=clipDepth(u.vp*p);o.position=p.xyz;o.normal=(normal*vec4(v.normal,0.0)).xyz;o.uv=i.uvRect.xy+v.uv*i.uvRect.zw;o.shadow=u.light*p;o.color=i.color;o.mirror=i.mirror;o.glow=i.glow;return o;
}
@vertex fn depth_vs_instanced(v:Vertex,i:Instance)->Out {
  let model=mat4x4<f32>(i.model0,i.model1,i.model2,i.model3);
  var o:Out;let p=sway(model*vec4(v.position,1.0),v.position.y);o.clip=clipDepth(u.light*p);o.position=p.xyz;o.normal=v.normal;o.uv=i.uvRect.xy+v.uv*i.uvRect.zw;o.shadow=vec4(0.0);o.color=i.color;o.mirror=i.mirror;o.glow=0.0;return o;
}
@fragment fn depth_fs(v:Out) {
  let texel=textureSample(baseMap,baseSampler,v.uv);
  if(u.emission.w>=0.0 && select(1.0,texel.a,u.maps.x>0.5)*v.color.a<u.emission.w){discard;}
}
fn linear(c:vec3<f32>)->vec3<f32>{return pow(max(c,vec3(0.0)),vec3(2.2));}
fn aces(x:vec3<f32>)->vec3<f32>{return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),vec3(0.0),vec3(1.0));}
fn shadow(v:Out,n:vec3<f32>)->f32 {
  if(u.sunColor.w<0.5){return 1.0;}
  let p=v.shadow.xyz/v.shadow.w*0.5+0.5;
  if(p.z<=0.0||p.z>=1.0||any(p.xy<vec2(0.0))||any(p.xy>vec2(1.0))){return 1.0;}
  let size=textureDimensions(shadowMap);let uv=vec2(p.x,1.0-p.y);let at=vec2<i32>(uv*vec2<f32>(size));
  let bias=max(u.sun.w*(1.0-dot(n,u.sun.xyz)),u.sun.w*0.25);var lit=0.0;
  for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let xy=clamp(at+vec2(x,y),vec2(0),vec2<i32>(size)-vec2(1));let d=textureLoad(shadowMap,xy,0);lit+=select(0.0,1.0,p.z-bias<=d);}}
  return lit/9.0;
}
fn diffuseResponse(nl:f32)->vec3<f32>{
 if(u.art[3].x==0.0){return vec3(nl);}
 let levels=u.art[0].x-1.0;
 var x=nl;
 if(levels>0.0){
   let t=x*levels;let w=max(0.00001,0.5*u.art[0].y);
   x=(floor(t)+smoothstep(0.5-w,0.5+w,fract(t)))/levels;
 }
 var k=vec3(1.0);
 if(u.art[3].y>1.0){
   let t=x*(u.art[3].y-1.0);
   let i=min(i32(t),i32(u.art[3].y)-2);
   k=mix(u.art[4+i].rgb,u.art[5+i].rgb,t-f32(i));
 }
 return x*k;
}
fn brdf(n:vec3<f32>,v:vec3<f32>,l:vec3<f32>,radiance:vec3<f32>,base:vec3<f32>,rough:f32,metal:f32,strand:vec3<f32>)->vec3<f32>{
  let nl=max(dot(n,l),0.0);let nv=max(dot(n,v),0.001);if(nl<=0.0 && u.material.z != -1.0){return vec3(0.0);}
  let h=(v+l)/max(length(v+l),0.00001);let nh=max(dot(n,h),0.0);let vh=max(dot(v,h),0.0);
  let a=max(0.045,rough*rough);let a2=a*a;let denom=nh*nh*(a2-1.0)+1.0;let d=a2/(3.14159265*denom*denom);
  let k=(rough+1.0)*(rough+1.0)/8.0;let g=(nv/(nv*(1.0-k)+k))*(nl/(nl*(1.0-k)+k));
  let f0=mix(vec3(0.04),base,metal);let f=f0+(vec3(1.0)-f0)*pow(1.0-vh,5.0);
  let spec=d*g*f/max(4.0*nv*nl,0.001);let diffuse=(vec3(1.0)-f)*(1.0-metal)*base/3.14159265;
  var lit=(diffuse+spec)*nl;
  if(u.art[3].x>0.0){lit=diffuse*diffuseResponse(nl)+spec*nl*u.art[0].z;}
  let amount=u.ambient.w;
  if(u.material.z == -1.0){
    let mu=dot(n,l);
    let tr=exp(-vec3(1.0,3.8,6.0)*u.ground.w/max(0.25,-mu));
    let wrap=max(0.0,(mu+0.44)/1.44)/1.44;
    lit+=amount*diffuse*(vec3(wrap-nl)+max(-mu,0.0)*tr);
  }else if(u.material.z == -2.0){
    let a1=dot(strand,h)+0.12;
    let a2=a1-0.34;
    let width=0.065+0.31*rough;
    let primary=exp(-a1*a1/(width*width))/width;
    let secondary=exp(-a2*a2/(2.0*width*width))/width;
    lit=mix(lit,nl*(diffuse+(vec3(0.19*primary)+base*0.32*secondary)/3.14159265),amount);
  }else if(u.material.z == -3.0){
    let inv=1.0/max(rough,0.12);
    let sheen=(2.0+inv)*pow(max(1.0-nh*nh,0.0),0.5*inv)/6.2831853;
    lit+=amount*sqrt(base)*sheen*nl/max(0.01,4.0*(nl+nv-nl*nv));
  }
  return lit*radiance;
}
@fragment fn fs(v:Out,@builtin(front_facing) front:bool)->@location(0) vec4<f32>{
  let texel=textureSample(baseMap,baseSampler,v.uv);let mrTex=textureSample(mrMap,mrSampler,v.uv);let normalTex=textureSample(normalMap,normalSampler,v.uv);let emissionTex=textureSample(emissionMap,emissionSampler,v.uv);
  let dp1=dpdx(v.position);let dp2=dpdy(v.position);let duv1=dpdx(v.uv);let duv2=dpdy(v.uv);
  let facing=front!=(v.mirror>0.5);if(!facing && u.flags.z<0.5){discard;}
  let alpha=v.color.a*select(1.0,texel.a,u.maps.x>0.5);if(u.emission.w>=0.0 && alpha<u.emission.w){discard;}
  let palette=v.color.rgb*select(vec3(1.0),texel.rgb,u.maps.x>0.5);let base=linear(palette);
  let rough=clamp(u.material.x*select(1.0,mrTex.g,u.maps.z>0.5),0.04,1.0);let metal=clamp(u.material.y*select(1.0,mrTex.b,u.maps.z>0.5),0.0,1.0);
  let emission=u.emission.rgb*select(vec3(1.0),linear(emissionTex.rgb),u.maps.w>0.5);
  var n=normalize(v.normal)*select(-1.0,1.0,front);let det=duv1.x*duv2.y-duv1.y*duv2.x;
  let t=dp1*duv2.y-dp2*duv1.y;let b=-dp1*duv2.x+dp2*duv1.x;
  if(u.glow.w!=0.0){
    n=normalize(n+u.glow.w*vec3<f32>(-1.2*cos(v.position.x*2.0+u.glow.y),0.0,1.2*sin(v.position.z*3.0+u.glow.y*1.4)));
  }
  var strand=vec3(0.0,1.0,0.0);
  if(abs(det)>0.000001 && dot(b,b)>0.000001){strand=normalize(b*sign(det));}
  if(u.maps.y>0.5 && abs(det)>0.000001 && dot(t,t)>0.000001 && dot(b,b)>0.000001){n=normalize(mat3x3(normalize(t*sign(det)),normalize(b*sign(det)),n)*(normalTex.xyz*2.0-1.0));}
  var color=base;
  if(u.material.z<1.5){
    let view=normalize(u.eye.xyz-v.position);let sun=u.sunColor.rgb*diffuseResponse(max(dot(n,u.sun.xyz),0.0))*shadow(v,n);
    var lighting=vec3(u.ambient.w)+u.ground.w*sun;
    color=base*mix(linear(u.ground.rgb),linear(u.ambient.rgb),n.y*0.5+0.5)*(1.0-0.65*metal)+brdf(n,view,u.sun.xyz,u.sunColor.rgb,base,rough,metal,strand)*shadow(v,n);
    let refl=reflect(-view,n);let envColor=mix(linear(u.ground.rgb),linear(u.ambient.rgb),smoothstep(-0.25,0.65,refl.y));let f0=mix(vec3(0.04),base,metal);let envFresnel=f0+(max(vec3(1.0-rough),f0)-f0)*pow(1.0-max(dot(n,view),0.0),5.0);color+=envColor*envFresnel*(1.0-rough*0.75)*select(1.0,u.art[0].z,u.art[3].x>0.0);
    for(var i=0u;i<8u;i++){if(f32(i)>=u.flags.x){break;}let delta=u.points[i].xyz-v.position;let dist=length(delta);let range=u.points[i].w;let falloff=pow(clamp(1.0-pow(dist/range,4.0),0.0,1.0),2.0)/(1.0+dist*dist);let direction=delta/max(dist,0.0001);lighting+=u.ground.w*u.pointColors[i].rgb*falloff*diffuseResponse(max(dot(n,direction),0.0));color+=brdf(n,view,direction,u.pointColors[i].rgb*falloff,base,rough,metal,strand);}
    if(u.material.z>0.5){color=linear(palette*lighting);}
    if(u.art[3].x>0.0){
      let tint=mix(u.art[2].rgb,vec3(1.0),max(0.0,dot(n,u.sun.xyz))*shadow(v,n));
      let rim=pow(clamp(1.0-dot(n,view),0.0,1.0),u.art[2].w);
      color=max(vec3(0.0),(color-vec3(0.18))*u.art[0].w+vec3(0.18))*tint+rim*u.art[1].rgb*u.art[1].w;
    }
  }
  color+=emission+base*v.glow;
  for(var i=0;i<4;i++){
    if(f32(i)>=u.art[3].z){break;}
    let sphere=u.art[8+2*i];let fog=u.art[9+2*i];
    let axis=vec3(u.pointColors[5].w,u.pointColors[6].w,u.pointColors[7].w);
    let ortho=dot(axis,axis)>0.5;let ray=v.position-u.eye.xyz;
    let len=select(length(ray),max(0.0,dot(ray,axis)),ortho);
    let dir=select(ray/max(0.0001,len),axis,ortho);
    let delta=sphere.xyz-v.position;let t=-dot(delta,dir);
    let h=sqrt(max(0.0,sphere.w*sphere.w-dot(delta,delta)+t*t));
    let chord=max(0.0,min(len,t+h)-max(0.0,t-h));
    color=mix(color,linear(fog.rgb),1.0-exp(-chord*fog.w));
  }
  // Match WebGL's exponential height integral. The colour vectors store light RGB in xyz.
  let air=vec4(u.pointColors[0].w,u.pointColors[1].w,u.pointColors[2].w,u.pointColors[3].w);
  if(air.x>0.0 || air.y>0.0){
    let axis=vec3(u.pointColors[5].w,u.pointColors[6].w,u.pointColors[7].w);
    let ortho=dot(axis,axis)>0.5;
    let ray=v.position-u.eye.xyz;
    let distanceToEye=select(length(ray),max(0.0,dot(ray,axis)),ortho);
    let dir=select(ray/max(0.0001,distanceToEye),axis,ortho);
    let startY=v.position.y-dir.y*distanceToEye;
    let dh=abs(dir.y*distanceToEye)*air.w;
    let average=select((1.0-exp(-dh))/max(0.001,dh),1.0-0.5*dh,dh<0.001);
    let density=air.y*exp(clamp((air.z-min(startY,v.position.y))*air.w,-30.0,10.0));
    let opacity=1.0-exp(-distanceToEye*(air.x+density*average));
    let phase=0.5775/pow(max(0.1225,1.4225-1.3*dot(dir,u.sun.xyz)),1.5);
    color=mix(color,linear(u.fog.rgb)+u.sunColor.rgb*(u.pointColors[4].w*0.12*phase),opacity);
  }
  if(u.material.w>0.5){
    let x=max(vec3(0.0),color*max(0.01,u.eye.w));
    if(u.material.w<1.5){color=aces(x);}
    else if(u.material.w<2.5){color=x/(vec3(1.0)+x);}
    else{color=min(x,vec3(1.0));}
  }
  let fog=clamp(1.0-exp(-max(0.0,u.fog.w)*length(u.eye.xyz-v.position)),0.0,1.0);color=mix(color,linear(u.fog.rgb),fog);color=pow(max(color,vec3(0.0)),vec3(1.0/2.2));let opacity=select(1.0,alpha,u.flags.y>0.5);return vec4(color*opacity,opacity);
}

@fragment fn art_mask(v:Out,@builtin(front_facing) front:bool)->@location(0) vec4<f32>{
  let texel=textureSample(baseMap,baseSampler,v.uv);
  let facing=front!=(v.mirror>0.5);
  if(!facing && u.flags.z<0.5){discard;}
  if(u.emission.w>=0.0 && select(1.0,texel.a,u.maps.x>0.5)*v.color.a<u.emission.w){discard;}
  let n=v.normal/max(0.000001,dot(abs(v.normal),vec3f(1.0)));
  let folded=(1.0-abs(n.yx))*select(vec2f(-1),vec2f(1),n.xy>=vec2f(0));
  return vec4f(select(n.xy,folded,n.z<0.0)*0.5+0.5,vec2f(u.art[3].w/255.0));
}
