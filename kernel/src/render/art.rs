use super::MeshStage;

struct Targets {
    scene: wgpu::TextureView,
    mask: wgpu::TextureView,
    depth: wgpu::TextureView,
    key: (u32, u32, u32, u32, bool),
}
pub(super) struct Stage {
    uniform: wgpu::Buffer,
    pipeline: wgpu::RenderPipeline,
    targets: Option<Targets>,
    lut: u32,
    scale: f32,
    geometry: bool,
}
impl Stage {
    pub(super) fn new(device: &wgpu::Device) -> Self {
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("Blackiron display effects"),
            source: wgpu::ShaderSource::Wgsl(include_str!("art.wgsl").into()),
        });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("Blackiron display effects"),
            layout: None,
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::TextureFormat::Rgba8Unorm.into())],
            }),
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            multiview: None,
            cache: None,
        });
        let uniform = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("ArtFrame3D"),
            size: 244 * 16,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        Self {
            pipeline,
            uniform,
            targets: None,
            lut: 0,
            scale: 1.,
            geometry: false,
        }
    }
    pub(super) fn upload(&mut self, queue: &wgpu::Queue, data: &[f32], lut: u32) {
        self.lut = lut;
        self.scale = if data[74] > 0. {
            data[74].clamp(0.5, 1.)
        } else {
            1.
        };
        self.geometry = data[76] > 0.5;
        queue.write_buffer(&self.uniform, 0, bytemuck::cast_slice(data));
    }
    pub(super) fn bytes(&self) -> usize {
        244 * 16
            + self.targets.as_ref().map_or(0, |t| {
                let (w, h, sw, sh, geometry) = t.key;
                sw as usize * sh as usize * 4
                    + if geometry {
                        w as usize * h as usize * 8
                    } else {
                        8
                    }
            })
    }
    pub(super) fn source_size(&self, w: u32, h: u32) -> (u32, u32) {
        let scale = |x: u32| ((x as f32 * self.scale).round() as u32).max(1);
        (scale(w), scale(h))
    }
    pub(super) fn resize(&mut self, device: &wgpu::Device, w: u32, h: u32) -> &wgpu::TextureView {
        let (sw, sh) = self.source_size(w, h);
        let key = (w, h, sw, sh, self.geometry);
        if self.targets.as_ref().map(|t| t.key) != Some(key) {
            let view = |format, width, height| {
                device
                    .create_texture(&wgpu::TextureDescriptor {
                        label: Some("ArtFrame3D target"),
                        size: wgpu::Extent3d {
                            width,
                            height,
                            depth_or_array_layers: 1,
                        },
                        mip_level_count: 1,
                        sample_count: 1,
                        dimension: wgpu::TextureDimension::D2,
                        format,
                        usage: wgpu::TextureUsages::RENDER_ATTACHMENT
                            | wgpu::TextureUsages::TEXTURE_BINDING,
                        view_formats: &[],
                    })
                    .create_view(&Default::default())
            };
            let (mw, mh) = if self.geometry { (w, h) } else { (1, 1) };
            self.targets = Some(Targets {
                key,
                scene: view(wgpu::TextureFormat::Rgba8Unorm, sw, sh),
                mask: view(wgpu::TextureFormat::Rgba8Unorm, mw, mh),
                depth: view(wgpu::TextureFormat::Depth32Float, mw, mh),
            });
        }
        &self.targets.as_ref().unwrap().scene
    }
    pub(super) fn render(
        &self,
        stage: &MeshStage,
        device: &wgpu::Device,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
    ) {
        let t = self.targets.as_ref().unwrap();
        if self.geometry {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("Blackiron geometry contours"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &t.mask,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color {
                            r: 0.5,
                            g: 0.5,
                            b: 0.,
                            a: 0.,
                        }),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &t.depth,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.),
                        store: wgpu::StoreOp::Store,
                    }),
                    stencil_ops: None,
                }),
                ..Default::default()
            });
            for hidden in [false, true] {
                for d in stage
                    .draws
                    .iter()
                    .filter(|d| !d.blend && !d.viewmodel && (!hidden || d.occluded))
                {
                    let g = &stage.geometries[&d.geometry];
                    pass.set_pipeline(
                        &stage.masks.as_ref().unwrap()
                            [2 * hidden as usize + d.instances.is_some() as usize],
                    );
                    pass.set_bind_group(0, &stage.materials[&d.maps].main, &[d.uniform]);
                    pass.set_vertex_buffer(0, g.vertices.slice(..));
                    if let Some((buffer, _, _)) = &d.instances {
                        pass.set_vertex_buffer(1, buffer.slice(..));
                    }
                    pass.set_index_buffer(g.indices.slice(..), wgpu::IndexFormat::Uint32);
                    pass.draw_indexed(0..g.count, 0, 0..d.instances.as_ref().map_or(1, |i| i.1));
                }
            }
        }
        let lut = &stage.textures.get(&self.lut).unwrap_or(&stage.white).view;
        let mut entries = vec![wgpu::BindGroupEntry {
            binding: 0,
            resource: self.uniform.as_entire_binding(),
        }];
        for (i, view) in [&t.scene, &t.mask, &t.depth, lut].into_iter().enumerate() {
            entries.push(wgpu::BindGroupEntry {
                binding: i as u32 + 1,
                resource: wgpu::BindingResource::TextureView(view),
            });
        }
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &self.pipeline.get_bind_group_layout(0),
            entries: &entries,
        });
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("Blackiron display effects"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                    store: wgpu::StoreOp::Store,
                },
            })],
            ..Default::default()
        });
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.draw(0..3, 0..1);
    }
}
