// Display effects share the packed ArtFrame3D layout with WebGL.
@group(0) @binding(0) var<uniform> p:array<vec4f,244>;
@group(0) @binding(1) var sceneTex:texture_2d<f32>;
@group(0) @binding(2) var maskTex:texture_2d<f32>;
@group(0) @binding(3) var depthTex:texture_depth_2d;
@group(0) @binding(4) var lutTex:texture_2d<f32>;

struct Quad { @builtin(position) pos:vec4f, @location(0) uv:vec2f };
@vertex fn vs(@builtin(vertex_index) i:u32)->Quad {
  let pos=vec4f(f32((i<<1u)&2u)*2.-1.,f32(i&2u)*2.-1.,0.,1.);
  return Quad(pos,pos.xy*vec2f(0.5,-0.5)+0.5);
}
fn pixel(uv:vec2f)->vec2i{
  let size=vec2i(textureDimensions(maskTex));
  return clamp(vec2i(uv*vec2f(size)),vec2i(0),size-vec2i(1));
}
fn normalOf(rg:vec2f)->vec3f{
  let a=rg*2.-1.;
  let z=1.-abs(a.x)-abs(a.y);
  return normalize(vec3f(a-clamp(-z,0.,1.)*sign(a),z));
}
fn axial(d:f32)->f32{
  let a=p[8].x;let b=p[8].y;
  return select(a*b/max(0.000001,mix(b,a,d)),mix(a,b,d),p[8].z>0.5);
}
fn world(uv:vec2f,z:f32)->vec3f{
  let q=mat4x4f(p[10],p[11],p[12],p[13])*vec4f(uv*vec2f(2,-2)+vec2f(-1,1),z*2.-1.,1.);
  return q.xyz/q.w;
}
fn shade(input:vec3f,tc:vec2f)->vec3f{
  var c=input;
  let mask=textureLoad(maskTex,pixel(tc),0);
  let d=textureLoad(depthTex,pixel(tc),0);
  let n=normalOf(mask.xy);
  let px=1./vec2f(textureDimensions(maskTex));
  if(p[8].w>0.5 && d<1.){
    let w=world(tc,d);
    var occ=0.;var block=0.;
    let r=p[6].y;let bias=p[6].w;
    let vp=mat4x4f(p[14],p[15],p[16],p[17]);
    let center=vp*vec4f(w,1.);
    let radius=0.5*r*length(vec3f(vp[0].y,vp[1].y,vp[2].y))/max(0.0001,center.w);
    var dir=vec2f(1,0);
    for(var i=1;i<=8;i++){
      let t=f32(i)/8.;
      if(p[7].w>0.){
        dir=mat2x2f(-0.73737,-0.67549,0.67549,-0.73737)*dir;
        let q=tc+dir*radius*t*vec2f(px.x/px.y,1.);
        if(all(q>vec2f(0)) && all(q<vec2f(1))){
          let z=textureLoad(depthTex,pixel(q),0);
          let delta=world(q,z)-w;
          let l=length(delta);
          occ+=max(0.,dot(n,delta)-bias)/max(0.00001,l)*pow(max(0.,1.-l/r),p[6].z);
        }
      }
      if(p[6].x>0. && dot(n,p[9].xyz)>0.01){
        let ray=w+p[9].xyz*(r*t)+n*bias;
        let clip=vp*vec4f(ray,1.);
        let q=clip.xyz/max(0.00001,clip.w)*vec3f(0.5,-0.5,0.5)+0.5;
        if(all(q>vec3f(0)) && all(q<vec3f(1))){
          let z=textureLoad(depthTex,pixel(q.xy),0);
          if(z<q.z && distance(world(q.xy,z),ray)<r*0.55){
            block=max(block,pow(1.-t*0.85,p[6].z));
          }
        }
      }
    }
    c=mix(c,p[7].rgb,clamp(occ*p[7].w*0.65+block*p[6].x,0.,1.));
  }
  let id=i32(round(mask.b*255.));let hidden=i32(round(mask.a*255.));
  if(id>0){
    let i=84+(id-1)*3;
    let ink=p[i];let s=p[i+1];
    var edge=0.;
    for(var k=0;k<8;k++){
      let a=3.14159265*0.25*f32(k);
      let q=pixel(tc+vec2f(cos(a),sin(a))*px*max(s.x,1.));
      let neighbor=textureLoad(maskTex,q,0);
      let dz=abs(axial(textureLoad(depthTex,q,0))-axial(d))/max(0.0001,axial(d));
      let dn=1.-dot(n,normalOf(neighbor.xy));
      if(abs(mask.b-neighbor.b)>0.002 || dz>s.y || dn>s.z){edge=1.;}
    }
    c=mix(c,ink.rgb,max(s.w,edge*ink.w*min(1.,s.x)));
  }
  if(hidden>0 && hidden!=id){
    let i=84+(hidden-1)*3;
    c=mix(c,p[i].rgb,p[i+2].x);
  }
  return c;
}
fn entry(v:vec3i,size:i32)->vec3f{return textureLoad(lutTex,vec2i(v.x+size*v.z,v.y),0).rgb;}
fn sliceAt(a:vec3i,b:vec3i,z:i32,size:i32,t:vec2f)->vec3f{
  return mix(mix(entry(vec3i(a.xy,z),size),entry(vec3i(b.x,a.y,z),size),t.x),
             mix(entry(vec3i(a.x,b.y,z),size),entry(vec3i(b.xy,z),size),t.x),t.y);
}
fn threshold(xy:vec2i)->f32{
  let mode=i32(p[1].w);
  if(mode==0){return 0.;}
  if(mode==3){
    let index=(xy.x&15)+(xy.y&15)*16;
    return (p[180+index/4][index%4]+0.5)/256.-0.5;
  }
  var rank=0;
  for(var k=0;k<3;k++){
    if(k>=mode+1){break;}
    let x=(xy.x>>u32(k))&1;let y=(xy.y>>u32(k))&1;
    rank=4*rank+2*(x^y)+y;
  }
  return (f32(rank)+0.5)/select(64.,16.,mode==1)-0.5;
}
@fragment fn fs(input:Quad)->@location(0) vec4f{
  let sizePx=vec2f(textureDimensions(sceneTex));
  let xy=vec2i(vec2f(input.pos.x,round(1./dpdy(input.uv.y))-input.pos.y));
  var tc=input.uv;
  if(p[19].w>0.){
    let v=tc*2.-1.;
    tc+=v*dot(v,v)*0.08*p[19].w;
    if(any(tc<=vec2f(0))||any(tc>=vec2f(1))){return vec4f(0,0,0,1);}
  }
  var c=textureLoad(sceneTex,vec2i(tc*sizePx),0).rgb;
  if(p[19].x>0.5){c=shade(c,tc);}
  let l=dot(c,vec3f(0.2126,0.7152,0.0722));
  let weights=vec3f(max(0.,1.-2.*l),1.-abs(2.*l-1.),max(0.,2.*l-1.));
  c=mix(vec3f(l),c,p[0].y)*(p[3].rgb*weights.x+p[4].rgb*weights.y+p[5].rgb*weights.z);
  c=clamp((c-0.5)*p[0].x+0.5,vec3f(0),vec3f(1));
  let size=i32(p[0].w);
  if(size>1){
    let q=c*f32(size-1);let t=fract(q);
    let a=vec3i(q);let b=min(a+vec3i(1),vec3i(size-1));
    c=mix(c,mix(sliceAt(a,b,a.z,size,t.xy),sliceAt(a,b,b.z,size,t.xy),t.z),p[18].y);
  }
  let grain=fract(52.982*fract(dot(vec2f(xy),vec2f(0.06711056,0.00583715))))-0.5;
  c+=vec3f(grain*p[0].z);
  if((xy.y&1)==1){c*=1.-p[19].y;}
  if(p[19].z>0.){var phosphor=vec3f(1.-p[19].z);phosphor[xy.x%3]=1.;c*=phosphor;}
  let offset=threshold(xy)*p[2].x*dot(weights,p[2].yzw);
  if(p[1].x>0.){c=floor(c*p[1].xyz+0.5+offset)/p[1].xyz;}
  else{c+=vec3f(offset*select(1./255.,0.125,p[18].x>0.));}
  if(p[18].x>0.){
    var best=1.e6;
    var nearest=c;
    for(var i=0;i<64;i++){
      if(f32(i)>=p[18].x){break;}
      let delta=c-p[20+i].rgb;
      let cost=dot(delta*delta,vec3f(0.3,0.59,0.11));
      if(cost<best){best=cost;nearest=p[20+i].rgb;}
    }
    c=nearest;
  }
  return vec4f(clamp(c,vec3f(0),vec3f(1)),1.);
}
