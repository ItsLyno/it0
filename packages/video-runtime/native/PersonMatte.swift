import AVFoundation
import CoreImage
import Vision

struct MatteFailure: LocalizedError {
  let errorDescription: String?
}

func writeMatte(from source: URL, to target: URL) async throws {
  let asset = AVURLAsset(url: source)
  guard let track = try await asset.loadTracks(withMediaType: .video).first else {
    throw MatteFailure(errorDescription: "The clip has no picture.")
  }
  let size = try await track.load(.naturalSize)
  let frame = CGRect(origin: .zero, size: size)
  let pixels: [String: Any] = [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: Int(size.width),
    kCVPixelBufferHeightKey as String: Int(size.height),
  ]

  let reader = try AVAssetReader(asset: asset)
  let output = AVAssetReaderTrackOutput(
    track: track,
    outputSettings: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA
    ])
  reader.add(output)
  guard reader.startReading() else {
    throw reader.error ?? MatteFailure(errorDescription: "The clip could not be read.")
  }

  let writer = try AVAssetWriter(outputURL: target, fileType: .mov)
  let input = AVAssetWriterInput(
    mediaType: .video,
    outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: Int(size.width),
      AVVideoHeightKey: Int(size.height),
    ])
  let adaptor = AVAssetWriterInputPixelBufferAdaptor(
    assetWriterInput: input, sourcePixelBufferAttributes: pixels)
  writer.add(input)
  guard writer.startWriting() else {
    throw writer.error ?? MatteFailure(errorDescription: "The mask could not be written.")
  }
  writer.startSession(atSourceTime: .zero)

  let request = VNGeneratePersonSegmentationRequest()
  request.qualityLevel = .accurate
  request.outputPixelFormat = kCVPixelFormatType_OneComponent8
  let handler = VNSequenceRequestHandler()
  let context = CIContext(options: [.workingColorSpace: NSNull()])
  let black = CIImage(color: .black).cropped(to: frame)

  while let sample = output.copyNextSampleBuffer() {
    guard let picture = CMSampleBufferGetImageBuffer(sample) else { continue }
    try handler.perform([request], on: picture)
    var image = black
    if let mask = request.results?.first?.pixelBuffer {
      let found = CIImage(cvPixelBuffer: mask, options: [.colorSpace: NSNull()])
      image =
        found
        .transformed(
          by: CGAffineTransform(
            scaleX: size.width / found.extent.width, y: size.height / found.extent.height)
        )
        .applyingFilter(
          "CIColorMatrix",
          parameters: [
            "inputGVector": CIVector(x: 1, y: 0, z: 0, w: 0),
            "inputBVector": CIVector(x: 1, y: 0, z: 0, w: 0),
          ]
        )
        .composited(over: black)
    }
    var drawn: CVPixelBuffer?
    guard let pool = adaptor.pixelBufferPool,
      CVPixelBufferPoolCreatePixelBuffer(nil, pool, &drawn) == kCVReturnSuccess,
      let drawn
    else { throw MatteFailure(errorDescription: "The mask has no memory to draw in.") }
    context.render(image, to: drawn, bounds: frame, colorSpace: nil)
    while !input.isReadyForMoreMediaData {
      if writer.status == .failed { break }
      try await Task.sleep(nanoseconds: 1_000_000)
    }
    guard
      adaptor.append(
        drawn, withPresentationTime: CMSampleBufferGetPresentationTimeStamp(sample))
    else {
      throw writer.error ?? MatteFailure(errorDescription: "The mask could not be written.")
    }
  }
  if reader.status == .failed, let error = reader.error { throw error }
  input.markAsFinished()
  await writer.finishWriting()
  if writer.status == .failed, let error = writer.error { throw error }
}

@main
struct PersonMatte {
  static func main() async {
    let arguments = CommandLine.arguments
    guard arguments.count == 3 else {
      FileHandle.standardError.write(Data("usage: person-matte <clip> <mask.mov>\n".utf8))
      exit(2)
    }
    do {
      try await writeMatte(
        from: URL(fileURLWithPath: arguments[1]), to: URL(fileURLWithPath: arguments[2]))
    } catch {
      FileHandle.standardError.write(Data("\(error.localizedDescription)\n".utf8))
      exit(1)
    }
  }
}
