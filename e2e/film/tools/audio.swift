import AVFoundation
let a = AVURLAsset(url: URL(fileURLWithPath: CommandLine.arguments[1]))
let v = a.tracks(withMediaType: .video)[0], s = a.tracks(withMediaType: .audio)[0]
print("fps", v.nominalFrameRate, "video", v.timeRange.duration.seconds, "audio", s.timeRange.duration.seconds)
let r = try AVAssetReader(asset: a)
let o = AVAssetReaderTrackOutput(track: s, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false])
r.add(o); r.startReading()
var peaks = [Int: Int](); var n = 0
while let b = o.copyNextSampleBuffer(), let d = CMSampleBufferGetDataBuffer(b) {
  let len = CMBlockBufferGetDataLength(d); var bytes = [Int16](repeating: 0, count: len / 2)
  CMBlockBufferCopyDataBytes(d, atOffset: 0, dataLength: len, destination: &bytes)
  for x in bytes { let k = n / 2 / 48000 / 5; peaks[k] = max(peaks[k] ?? 0, abs(Int(x))); n += 1 }
}
print(peaks.sorted { $0.key < $1.key }.map { "\($0.key * 5)s:\($0.value * 100 / 32768)%" }.joined(separator: " "))
