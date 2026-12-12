// The world is stored in scene-linear light. Keep the HUD and 2D grading in their
// existing display-space path. The second attachment stores world normals and gloss.
export const RESOLVE_VERT = `#version 300 es
out vec2 uv;
void main(){
 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
export const RESOLVE_FRAG = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 outColor;
uniform sampler2D hdr, depthMap, surface, history;
uniform highp sampler2DShadow shadowMap;
uniform mat4 invVP, vp, prevVP, lightVP;
uniform vec3 sun, eye, haze;
uniform vec2 pixel;
uniform float curve;
uniform float ao, rays, temporal, reflections, bounce, exposure, grade, ortho;
uniform vec3 forward;
vec3 world(vec2 p,float d){
 vec4 w=invVP*vec4(p*2.-1.,(d-.02)/.49-1.,1.);
 return w.xyz/w.w;
}
vec3 project(vec3 w){
 vec4 p=vp*vec4(w,1.);
 return p.xyz/p.w*vec3(.5,.5,.49)+vec3(.5,.5,.51);
}
float inside(vec2 p){return step(max(abs(p.x-.5),abs(p.y-.5)),.499);}
vec3 aces(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
vec3 displayRGB(vec3 linearRGB){
 vec3 x=max(linearRGB*exposure,vec3(0.));
 vec3 mapped=curve<1.5?aces(x):(curve<2.5?x/(1.+x):min(x,vec3(1.)));
 vec3 rgb=pow(mapped,vec3(1./2.2));
 float luma=dot(rgb,vec3(.2126,.7152,.0722));
 return mix(rgb,(rgb-.45)*1.07+.45+(rgb-luma)*.12+mix(vec3(-.018,.006,.02),vec3(.022,.007,-.021),luma),grade);
}
void main(){
 float d=texture(depthMap,uv).r;
 vec4 normal=texture(surface,uv);
 vec3 source=texture(hdr,uv).rgb;
 vec3 c=source;
 vec3 w=world(uv,d);
 bool valid=d>.02001 && d<1. && normal.a>0.;
 bool skin=normal.a>.5;
 normal.a=(normal.a*255.-(skin?128.:0.))/127.;
 vec3 N=normal.xyz*2.-1.;
 // Bilateral diffusion in screen space. Red travels farther than blue.
 if(valid && skin){
   vec3 sum=c, weights=vec3(1.);
   for(int i=0;i<12;i++){
     float a=2.399963*float(i);
     float r=sqrt((float(i)+1.)/12.);
     vec2 q=uv+vec2(cos(a),sin(a))*r*pixel*5.;
     vec4 s=texture(surface,q);
     if(s.a<=.5 || inside(q)<.5)continue;
     float z=texture(depthMap,q).r;
     float edge=max(0.,dot(N,s.rgb*2.-1.))*(1.-smoothstep(.012,.065,abs(dot(N,world(q,z)-w))));
     vec3 k=edge*exp(-r*r*vec3(3.,7.,14.));
     sum+=texture(hdr,q).rgb*k;
     weights+=k;
   }
   c=mix(c,sum/weights,.68);
 }
 vec3 V=ortho>.5?-forward:normalize(eye-w);
 float dist=length(eye-w);
 float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 if(valid && (ao>0. || bounce>0.)){
   vec3 indirect=vec3(0.);
   float radius=clamp(1.2*length(project(w+vec3(0.,.6,0.)).xy-uv),.008,.07);
   float occ=0.;
   vec2 dir=vec2(cos(noise*6.283),sin(noise*6.283));
   int samples=reflections>0.?10:6;
   for(int i=0;i<10;i++){
     if(i>=samples)break;
     dir=mat2(-.737,.676,-.676,-.737)*dir;
     vec2 q=uv+dir*radius*(float(i)+1.)/float(samples)*vec2(pixel.x/pixel.y,1.);
     float z=texture(depthMap,q).r;
     vec3 delta=world(q,z)-w;
     float len=length(delta);
     // Screen-space form factor between two visible patches, integrated over a spiral.
     if(bounce>0. && z>.02 && z<1. && inside(q)>.5 && len>.015 && len<2.){
       vec4 src=texture(surface,q);
       vec3 ray=delta/len;
       float weight=max(0.,dot(N,ray))*max(0.,dot(1.-2.*src.rgb,ray));
       if(src.a>0. && weight>0.)indirect+=min(texture(hdr,q).rgb,vec3(5.))*weight*(1.-smoothstep(.2,2.,len));
     }
     occ+=inside(q)*step(.02,z)*max(dot(N,delta)/max(len,.001)-.08,0.)*(1.-smoothstep(.15,1.3,len));
   }
   c+=bounce*indirect*clamp(sqrt(max(c,vec3(0.))),.17,1.)/float(samples);
   c*=1.-min(.66,occ*ao*1.9/float(samples));
   // Short sun contact rays catch feet, leaf clusters and joints missed by the depth bias.
   if(reflections>0. && dot(N,sun)>.05){
     for(int i=1;i<=5;i++){
       vec3 t=w+N*.023+sun*(float(i)+noise)*.075;
       vec3 q=project(t);
       float z=texture(depthMap,q.xy).r;
       if(inside(q.xy)>.5 && z>.02 && z<q.z && distance(world(q.xy,z),t)<.16){c*=1.-.26*ao;break;}
     }
   }
 }
 if(valid && reflections>0. && normal.a>.26){
   vec3 R=reflect(-V,N);
   float front=.04;
   for(int i=1;i<=14;i++){
     float stepLen=.045*float(i*i)+.1;
     vec3 t=w+N*.04+R*stepLen;
     vec3 q=project(t);
     if(inside(q.xy)<.5 || q.z>=1. || q.z<=.02)break;
     float z=texture(depthMap,q.xy).r;
     if(z>.02 && z<q.z){
       float lo=front,hi=stepLen;
       for(int j=0;j<4;j++){
         float mid=.5*(lo+hi);
         vec3 m=project(w+N*.04+R*mid);
         float md=texture(depthMap,m.xy).r;
         if(md>.02 && md<m.z)hi=mid;else lo=mid;
       }
       t=w+N*.04+R*hi;
       q=project(t);
       z=texture(depthMap,q.xy).r;
       float err=distance(t,world(q.xy,z));
       float confidence=1.-smoothstep(.035,.095+hi*.045,err);
       if(confidence>0.){
         float edge=1.-smoothstep(.35,.5,max(abs(q.x-.5),abs(q.y-.5)));
         vec2 blur=pixel*min(5.,hi*1.6)*(1.-normal.a);
         vec3 hit=texture(hdr,q.xy).rgb;
         if(normal.a<.85){
           hit=(hit*2.+texture(hdr,q.xy+blur).rgb+texture(hdr,q.xy-blur).rgb)*.25;
         }
         c=mix(c,hit,confidence*reflections*normal.a*edge*(.68-.45*max(dot(N,V),0.)));
       }
       break;
     }
     front=stepLen;
   }
 }
 if(d>.02 && rays>0.){
   float scatter=0.;
   vec3 start=ortho>.5?world(uv,.02):eye;
   for(int i=0;i<8;i++){
     vec3 p=mix(start,w,(float(i)+noise)*.125);
     vec3 q=(lightVP*vec4(p,1.)).xyz*.5+.5;
     scatter+=inside(q.xy)*texture(shadowMap,q);
   }
   c+=haze*scatter*rays*.125*(1.-exp(-dist*.045))*(.25+pow(max(dot(-V,sun),0.),4.));
 }
 vec3 rgb=displayRGB(c);
 if(temporal>0. && valid){
   vec4 prev=prevVP*vec4(w,1.);
   if(prev.w>0.){
     vec3 ndc=prev.xyz/prev.w;
     vec2 q=ndc.xy*.5+.5;
     if(inside(q)>.5 && abs(ndc.z)<=1.){
       vec4 h=texture(history,q);
       float depthError=abs(h.a-sqrt(max(0.,.49*(1.-ndc.z))));
       // History alpha is 8-bit. Allow half a quantization step, then fade out.
       float trust=1.-smoothstep(.002,.004,depthError);
       // Camera reprojection cannot follow moving objects. Bound history by the
       // center and four neighbors, even if the two surfaces share depth.
       vec3 left=texture(hdr,uv-vec2(pixel.x,0.)).rgb;
       vec3 right=texture(hdr,uv+vec2(pixel.x,0.)).rgb;
       vec3 down=texture(hdr,uv-vec2(0.,pixel.y)).rgb;
       vec3 up=texture(hdr,uv+vec2(0.,pixel.y)).rgb;
       vec3 lo=min(source,min(min(left,right),min(down,up)));
       vec3 hi=max(source,max(max(left,right),max(down,up)));
       // Include the shaded center so AO and reflections remain in range.
       lo=min(rgb,displayRGB(lo))-.006;
       hi=max(rgb,displayRGB(hi))+.006;
       vec3 clipped=clamp(h.rgb,lo,hi);
       vec3 delta=abs(h.rgb-clipped);
       trust*=1.-smoothstep(.025,.12,max(delta.r,max(delta.g,delta.b)));
       rgb=mix(rgb,clamp(clipped,rgb-.135,rgb+.135),temporal*trust);
     }
   }
 }
 outColor=vec4(rgb,sqrt(max(0.,1.-d)));
}`;

// Read the sharp, temporally resolved colour. Never feed an already blurred image back into TAA.
export const LENS_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 outColor;
uniform sampler2D history, depthMap;
uniform vec4 lens; // focus distance, sharp half-width, aperture in output pixels, radius cap
uniform vec3 camera; // near, far, orthographic
uniform vec2 pixel;
float axial(float d){
 float t=clamp((d-.02)/.98,0.,1.);
 return camera.z>.5 ? mix(camera.x,camera.y,t)
  : camera.x*camera.y/max(mix(camera.y,camera.x,t),.000001);
}
float radius(float z){
 float deviation=max(0.,abs(z-lens.x)-lens.y);
 return min(lens.w,lens.z*deviation/max(.0001,camera.z>.5?lens.x:z));
}
void main(){
 float d=texture(depthMap,uv).r;
 vec3 center=texture(history,uv).rgb;
 outColor=vec4(center,1.);
 // Keep first-person overlays sharp. Ordinary world depth occupies [.02,1].
 if(d<=.02)return;
 float z=axial(d),r=radius(z);
 if(r<.5)return;
 vec3 sum=center*center;
 float weights=1.;
 // A stable per-pixel rotation breaks up repeated copies of bright edges.
 float a=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 vec2 dir=vec2(cos(a),sin(a));
 // Gather in a disc, rejecting sharp foreground objects in a defocused background
 // and preventing distant highlights from bleeding through nearer geometry.
 for(int i=0;i<20;i++){
   dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
   float stepPx=r*sqrt((float(i)+.5)/20.);
   vec2 p=uv+dir*stepPx*pixel;
   float sampleD=texture(depthMap,p).r;
   if(sampleD<=.02)continue;
   float sz=axial(sampleD);
   float edge=smoothstep(.01,.055,abs(sz-z)/max(.001,z));
   float overlap=1.-smoothstep(-.5,.5,stepPx-radius(sz));
   float weight=mix(1.,sz<z?overlap:0.,edge);
   vec3 color=texture(history,p).rgb;
   sum+=weight*color*color;
   weights+=weight;
 }
 outColor.rgb=mix(center,sqrt(sum/weights),smoothstep(.5,1.5,r));
}`;
