#[path = "art.rs"]
mod art;
use serde::{Deserialize,Serialize};
use std::collections::{HashMap, HashSet};
use wgpu::util::DeviceExt;

#[derive(Deserialize,Serialize)]
pub struct Packet {
    #[serde(default,skip_serializing_if="Vec::is_empty")]
    art: Vec<f32>,
    #[serde(default)]
    lut: u32,
    version: u32,
    geometries: Vec<GeometryData>,
    textures: Vec<TextureData>,
    meshes: Vec<MeshData>,
    #[serde(default)]
    shadows: bool,
    #[serde(default = "shadow_size", rename = "shadowSize")]
    shadow_size: u32,
}
fn shadow_size() -> u32 {
    1024
}
#[derive(Deserialize,Serialize)]
struct GeometryData {
    id: u32,
    positions: Vec<f32>,
    normals: Vec<f32>,
    uvs: Vec<f32>,
    indices: Vec<u32>,
}
#[derive(Deserialize,Serialize)]
struct TextureData {
    id: u32,
    width: u32,
    height: u32,
    data: Vec<u8>,
    filter: String,
    #[serde(default, rename = "minFilter")]
    min_filter: Option<String>,
    wrap: String,
    #[serde(default, rename = "wrapT")]
    wrap_t: Option<String>,
}
#[derive(Clone,Deserialize,Serialize)]
struct MeshData {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    instances: Vec<f64>,
    geometry: u32,
    maps: [u32; 4],
    uniforms: Vec<f32>,
    blend: bool,
    shadow: bool,
    #[serde(default)]
    viewmodel: bool,
}
struct Geometry {
    vertices: wgpu::Buffer,
    indices: wgpu::Buffer,
    count: u32,
    bytes: usize,
    index_data: Vec<u32>,
}
struct Texture {
    _texture: wgpu::Texture,
    view: wgpu::TextureView,
    sampler: wgpu::Sampler,
    bytes: usize,
}
struct Draw {
    occluded: bool,
    geometry: u32,
    /// Where its values start in the stage's uniform buffer.
    uniform: u32,
    maps: [u32;4],
    viewmodel: bool,
    blend: bool,
    shadow: bool,
    instances: Option<(wgpu::Buffer, u32, usize)>,
}
/// The bindings of every draw with the same four textures. Direct3D 12 has room for 2048 samplers
/// in all, and a set of its own for each draw ran out at some 400.
struct Material {
    main: wgpu::BindGroup,
    depth: wgpu::BindGroup,
}
pub struct MeshStage {
    art: Option<art::Stage>,
    masks: Option<[wgpu::RenderPipeline;4]>,
    shader: wgpu::ShaderModule,
    samples: u32,
    geometries: HashMap<u32, Geometry>,
    textures: HashMap<u32, Texture>,
    white: Texture,
    layout: wgpu::BindGroupLayout,
    depth_layout: wgpu::BindGroupLayout,
    opaque: wgpu::RenderPipeline,
    transparent: wgpu::RenderPipeline,
    shadow_pipeline: wgpu::RenderPipeline,
    instanced_opaque: wgpu::RenderPipeline,
    instanced_transparent: wgpu::RenderPipeline,
    instanced_shadow: wgpu::RenderPipeline,
    depth: Option<(wgpu::Texture, wgpu::TextureView, u32, u32)>,
    msaa_color: Option<(wgpu::Texture, wgpu::TextureView, u32, u32)>,
    shadow: Option<(wgpu::Texture, wgpu::TextureView, u32)>,
    draws: Vec<Draw>,
    /// The values of all draws, a slot each, and how many slots there are.
    uniforms: Option<(wgpu::Buffer, usize)>,
    materials: HashMap<[u32; 4], Material>,
    shadows: bool,
}
/// Uniform floats per mesh: the shader block, the point colours, then the texture window and glow.
const UNIFORM_FLOATS: usize = 244;
const INSTANCE_FLOATS: usize = 42;
/// Bytes from one draw's uniforms to the next: a multiple of 256, the largest alignment any device asks for.
const UNIFORM_STRIDE: usize = (UNIFORM_FLOATS * 4).next_multiple_of(256);
/// Neighbours that differ only in per-instance values draw as one instanced call. Blended meshes
/// arrive sorted back to front and instances keep their order, so blended runs batch too.
fn same_batch(a: &MeshData, b: &MeshData) -> bool {
    if a.blend != b.blend || a.geometry != b.geometry || a.maps != b.maps || a.shadow != b.shadow || a.viewmodel != b.viewmodel {
        return false;
    }
    a.uniforms.iter().zip(&b.uniforms).enumerate().all(|(i, (x, y))| {
        (16..48).contains(&i) || (64..68).contains(&i) || i == 107 || (172..177).contains(&i) || x == y
    })
}
fn batch_meshes(meshes: Vec<MeshData>) -> Vec<Vec<MeshData>> {
    let mut groups: Vec<Vec<MeshData>> = Vec::new();
    for mesh in meshes {
        if let Some(group) = groups.last_mut() {
            if same_batch(&group[0], &mesh) {
                group.push(mesh);
                continue;
            }
        }
        groups.push(vec![mesh]);
    }
    groups
}
fn instance_data(group: &[MeshData]) -> Vec<f32> {
    let mut data = Vec::with_capacity(group.len() * INSTANCE_FLOATS);
    for mesh in group {
        data.extend_from_slice(&mesh.uniforms[16..48]);
        data.extend_from_slice(&mesh.uniforms[64..68]);
        data.push(mesh.uniforms[107]);
        data.extend_from_slice(&mesh.uniforms[172..177]);
    }
    data
}
/// Preserve resource deltas when script submits multiple frames before the host presents.
pub fn coalesce(previous:&str,next:&str)->Result<String,String>{
    let old=Packet::parse(previous)?;let mut new=Packet::parse(next)?;
    let used_geometry:HashSet<_>=new.meshes.iter().map(|m|m.geometry).collect();
    let used_textures:HashSet<_>=new.meshes.iter().flat_map(|m|m.maps).chain([new.lut]).collect();
    let replaced_geometry:HashSet<_>=new.geometries.iter().map(|g|g.id).collect();
    let replaced_textures:HashSet<_>=new.textures.iter().map(|t|t.id).collect();
    new.geometries.extend(old.geometries.into_iter().filter(|g|used_geometry.contains(&g.id)&&!replaced_geometry.contains(&g.id)));
    new.textures.extend(old.textures.into_iter().filter(|t|used_textures.contains(&t.id)&&!replaced_textures.contains(&t.id)));
    let json=serde_json::to_string(&new).map_err(|e|e.to_string())?;
    if json.len()>64*1024*1024{return Err("Pending mesh data too large".into());}
    Ok(json)
}
impl Packet {
    pub fn parse(json: &str) -> Result<Self, String> {
        if json.len() > 64 * 1024 * 1024 {
            return Err("3D packet too large".into());
        }
        let mut p: Self = serde_json::from_str(json).map_err(|e| e.to_string())?;
        if !matches!(p.version, 1 | 2) || p.meshes.len() > 100000 || !(128..=4096).contains(&p.shadow_size) {
            return Err("Invalid 3D protocol header".into());
        }
        for g in &p.geometries {
            if g.id == 0
                || g.positions.is_empty()
                || g.positions.len() % 3 != 0
                || g.positions.len() != g.normals.len()
                || g.uvs.len() != g.positions.len() / 3 * 2
                || g.indices.is_empty()
                || g.indices.len() % 3 != 0
                || g.indices
                    .iter()
                    .any(|i| *i as usize >= g.positions.len() / 3)
                || g.positions
                    .iter()
                    .chain(&g.normals)
                    .chain(&g.uvs)
                    .any(|v| !v.is_finite())
            {
                return Err("Invalid 3D geometry".into());
            }
        }
        for t in &p.textures {
            if t.id == 0
                || t.width == 0
                || t.height == 0
                || t.width > 8192
                || t.height > 8192
                || t.width as u64 * t.height as u64 * 4 != t.data.len() as u64
                || !matches!(t.filter.as_str(), "nearest" | "linear")
                || t.min_filter.as_deref().is_some_and(|mode| !matches!(mode,
                    "nearest" | "linear" | "nearest-mipmap-nearest" | "linear-mipmap-nearest" |
                    "nearest-mipmap-linear" | "linear-mipmap-linear"))
                || !matches!(t.wrap.as_str(), "repeat" | "clamp" | "mirror")
                || t.wrap_t.as_deref().is_some_and(|mode| !matches!(mode, "repeat" | "clamp" | "mirror"))
            {
                return Err("Invalid 3D texture".into());
            }
        }
        if (!p.art.is_empty() && p.art.len()!=244*4) || p.art.iter().any(|v| !v.is_finite()) {
            return Err("Invalid art parameters".into());
        }
        if p.art.is_empty() && p.lut != 0 {
            return Err("Color LUT requires display settings".into());
        }
        for m in &mut p.meshes {
            if m.uniforms.len()==180 {m.uniforms.resize(UNIFORM_FLOATS,0.0);}
            if m.uniforms.len() != UNIFORM_FLOATS || m.uniforms.iter().any(|v| !v.is_finite())
                || ![193,194].iter().all(|i| (0.0..=4.0).contains(&m.uniforms[*i]))
                || !(0.0..=32.0).contains(&m.uniforms[195]) {
                return Err("Invalid 3D uniforms".into());
            }
        }
        if p.version == 2 {
            // Expand before coalescing so retained resources and draw ordering
            // use the same validated representation as the original protocol.
            let mut meshes = Vec::with_capacity(p.meshes.len());
            for mut base in p.meshes {
                let run = std::mem::take(&mut base.instances);
                if meshes.len() >= 100000 || (base.blend && !run.is_empty()) {
                    return Err("Invalid mesh run".into());
                }
                let index = meshes.len();
                meshes.push(base);
                let mut values = run.into_iter();
                while let Some(bits) = values.next() {
                    let mask = bits as u32;
                    if bits != mask as f64 || meshes.len() >= 100000 {
                        return Err("Invalid mesh mask or count".into());
                    }
                    let mut instance = meshes[index].clone();
                    for i in 0..32 {
                        if mask & (1 << i) == 0 { continue; }
                        let v = values.next().ok_or("Truncated mesh run")? as f32;
                        if !v.is_finite() { return Err("Invalid mesh transform".into()); }
                        instance.uniforms[16 + i] = v;
                    }
                    meshes.push(instance);
                }
            }
            p.version = 1;
            p.meshes = meshes;
        } else if p.meshes.iter().any(|m| !m.instances.is_empty()) {
            return Err("Unexpected mesh run".into());
        }
        Ok(p)
    }
}
impl MeshStage {
    fn pipeline(device:&wgpu::Device,layout:&wgpu::BindGroupLayout,depth_layout:&wgpu::BindGroupLayout,shader:&wgpu::ShaderModule,
                samples:u32,blend:bool,depth:bool,instanced:bool,mask:u8)->wgpu::RenderPipeline {
            let pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: None,
                bind_group_layouts: &[if depth { depth_layout } else { layout }],
                push_constant_ranges: &[],
            });
            let targets = [Some(wgpu::ColorTargetState {
                format: wgpu::TextureFormat::Rgba8Unorm,
                blend: if blend {
                    Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING)
                } else {
                    None
                },
                write_mask: match mask {1=>wgpu::ColorWrites::COLOR,2=>wgpu::ColorWrites::ALPHA,_=>wgpu::ColorWrites::ALL},
            })];
            let instance_attributes = wgpu::vertex_attr_array![
                3=>Float32x4, 4=>Float32x4, 5=>Float32x4, 6=>Float32x4,
                7=>Float32x4, 8=>Float32x4, 9=>Float32x4, 10=>Float32x4,
                11=>Float32x4, 12=>Float32, 13=>Float32x4, 14=>Float32
            ];
            let vertex_layout = wgpu::VertexBufferLayout { array_stride: 32, step_mode: wgpu::VertexStepMode::Vertex, attributes: &wgpu::vertex_attr_array![0=>Float32x3,1=>Float32x3,2=>Float32x2] };
            let instance_layout = wgpu::VertexBufferLayout { array_stride: (INSTANCE_FLOATS * 4) as u64, step_mode: wgpu::VertexStepMode::Instance, attributes: &instance_attributes };
            let buffers = if instanced { vec![vertex_layout, instance_layout] } else { vec![vertex_layout] };
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor{
                label:Some("Blackiron mesh pipeline"),layout:Some(&pl),
                vertex:wgpu::VertexState{module:shader,entry_point:Some(match (depth,instanced) {(true,true)=>"depth_vs_instanced",(true,false)=>"depth_vs",(false,true)=>"vs_instanced",(false,false)=>"vs"}),compilation_options:Default::default(),buffers:&buffers},
                fragment:Some(wgpu::FragmentState{module:shader,entry_point:Some(if depth{"depth_fs"}else if mask!=0{"art_mask"}else{"fs"}),compilation_options:Default::default(),targets:if depth{&[]}else{&targets}}),
                primitive:wgpu::PrimitiveState{cull_mode:None,..Default::default()},
                depth_stencil:Some(wgpu::DepthStencilState{format:wgpu::TextureFormat::Depth32Float,depth_write_enabled:!blend && mask!=2,depth_compare:if mask==2{wgpu::CompareFunction::Always}else{wgpu::CompareFunction::LessEqual},stencil:Default::default(),bias:if depth{wgpu::DepthBiasState{constant:2,slope_scale:1.5,clamp:0.0}}else{Default::default()}}),
                multisample:wgpu::MultisampleState{count:if depth||mask!=0{1}else{samples},..Default::default()},multiview:None,cache:None,
            })
    }

    pub fn new(device: &wgpu::Device, queue: &wgpu::Queue, samples: u32) -> Self {
        assert!(samples == 1 || samples == 4);
        let uniform = wgpu::BindGroupLayoutEntry {
            binding: 0,
            visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: true,
                min_binding_size: std::num::NonZeroU64::new((UNIFORM_FLOATS * 4) as u64),
            },
            count: None,
        };
        let texture = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: true },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        };
        let sampler = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
            count: None,
        };
        let mut entries = vec![uniform];
        for i in 0..4 {
            entries.push(texture(1 + i * 2));
            entries.push(sampler(2 + i * 2));
        }
        entries.push(wgpu::BindGroupLayoutEntry {
            binding: 9,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Depth,
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        });
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("Blackiron mesh materials"),
            entries: &entries,
        });
        let depth_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("Blackiron mesh shadow"),
            entries: &entries[..3],
        });
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("Blackiron mesh shaders"),
            source: wgpu::ShaderSource::Wgsl(include_str!("mesh.wgsl").into()),
        });
        let pipeline = |blend,depth,instanced| Self::pipeline(device,&layout,&depth_layout,&shader,samples,blend,depth,instanced,0);
        let opaque = pipeline(false, false, false);
        let transparent = pipeline(true, false, false);
        let shadow_pipeline = pipeline(false, true, false);
        let instanced_opaque = pipeline(false, false, true);
        let instanced_transparent = pipeline(true, false, true);
        let instanced_shadow = pipeline(false, true, true);
        let white = Self::texture(
            device,
            queue,
            TextureData {
                id: 0,
                width: 1,
                height: 1,
                data: vec![255; 4],
                filter: "linear".into(),
                min_filter: None,
                wrap: "repeat".into(),
                wrap_t: None,
            },
        );
        Self {
            samples,shader,art:None,masks:None,
            geometries: HashMap::new(),
            textures: HashMap::new(),
            white,
            layout,
            depth_layout,
            opaque,
            transparent,
            shadow_pipeline,
            instanced_opaque,
            instanced_transparent,
            instanced_shadow,
            depth: None,
            msaa_color: None,
            shadow: None,
            draws: Vec::new(),
            uniforms: None,
            materials: HashMap::new(),
            shadows: false,
        }
    }
    fn texture(device: &wgpu::Device, queue: &wgpu::Queue, t: TextureData) -> Texture {
        let min_mode = t.min_filter.as_deref().unwrap_or(&t.filter);
        let has_mips = min_mode.contains("mipmap");
        let mut levels = 1;
        if has_mips {
            let (mut w, mut h) = (t.width, t.height);
            while w > 1 || h > 1 {
                w = (w / 2).max(1); h = (h / 2).max(1); levels += 1;
            }
        }
        let texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("Blackiron mesh texture"),
            size: wgpu::Extent3d {
                width: t.width,
                height: t.height,
                depth_or_array_layers: 1,
            },
            mip_level_count: levels,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        let (mut width, mut height, mut pixels) = (t.width, t.height, t.data);
        let mut bytes = 0;
        for level in 0..levels {
            queue.write_texture(
                wgpu::TexelCopyTextureInfo { texture: &texture, mip_level: level, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
                &pixels,
                wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(width * 4), rows_per_image: Some(height) },
                wgpu::Extent3d { width, height, depth_or_array_layers: 1 },
            );
            bytes += pixels.len();
            if level + 1 < levels {
                let next_width = (width / 2).max(1);
                let next_height = (height / 2).max(1);
                let mut next = vec![0u8; (next_width * next_height * 4) as usize];
                for y in 0..next_height {
                    for x in 0..next_width {
                        for channel in 0..4 {
                            let mut sum = 0u32;
                            let mut samples = 0u32;
                            for sy in y * height / next_height..(y + 1) * height / next_height {
                                for sx in x * width / next_width..(x + 1) * width / next_width {
                                    sum += pixels[((sy * width + sx) * 4 + channel) as usize] as u32;
                                    samples += 1;
                                }
                            }
                            next[((y * next_width + x) * 4 + channel) as usize] = ((sum + samples / 2) / samples) as u8;
                        }
                    }
                }
                pixels = next; width = next_width; height = next_height;
            }
        }
        let filter = if t.filter == "nearest" {
            wgpu::FilterMode::Nearest
        } else {
            wgpu::FilterMode::Linear
        };
        let address_mode = |wrap: &str| match wrap {
            "clamp" => wgpu::AddressMode::ClampToEdge,
            "mirror" => wgpu::AddressMode::MirrorRepeat,
            _ => wgpu::AddressMode::Repeat,
        };
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            mag_filter: filter,
            min_filter: if min_mode.starts_with("nearest") { wgpu::FilterMode::Nearest } else { wgpu::FilterMode::Linear },
            mipmap_filter: if matches!(min_mode, "nearest-mipmap-linear" | "linear-mipmap-linear") { wgpu::FilterMode::Linear } else { wgpu::FilterMode::Nearest },
            address_mode_u: address_mode(&t.wrap),
            address_mode_v: address_mode(t.wrap_t.as_deref().unwrap_or(&t.wrap)),
            ..Default::default()
        });
        let view = texture.create_view(&Default::default());
        Texture {
            _texture: texture,
            view,
            sampler,
            bytes,
        }
    }
    fn depth_texture(device: &wgpu::Device, w: u32, h: u32, samples: u32) -> (wgpu::Texture, wgpu::TextureView) {
        let t = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("Blackiron mesh depth"),
            size: wgpu::Extent3d {
                width: w,
                height: h,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: samples,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Depth32Float,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | if samples == 1 { wgpu::TextureUsages::TEXTURE_BINDING } else { wgpu::TextureUsages::empty() },
            view_formats: &[],
        });
        let v = t.create_view(&Default::default());
        (t, v)
    }
    pub fn submit(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        p: Packet,
    ) -> Result<(), String> {
        // Validate all references before mutating retained state.
        let geometry_ids: HashSet<_> = self
            .geometries
            .keys()
            .copied()
            .chain(p.geometries.iter().map(|g| g.id))
            .collect();
        let texture_ids: HashSet<_> = self
            .textures
            .keys()
            .copied()
            .chain(p.textures.iter().map(|t| t.id))
            .collect();
        for m in &p.meshes {
            if !geometry_ids.contains(&m.geometry)
                || m.maps
                    .iter()
                    .any(|id| *id != 0 && !texture_ids.contains(id))
            {
                return Err("Missing mesh resource".into());
            }
        }
        if p.lut!=0 && !texture_ids.contains(&p.lut) {return Err("Missing color LUT".into());}
        if p.art.is_empty(){
            self.art=None;
        }else{
            if p.art[76]>0.5 && self.masks.is_none(){
                self.masks=Some(std::array::from_fn(|i|Self::pipeline(device,&self.layout,&self.depth_layout,&self.shader,1,false,false,i%2==1,1+(i/2) as u8)));
            }
            self.art.get_or_insert_with(||art::Stage::new(device)).upload(queue,&p.art,p.lut);
        }
        let shadow_changed = self.shadow.as_ref().map(|s| s.2) != Some(p.shadow_size);
        if shadow_changed {
            let (t, v) = Self::depth_texture(device, p.shadow_size, p.shadow_size, 1);
            self.shadow = Some((t, v, p.shadow_size));
        }
        let mut previous = std::mem::take(&mut self.draws).into_iter();
        let changed_textures: HashSet<_> = p.textures.iter().map(|t| t.id).collect();
        self.shadows = p.shadows;
        for g in p.geometries {
            let mut data = Vec::with_capacity(g.positions.len() / 3 * 8);
            for i in 0..g.positions.len() / 3 {
                data.extend_from_slice(&g.positions[i * 3..i * 3 + 3]);
                data.extend_from_slice(&g.normals[i * 3..i * 3 + 3]);
                data.extend_from_slice(&g.uvs[i * 2..i * 2 + 2]);
            }
            if let Some(existing) = self.geometries.get_mut(&g.id) {
                if existing.vertices.size() == (data.len()*4) as u64 && existing.indices.size() == (g.indices.len()*4) as u64 {
                    queue.write_buffer(&existing.vertices,0,bytemuck::cast_slice(&data));
                    if existing.index_data != g.indices {
                        queue.write_buffer(&existing.indices,0,bytemuck::cast_slice(&g.indices));
                        existing.index_data=g.indices;
                    }
                    continue;
                }
            }
            let vertices = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("mesh vertices"),
                contents: bytemuck::cast_slice(&data),
                usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
            });
            let indices = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("mesh indices"),
                contents: bytemuck::cast_slice(&g.indices),
                usage: wgpu::BufferUsages::INDEX | wgpu::BufferUsages::COPY_DST,
            });
            self.geometries.insert(
                g.id,
                Geometry {
                    vertices,
                    indices,
                    count: g.indices.len() as u32,
                    bytes: data.len() * 4 + g.indices.len() * 4,
                    index_data:g.indices,
                },
            );
        }
        for t in p.textures {
            self.textures.insert(t.id, Self::texture(device, queue, t));
        }
        let mut used_geometry = HashSet::new();
        let mut used_textures = HashSet::from([p.lut]);
        let groups = batch_meshes(p.meshes);
        if self.uniforms.as_ref().is_none_or(|u| u.1 < groups.len()) {
            let slots = groups.len().next_power_of_two().max(64);
            let buffer = device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("mesh uniforms"),
                size: (slots * UNIFORM_STRIDE) as u64,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            self.uniforms = Some((buffer, slots));
            self.materials.clear();
        }
        if shadow_changed {
            self.materials.clear();
        }
        self.materials.retain(|maps, _| !maps.iter().any(|id| changed_textures.contains(id)));
        let mut values = vec![0f32; groups.len() * UNIFORM_STRIDE / 4];
        for (slot, group) in groups.into_iter().enumerate() {
            let m = &group[0];
            values[slot * UNIFORM_STRIDE / 4..][..UNIFORM_FLOATS].copy_from_slice(&m.uniforms);
            let uniform = (slot * UNIFORM_STRIDE) as u32;
            if !self.materials.contains_key(&m.maps) {
                let material = self.material(device, m.maps);
                self.materials.insert(m.maps, material);
            }
            let instance_values = (group.len() > 1).then(|| instance_data(&group));
            used_geometry.insert(m.geometry);
            for id in m.maps {
                used_textures.insert(id);
            }
            if let Some(mut draw) = previous.next() {
                if draw.maps == m.maps && draw.instances.is_some() == instance_values.is_some() {
                    draw.uniform=uniform;
                    if let (Some(values), Some((buffer, count, capacity))) = (instance_values.as_ref(), draw.instances.as_mut()) {
                        let bytes = bytemuck::cast_slice(values);
                        if bytes.len() <= *capacity {
                            queue.write_buffer(buffer, 0, bytes);
                        } else {
                            *buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                                label: Some("mesh instances"), contents: bytes,
                                usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
                            });
                            *capacity = bytes.len();
                        }
                        *count = group.len() as u32;
                    }
                    draw.occluded=m.uniforms[211]>0.5;
                    draw.geometry=m.geometry;draw.blend=m.blend;draw.shadow=m.shadow;draw.viewmodel=m.viewmodel;
                    self.draws.push(draw);
                    continue;
                }
            }
            self.draws.push(Draw {
                occluded:m.uniforms[211]>0.5,
                geometry: m.geometry,
                uniform,
                maps:m.maps,
                blend: m.blend,
                shadow: m.shadow,
                viewmodel:m.viewmodel,
                instances: instance_values.map(|values| {
                    let bytes = bytemuck::cast_slice(&values);
                    (device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                        label: Some("mesh instances"), contents: bytes,
                        usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
                    }), group.len() as u32, bytes.len())
                }),
            });
        }
        self.geometries.retain(|id, _| used_geometry.contains(id));
        self.textures.retain(|id, _| used_textures.contains(id));
        self.materials.retain(|maps, _| maps.iter().all(|id| *id == 0 || used_textures.contains(id)));
        if let Some((buffer, _)) = &self.uniforms {
            queue.write_buffer(buffer, 0, bytemuck::cast_slice(&values));
        }
        Ok(())
    }
    fn material(&self, device: &wgpu::Device, maps: [u32; 4]) -> Material {
        let mut entries = vec![wgpu::BindGroupEntry {
            binding: 0,
            resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding {
                buffer: &self.uniforms.as_ref().unwrap().0,
                offset: 0,
                size: std::num::NonZeroU64::new((UNIFORM_FLOATS * 4) as u64),
            }),
        }];
        for (i, id) in maps.iter().enumerate() {
            let t = self.textures.get(id).unwrap_or(&self.white);
            entries.push(wgpu::BindGroupEntry { binding: 1 + i as u32 * 2, resource: wgpu::BindingResource::TextureView(&t.view) });
            entries.push(wgpu::BindGroupEntry { binding: 2 + i as u32 * 2, resource: wgpu::BindingResource::Sampler(&t.sampler) });
        }
        let depth = device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &self.depth_layout, entries: &entries[..3] });
        entries.push(wgpu::BindGroupEntry { binding: 9, resource: wgpu::BindingResource::TextureView(&self.shadow.as_ref().unwrap().1) });
        let main = device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &self.layout, entries: &entries });
        Material { main, depth }
    }
    pub fn render(
        &mut self,
        device: &wgpu::Device,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        w: u32,
        h: u32,
        clear: wgpu::Color,
    ) -> bool {
        if self.draws.is_empty() {
            return false;
        }
        let output=(w,h);
        let (w,h)=self.art.as_ref().map_or(output,|a|a.source_size(w,h));
        if self.depth.as_ref().map(|d| (d.2, d.3)) != Some((w, h)) {
            let (t, v) = Self::depth_texture(device, w, h, self.samples);
            self.depth = Some((t, v, w, h));
        }
        if self.samples > 1 && self.msaa_color.as_ref().map(|t| (t.2, t.3)) != Some((w, h)) {
            let texture = device.create_texture(&wgpu::TextureDescriptor {
                label: Some("Blackiron mesh MSAA color"),
                size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
                mip_level_count: 1,
                sample_count: self.samples,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Rgba8Unorm,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
                view_formats: &[],
            });
            let view = texture.create_view(&Default::default());
            self.msaa_color = Some((texture, view, w, h));
        }
        if self.shadows {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("mesh shadows"),
                color_attachments: &[],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &self.shadow.as_ref().unwrap().1,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.0),
                        store: wgpu::StoreOp::Store,
                    }),
                    stencil_ops: None,
                }),
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            for d in &self.draws {
                if !d.shadow || d.viewmodel {
                    continue;
                }
                let g = &self.geometries[&d.geometry];
                pass.set_pipeline(if d.instances.is_some() { &self.instanced_shadow } else { &self.shadow_pipeline });
                pass.set_bind_group(0, &self.materials[&d.maps].depth, &[d.uniform]);
                pass.set_vertex_buffer(0, g.vertices.slice(..));
                if let Some((buffer, _, _)) = &d.instances { pass.set_vertex_buffer(1, buffer.slice(..)); }
                pass.set_index_buffer(g.indices.slice(..), wgpu::IndexFormat::Uint32);
                pass.draw_indexed(0..g.count, 0, 0..d.instances.as_ref().map(|i| i.1).unwrap_or(1));
            }
        }
        let destination=self.art.as_mut().map(|a|a.resize(device,output.0,output.1)).unwrap_or(target);
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("mesh world"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: self.msaa_color.as_ref().map(|t| &t.1).unwrap_or(destination),
                resolve_target: if self.samples > 1 { Some(destination) } else { None },
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(clear),
                    store: if self.samples > 1 { wgpu::StoreOp::Discard } else { wgpu::StoreOp::Store },
                },
            })],
            depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                view: &self.depth.as_ref().unwrap().1,
                depth_ops: Some(wgpu::Operations {
                    load: wgpu::LoadOp::Clear(1.0),
                    store: wgpu::StoreOp::Store,
                }),
                stencil_ops: None,
            }),
            timestamp_writes: None,
            occlusion_query_set: None,
        });
        for viewmodel in [false,true] {
        pass.set_viewport(0.0,0.0,w as f32,h as f32,if viewmodel{0.0}else{0.02},if viewmodel{0.02}else{1.0});
        for d in self.draws.iter().filter(|d| d.viewmodel == viewmodel) {
            let g = &self.geometries[&d.geometry];
            pass.set_pipeline(if d.instances.is_some() {
                if d.blend { &self.instanced_transparent } else { &self.instanced_opaque }
            } else if d.blend {
                &self.transparent
            } else {
                &self.opaque
            });
            pass.set_bind_group(0, &self.materials[&d.maps].main, &[d.uniform]);
            pass.set_vertex_buffer(0, g.vertices.slice(..));
            if let Some((buffer, _, _)) = &d.instances { pass.set_vertex_buffer(1, buffer.slice(..)); }
            pass.set_index_buffer(g.indices.slice(..), wgpu::IndexFormat::Uint32);
            pass.draw_indexed(0..g.count, 0, 0..d.instances.as_ref().map(|i| i.1).unwrap_or(1));
        }
        }
        drop(pass);
        if let Some(a)=&self.art {a.render(self,device,encoder,target);}
        true
    }
    pub fn resources(&self) -> (usize, usize, usize) {
        (
            self.geometries.len(),
            self.textures.len(),
            self.geometries.values().map(|g| g.bytes).sum::<usize>()
                + self.textures.values().map(|t| t.bytes).sum::<usize>()
                + self.art.as_ref().map_or(0,art::Stage::bytes)
                + self.uniforms.as_ref().map_or(0, |u| u.1 * UNIFORM_STRIDE)
                + self.draws.iter().filter_map(|d| d.instances.as_ref().map(|i| i.2)).sum::<usize>()
                + self
                    .depth
                    .as_ref()
                    .map(|d| (d.2 as usize) * (d.3 as usize) * 4 * self.samples as usize)
                    .unwrap_or(0)
                + self.msaa_color.as_ref().map(|t| t.2 as usize * t.3 as usize * 4 * self.samples as usize).unwrap_or(0)
                + self
                    .shadow
                    .as_ref()
                    .map(|s| (s.2 as usize).pow(2) * 4)
                    .unwrap_or(0),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "requires a GPU adapter; exercised explicitly by native validation"]
    fn retained_buffers_and_bind_groups_survive_repeated_submissions() {
        let instance=wgpu::Instance::default();
        let adapter=pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions::default())).expect("GPU adapter required");
        let (device,queue)=pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default(),None)).unwrap();
        let mut stage=MeshStage::new(&device,&queue,1);
        let packet=||Packet {art:vec![],lut:0,version:1,geometries:vec![GeometryData{id:1,positions:vec![0.0,0.0,0.0,1.0,0.0,0.0,0.0,1.0,0.0],normals:vec![0.0;9],uvs:vec![0.0;6],indices:vec![0,1,2]}],textures:vec![],meshes:vec![MeshData{instances:vec![],geometry:1,maps:[0;4],uniforms:vec![0.0;UNIFORM_FLOATS],blend:false,shadow:true,viewmodel:false}],shadows:true,shadow_size:128};
        stage.submit(&device,&queue,packet()).unwrap();
        let uniform=stage.uniforms.as_ref().unwrap().0.clone();let bind=stage.materials[&[0;4]].main.clone();let vertex=stage.geometries[&1].vertices.clone();
        for _ in 0..120 { stage.submit(&device,&queue,packet()).unwrap(); }
        assert_eq!(stage.uniforms.as_ref().unwrap().0,uniform);assert_eq!(stage.materials[&[0;4]].main,bind);assert_eq!(stage.geometries[&1].vertices,vertex);
        let mut changed=packet();changed.shadow_size=256;stage.submit(&device,&queue,changed).unwrap();
        assert_ne!(stage.materials[&[0;4]].main,bind,"shadow replacement must rebind its texture view");
        let mut empty=packet();empty.meshes.clear();empty.geometries.clear();stage.submit(&device,&queue,empty).unwrap();
        assert!(stage.draws.is_empty());assert_eq!(stage.resources().0,0);
        queue.submit([]);device.poll(wgpu::Maintain::Wait);
    }
    #[test]
    #[ignore = "requires a GPU adapter with 4x MSAA; exercised explicitly by native validation"]
    fn four_sample_mesh_resolves_antialiased_edges() {
        let pixels = render_triangle(|_| {});
        assert!(pixels.chunks_exact(4).any(|pixel| pixel[0] > 0 && pixel[0] < 255), "resolved triangle should have partial-coverage edge pixels");
    }

    #[test]
    #[ignore = "requires a GPU adapter; exercised explicitly by native validation"]
    fn atmospheric_layer_and_tone_curve_reach_native_pixels() {
        let pixels = render_triangle(|u| {
            u[71] = 2.0; // Reinhard
            u[78] = 4.0; // eye at z=4
            u[79] = 1.0; // exposure
            u[96] = 1.0; // red fog over a white triangle
            u[147] = 0.3; // layer density
            u[155] = 5.0; // height falloff
            u[171] = -1.0; // orthographic rays along -Z
        });
        let at = |y: usize| &pixels[(y * 64 + 32) * 4..(y * 64 + 33) * 4];
        let (high, low) = (at(18), at(46));
        // Red stays at 1 in linear space. Gamma-corrected Reinhard yields ~186.
        assert!((183..=189).contains(&high[0]) && high[0] == low[0], "{high:?}, {low:?}");
        assert!(high[1] > 170 && low[1] < 15, "expected redder fog below: {high:?}, {low:?}");
    }

    #[test]
    #[ignore = "requires GPU"]
    fn display_effects_resolve_msaa_and_mask() {
        let mut p=vec![0.0;244*4];
        p[..2].fill(1.);
        p[12..24].fill(1.);
        p[72]=1.;
        p[81]=1.;
        let green=render_styled_triangle(|_|{},p.clone());
        let center=(32*64+32)*4;
        assert_eq!(&green[center..center+4],&[0,255,0,255]);
        p[72]=0.;
        p[74]=0.5;
        p[76]=1.;
        p[336]=1.;
        p[343]=1.;
        let red=render_styled_triangle(|u|u[195]=1.,p);
        assert_eq!(&red[center..center+4],&[255,0,0,255]);
        assert_eq!(&red[..4],&[0,0,0,255]);
    }
    #[test]
    #[ignore = "requires GPU"]
    fn native_diffuse_bands_and_volume() {
        let center=(32*64+32)*4;
        let lambert=|u:&mut [f32]| {
            u[70]=1.;
            u[78]=4.;
            u[87]=1.;
            u[88]=0.916515;
            u[90]=0.4;
            u[92..95].fill(1.);
        };
        let plain=render_triangle(lambert);
        let banded=render_triangle(|u| {
            lambert(u);
            u[180]=2.;
            u[182..184].fill(1.);
            u[188..192].fill(1.);
            u[192]=1.;
        });
        assert!(plain[center]>90 && banded[center]<2);
        let mist=render_triangle(|u| {
            u[78]=4.;
            u[171]= -1.;
            u[194]=1.;
            u[214]=2.;
            u[215]=0.6;
            u[218]=1.;
            u[219]=8.;
        });
        assert!(mist[center+2]>250 && mist[center]<8);
    }
    fn render_triangle(configure: impl FnOnce(&mut [f32])) -> Vec<u8> {
        render_styled_triangle(configure,vec![])
    }
    fn render_styled_triangle(configure: impl FnOnce(&mut [f32]),art:Vec<f32>) -> Vec<u8> {
        let instance = wgpu::Instance::default();
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions::default())).expect("GPU adapter required");
        let color = adapter.get_texture_format_features(wgpu::TextureFormat::Rgba8Unorm).flags;
        let depth = adapter.get_texture_format_features(wgpu::TextureFormat::Depth32Float).flags;
        assert!(color.contains(wgpu::TextureFormatFeatureFlags::MULTISAMPLE_X4 | wgpu::TextureFormatFeatureFlags::MULTISAMPLE_RESOLVE));
        assert!(depth.contains(wgpu::TextureFormatFeatureFlags::MULTISAMPLE_X4));
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default(), None)).unwrap();
        device.push_error_scope(wgpu::ErrorFilter::Validation);
        let mut stage = MeshStage::new(&device, &queue, 4);
        let mut uniforms = vec![0.0; UNIFORM_FLOATS];
        for offset in [0, 16, 32, 48] { for diagonal in 0..4 { uniforms[offset + diagonal * 5] = 1.0; } }
        uniforms[64..67].fill(1.0);
        uniforms[67] = 1.0;
        uniforms[70] = 2.0; // Unlit material.
        uniforms[75] = -1.0; // No alpha cutout.
        configure(&mut uniforms);
        let scaled=art.get(74)==Some(&0.5);
        stage.submit(&device, &queue, Packet {
            art,lut:0,version: 1,
            geometries: vec![GeometryData {
                id: 1,
                positions: vec![-0.8, -0.8, 0.0, 0.8, -0.8, 0.0, 0.0, 0.8, 0.0],
                normals: vec![0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0],
                uvs: vec![0.0; 6],
                indices: vec![0, 1, 2],
            }],
            textures: vec![],
            meshes: vec![MeshData { instances: vec![], geometry: 1, maps: [0; 4], uniforms, blend: false, shadow: false, viewmodel: false }],
            shadows: false,
            shadow_size: 128,
        }).unwrap();
        let target = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("MSAA test resolve target"),
            size: wgpu::Extent3d { width: 64, height: 64, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let view = target.create_view(&Default::default());
        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("MSAA test") });
        assert!(stage.render(&device, &mut encoder, &view, 64, 64, wgpu::Color::BLACK));
        assert_eq!(stage.msaa_color.as_ref().unwrap().0.sample_count(), 4);
        assert_eq!(stage.msaa_color.as_ref().unwrap().2,if scaled{32}else{64});
        assert_eq!(stage.depth.as_ref().unwrap().0.sample_count(), 4);
        assert_eq!(stage.shadow.as_ref().unwrap().0.sample_count(), 1);
        let readback = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("MSAA test readback"), size: 64 * 64 * 4,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        encoder.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo { texture: &target, mip_level: 0, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
            wgpu::TexelCopyBufferInfo { buffer: &readback, layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(256), rows_per_image: Some(64) } },
            wgpu::Extent3d { width: 64, height: 64, depth_or_array_layers: 1 },
        );
        queue.submit(Some(encoder.finish()));
        let slice = readback.slice(..);
        let (tx, rx) = std::sync::mpsc::channel();
        slice.map_async(wgpu::MapMode::Read, move |result| { let _ = tx.send(result); });
        device.poll(wgpu::Maintain::Wait);
        rx.recv().unwrap().unwrap();
        let pixels = slice.get_mapped_range();
        let result = pixels.to_vec();
        drop(pixels);
        readback.unmap();
        if let Some(error)=pollster::block_on(device.pop_error_scope()){panic!("GPU validation failed {error}");}
        result
    }
    #[test]
    #[ignore = "requires a GPU adapter; exercised explicitly by native validation"]
    fn repeated_meshes_share_native_draw_and_preserve_instance_colors() {
        let instance = wgpu::Instance::default();
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions::default())).expect("GPU adapter required");
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default(), None)).unwrap();
        device.push_error_scope(wgpu::ErrorFilter::Validation);
        let mut stage = MeshStage::new(&device, &queue, 1);
        let mut first = vec![0.0; UNIFORM_FLOATS];
        first[174] = 1.0; first[175] = 1.0;
        for offset in [0, 16, 32, 48] { for diagonal in 0..4 { first[offset + diagonal * 5] = 1.0; } }
        first[28] = -0.5;
        first[64] = 1.0; first[67] = 1.0;
        first[70] = 2.0; first[75] = -1.0; first[106] = 1.0;
        let mut second = first.clone();
        second[28] = 0.5;
        second[64] = 0.0; second[65] = 1.0;
        stage.submit(&device, &queue, Packet {
            art:vec![],lut:0,version: 1,
            geometries: vec![GeometryData {
                id: 1,
                positions: vec![-0.25, -0.25, 0.0, 0.25, -0.25, 0.0, 0.0, 0.25, 0.0],
                normals: vec![0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0],
                uvs: vec![0.0; 6], indices: vec![0, 1, 2],
            }],
            textures: vec![],
            meshes: vec![first, second].into_iter().map(|uniforms| MeshData {
                instances: vec![], geometry: 1, maps: [0; 4], uniforms, blend: false, shadow: true, viewmodel: false,
            }).collect(),
            shadows: true, shadow_size: 128,
        }).unwrap();
        assert_eq!(stage.draws.len(), 1);
        assert_eq!(stage.draws[0].instances.as_ref().unwrap().1, 2);
        let target = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("instancing readback target"),
            size: wgpu::Extent3d { width: 64, height: 64, depth_or_array_layers: 1 },
            mip_level_count: 1, sample_count: 1, dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let view = target.create_view(&Default::default());
        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("instancing test") });
        assert!(stage.render(&device, &mut encoder, &view, 64, 64, wgpu::Color::BLACK));
        let readback = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("instancing readback"), size: 64 * 64 * 4,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        encoder.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo { texture: &target, mip_level: 0, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
            wgpu::TexelCopyBufferInfo { buffer: &readback, layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(256), rows_per_image: Some(64) } },
            wgpu::Extent3d { width: 64, height: 64, depth_or_array_layers: 1 },
        );
        queue.submit(Some(encoder.finish()));
        let slice = readback.slice(..);
        let (tx, rx) = std::sync::mpsc::channel();
        slice.map_async(wgpu::MapMode::Read, move |result| { let _ = tx.send(result); });
        device.poll(wgpu::Maintain::Wait);
        rx.recv().unwrap().unwrap();
        let pixels = slice.get_mapped_range();
        let left = &pixels[(32 * 64 + 16) * 4..(32 * 64 + 16) * 4 + 4];
        let right = &pixels[(32 * 64 + 48) * 4..(32 * 64 + 48) * 4 + 4];
        assert!(left[0] > left[1] * 2 && left[0] > 100, "first instance should be red: {left:?}");
        assert!(right[1] > right[0] * 2 && right[1] > 100, "second instance should be green: {right:?}");
        drop(pixels); readback.unmap();
        let mip = MeshStage::texture(&device, &queue, TextureData {
            id: 2, width: 3, height: 3, data: vec![128; 36], filter: "linear".into(),
            min_filter: Some("linear-mipmap-linear".into()), wrap: "repeat".into(), wrap_t: None,
        });
        assert_eq!(mip._texture.mip_level_count(), 2);
        assert_eq!(mip.bytes, 40);
        assert!(pollster::block_on(device.pop_error_scope()).is_none());
    }
    #[test]
    #[ignore = "requires a GPU adapter; exercised explicitly by native validation"]
    fn many_objects_share_bindings_and_keep_their_own_values() {
        let instance = wgpu::Instance::default();
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions::default())).expect("GPU adapter required");
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default(), None)).unwrap();
        device.push_error_scope(wgpu::ErrorFilter::Validation);
        let mut stage = MeshStage::new(&device, &queue, 1);
        let mut first = vec![0.0; UNIFORM_FLOATS];
        first[174] = 1.0; first[175] = 1.0;
        for offset in [0, 16, 32, 48] { for diagonal in 0..4 { first[offset + diagonal * 5] = 1.0; } }
        first[28] = -0.5;
        first[64] = 1.0; first[67] = 1.0;
        first[70] = 2.0; first[75] = -1.0; first[106] = 1.0;
        let mut second = first.clone();
        second[28] = 0.5;
        second[64] = 0.0; second[65] = 1.0;
        stage.submit(&device, &queue, Packet {
            art:vec![],lut:0,version: 1,
            geometries: vec![GeometryData {
                id: 1,
                positions: vec![-0.25, -0.25, 0.0, 0.25, -0.25, 0.0, 0.0, 0.25, 0.0],
                normals: vec![0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0],
                uvs: vec![0.0; 6], indices: vec![0, 1, 2],
            }],
            textures: vec![],
            // Roughness is not an instance value, so each of these is a draw of its own.
            meshes: (0..700).map(|n| {
                let mut uniforms = if n == 699 { second.clone() } else { first.clone() };
                uniforms[68] = n as f32 / 700.0;
                MeshData { instances: vec![], geometry: 1, maps: [0; 4], uniforms, blend: false, shadow: true, viewmodel: false }
            }).collect(),
            shadows: true, shadow_size: 128,
        }).unwrap();
        assert_eq!(stage.draws.len(), 700);
        assert_eq!(stage.materials.len(), 1);
        let target = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("instancing readback target"),
            size: wgpu::Extent3d { width: 64, height: 64, depth_or_array_layers: 1 },
            mip_level_count: 1, sample_count: 1, dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let view = target.create_view(&Default::default());
        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("instancing test") });
        assert!(stage.render(&device, &mut encoder, &view, 64, 64, wgpu::Color::BLACK));
        let readback = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("instancing readback"), size: 64 * 64 * 4,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        encoder.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo { texture: &target, mip_level: 0, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
            wgpu::TexelCopyBufferInfo { buffer: &readback, layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(256), rows_per_image: Some(64) } },
            wgpu::Extent3d { width: 64, height: 64, depth_or_array_layers: 1 },
        );
        queue.submit(Some(encoder.finish()));
        let slice = readback.slice(..);
        let (tx, rx) = std::sync::mpsc::channel();
        slice.map_async(wgpu::MapMode::Read, move |result| { let _ = tx.send(result); });
        device.poll(wgpu::Maintain::Wait);
        rx.recv().unwrap().unwrap();
        let pixels = slice.get_mapped_range();
        let left = &pixels[(32 * 64 + 16) * 4..(32 * 64 + 16) * 4 + 4];
        let right = &pixels[(32 * 64 + 48) * 4..(32 * 64 + 48) * 4 + 4];
        assert!(left[0] > left[1] * 2 && left[0] > 100, "first instance should be red: {left:?}");
        assert!(right[1] > right[0] * 2 && right[1] > 100, "second instance should be green: {right:?}");
        drop(pixels); readback.unmap();
        let mip = MeshStage::texture(&device, &queue, TextureData {
            id: 2, width: 3, height: 3, data: vec![128; 36], filter: "linear".into(),
            min_filter: Some("linear-mipmap-linear".into()), wrap: "repeat".into(), wrap_t: None,
        });
        assert_eq!(mip._texture.mip_level_count(), 2);
        assert_eq!(mip.bytes, 40);
        assert!(pollster::block_on(device.pop_error_scope()).is_none());
    }
    #[test]
    fn blended_neighbours_batch_in_order_and_split_on_state() {
        let mesh = |x: f32, alpha: f32, glow: f32, blend: bool, maps: [u32; 4]| {
            let mut uniforms = vec![0.0; UNIFORM_FLOATS];
            uniforms[28] = x;
            uniforms[67] = alpha;
            uniforms[70] = 2.0;
            uniforms[174] = 1.0;
            uniforms[175] = 1.0;
            uniforms[176] = glow;
            MeshData { instances: vec![], geometry: 1, maps, uniforms, blend, shadow: false, viewmodel: false }
        };
        let groups = batch_meshes(vec![
            mesh(0.0, 1.0, 0.0, false, [0; 4]),
            mesh(1.0, 0.8, 0.0, true, [3, 0, 0, 0]),
            mesh(2.0, 0.4, 2.0, true, [3, 0, 0, 0]),
            mesh(3.0, 0.2, 1.0, true, [3, 0, 0, 0]),
            mesh(4.0, 0.5, 0.0, true, [4, 0, 0, 0]),
            mesh(5.0, 0.5, 0.0, true, [3, 0, 0, 0]),
        ]);
        assert_eq!(groups.iter().map(|g| g.len()).collect::<Vec<_>>(), vec![1, 3, 1, 1]);
        let data = instance_data(&groups[1]);
        assert_eq!(data.len(), 3 * INSTANCE_FLOATS);
        // Back-to-front order survives, with each instance's own offset, opacity and glow.
        let at = |i: usize, f: usize| data[i * INSTANCE_FLOATS + f];
        assert_eq!([at(0, 12), at(1, 12), at(2, 12)], [1.0, 2.0, 3.0]);
        assert_eq!([at(0, 35), at(1, 35), at(2, 35)], [0.8, 0.4, 0.2]);
        assert_eq!([at(0, 41), at(1, 41), at(2, 41)], [0.0, 2.0, 1.0]);
        assert_eq!([at(0, 39), at(0, 40)], [1.0, 1.0]);
    }
    #[test]
    fn coalescing_retains_referenced_pending_resources_only() {
        let first=r#"{"version":1,"geometries":[{"id":1,"positions":[0,0,0,1,0,0,0,1,0],"normals":[0,0,1,0,0,1,0,0,1],"uvs":[0,0,1,0,0,1],"indices":[0,1,2]}],"textures":[],"meshes":[]}"#;
        let next=serde_json::json!({"version":1,"geometries":[],"textures":[],"meshes":[{"geometry":1,"maps":[0,0,0,0],"uniforms":vec![0;UNIFORM_FLOATS],"blend":false,"shadow":false}]}).to_string();
        let merged=Packet::parse(&coalesce(first,&next).unwrap()).unwrap();
        assert_eq!(merged.geometries.len(),1);assert_eq!(merged.meshes.len(),1);
        let empty=r#"{"version":1,"geometries":[],"textures":[],"meshes":[]}"#;
        assert!(Packet::parse(&coalesce(first,empty).unwrap()).unwrap().geometries.is_empty());
    }
    #[test]
    fn compressed_runs_use_the_first_matrix_as_base_and_validate_lengths() {
        let packet = |instances: Vec<f64>| serde_json::json!({
            "version":2,"geometries":[],"textures":[],"meshes":[{
                "geometry":1,"maps":[0,0,0,0],"uniforms":vec![0;180],
                "blend":false,"shadow":true,"instances":instances
            }]
        }).to_string();
        let p = Packet::parse(&packet(vec![4096., 5., 2147483648., 7., 0.])).unwrap();
        assert_eq!(p.meshes.len(), 4);
        assert_eq!(p.meshes[1].uniforms[28], 5.);
        assert_eq!(p.meshes[2].uniforms[28], 0.);
        assert_eq!(p.meshes[2].uniforms[47], 7.);
        assert_eq!(p.meshes[3].uniforms[47], 0.);
        for bad in [vec![2.], vec![-1.], vec![0.1], vec![1.,1e80], vec![0.;100000]] {
            assert!(Packet::parse(&packet(bad)).is_err());
        }
    }
    #[test]
    fn packet_rejects_wrong_version_and_invalid_geometry() {
        assert!(
            Packet::parse(r#"{"version":3,"geometries":[],"textures":[],"meshes":[]}"#).is_err()
        );
        assert!(Packet::parse(r#"{"version":1,"geometries":[{"id":1,"positions":[0,0,0],"normals":[0,1,0],"uvs":[0,0],"indices":[0,1,2]}],"textures":[],"meshes":[]}"#).is_err());
        assert!(
            Packet::parse(r#"{"version":1,"geometries":[],"textures":[],"meshes":[]}"#).is_ok()
        );
    }
    #[test]
    fn texture_packet_accepts_independent_wrap_and_rejects_invalid_modes() {
        let mut packet = serde_json::json!({
            "version": 1, "geometries": [], "meshes": [],
            "textures": [{"id": 1, "width": 1, "height": 1, "data": [255, 255, 255, 255],
                "filter": "linear", "wrap": "clamp", "wrapT": "mirror"}]
        });
        assert!(Packet::parse(&packet.to_string()).is_ok());
        packet["textures"][0].as_object_mut().unwrap().remove("wrapT");
        assert!(Packet::parse(&packet.to_string()).is_ok(), "old packets use U wrap for V");
        packet["textures"][0]["wrapT"] = "invalid".into();
        assert!(Packet::parse(&packet.to_string()).is_err());
        packet["textures"][0]["wrapT"] = "repeat".into();
        packet["textures"][0]["filter"] = "invalid".into();
        assert!(Packet::parse(&packet.to_string()).is_err());
        packet["textures"][0]["filter"] = "linear".into();
        packet["textures"][0]["minFilter"] = "linear-mipmap-linear".into();
        assert!(Packet::parse(&packet.to_string()).is_ok());
        packet["textures"][0]["minFilter"] = "invalid".into();
        assert!(Packet::parse(&packet.to_string()).is_err());
    }
}
