import Metal
import QuartzCore
import BlackironKernel

/// The kernel's wgpu renderer drawing into this view's CAMetalLayer. Swift only forwards
/// textures and frames; the shaders, targets, bloom and composite live in the kernel, the
/// same code the desktop and Android hosts run.
final class BlackironRenderer {
    /// One frame as the kernel left it: pointers into kernel memory, valid until the next run.
    struct Frame {
        var vertices: UnsafeRawPointer
        var vertexCount: Int
        var commands: UnsafePointer<UInt32>
        var commandCount: Int
        var post: [Float]
    }

    private let handle: OpaquePointer

    init?(layer: CAMetalLayer, drawableSize: CGSize) {
        let ptr = Unmanaged.passUnretained(layer).toOpaque()
        guard let h = blackiron_render_new_metal_layer(ptr, UInt32(max(1, drawableSize.width)), UInt32(max(1, drawableSize.height)), 32768) else { return nil }
        handle = h
    }

    func resize(width: Int, height: Int) {
        blackiron_render_resize(handle, UInt32(max(1, width)), UInt32(max(1, height)))
    }

    func uploadTexture(slot: Int, width: Int, height: Int, bytes: UnsafeRawPointer) {
        blackiron_render_upload_texture(handle, UInt32(slot), UInt32(width), UInt32(height), bytes.assumingMemoryBound(to: UInt8.self))
    }

    /// One map of an atlas sheet; `format` is 0 for RGBA, 1 for BC7, 2 for ETC2.
    func uploadSheet(_ sheet: Int, normals: Bool, format: UInt32, width: Int, height: Int, levels: Int, bytes: UnsafeRawPointer, length: Int) -> Bool {
        blackiron_render_upload_sheet(handle, UInt32(sheet), normals ? 1 : 0, format, UInt32(width), UInt32(height), UInt32(levels), bytes.assumingMemoryBound(to: UInt8.self), UInt32(length)) != 0
    }

    func dropSheet(_ sheet: Int) {
        blackiron_render_drop_sheet(handle, UInt32(sheet))
    }

    /// Compressed texture forms the GPU samples, as the script names them.
    var textureFormats: String {
        let bits = blackiron_render_texture_formats(handle)
        return [bits & 1 != 0 ? "bc7" : nil, bits & 2 != 0 ? "etc2" : nil].compactMap { $0 }.joined(separator: ",")
    }

    func meshResources() -> [String: Double] {
        ["geometries": Double(blackiron_render_mesh_resource(handle, 0)), "textures": Double(blackiron_render_mesh_resource(handle, 1)), "meshBytes": Double(blackiron_render_mesh_resource(handle, 2))]
    }

    func submit3D(_ packet: String) -> Bool {
        let bytes = Array(packet.utf8)
        return bytes.withUnsafeBufferPointer { blackiron_render_mesh(handle, $0.baseAddress, UInt32($0.count)) != 0 }
    }

    /// Present a frame; with `capture` the image is read back for `takeCapture`.
    @discardableResult
    func render(_ f: Frame, capture: Bool = false) -> Bool {
        f.post.withUnsafeBufferPointer { p in
            blackiron_render_frame(handle, f.vertices.assumingMemoryBound(to: Float.self), UInt32(f.vertexCount), f.commands, UInt32(f.commandCount), p.baseAddress, UInt32(p.count), capture ? 1 : 0) != 0
        }
    }

    /// The last captured frame as tightly packed RGBA.
    func takeCapture() -> (width: Int, height: Int, rgba: Data)? {
        var w: UInt32 = 0
        var h: UInt32 = 0
        let bytes = blackiron_render_capture_size(handle, &w, &h)
        guard bytes > 0 else { return nil }
        var data = Data(count: Int(bytes))
        data.withUnsafeMutableBytes { buf in
            _ = blackiron_render_capture_read(handle, buf.baseAddress!.assumingMemoryBound(to: UInt8.self), bytes)
        }
        return (Int(w), Int(h), data)
    }

    deinit { blackiron_render_free(handle) }
}
