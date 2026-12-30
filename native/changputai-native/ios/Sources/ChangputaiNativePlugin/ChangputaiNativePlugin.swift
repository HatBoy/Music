import AVFoundation
import Capacitor
import CoreMedia
import Foundation
import Photos
import UIKit

@objc(ChangputaiNativePlugin)
public class ChangputaiNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ChangputaiNativePlugin"
    public let jsName = "ChangputaiNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "configureAudioSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setKeepScreenOn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stitchVideoSegments", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveVideoToAlbum", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cleanupTempFiles", returnType: CAPPluginReturnPromise)
    ]

    @objc func configureAudioSession(_ call: CAPPluginCall) {
        let mode = call.getString("mode") ?? "playback"
        let session = AVAudioSession.sharedInstance()

        do {
            if mode == "play-and-record" {
                try session.setCategory(
                    .playAndRecord,
                    mode: .videoRecording,
                    options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP, .mixWithOthers]
                )
                try session.setActive(true)

                // Prefer main loudspeaker unless headphones or Bluetooth audio are attached
                let hasExternalOutput = session.currentRoute.outputs.contains { output in
                    switch output.portType {
                    case .headphones, .bluetoothA2DP, .bluetoothHFP, .bluetoothLE, .usbAudio, .airPlay:
                        return true
                    default:
                        return false
                    }
                }
                if !hasExternalOutput {
                    try? session.overrideOutputAudioPort(.speaker)
                }
            } else {
                // Playback category bypasses the hardware iOS silent/mute switch
                try session.setCategory(
                    .playback,
                    mode: .default,
                    options: [.mixWithOthers]
                )
                try session.setActive(true)
            }

            call.resolve([
                "mode": mode,
                "sampleRate": session.sampleRate
            ])
        } catch {
            call.reject("无法配置 iOS 音频会话: \(error.localizedDescription)")
        }
    }

    @objc func setKeepScreenOn(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = enabled
            call.resolve(["enabled": enabled])
        }
    }

    @objc func stitchVideoSegments(_ call: CAPPluginCall) {
        guard let rawPaths = call.getArray("inputPaths", String.self), !rawPaths.isEmpty else {
            call.reject("缺少待合并的视频分段路径")
            return
        }

        let requestedName = call.getString("outputFileName") ?? "changputai_export.mp4"
        let safeBaseName = sanitizeFileName(requestedName, fallback: "changputai_export.mp4")
        let finalFileName = safeBaseName.lowercased().hasSuffix(".mp4")
            ? safeBaseName
            : "\(safeBaseName).mp4"

        let inputUrls: [URL] = rawPaths.compactMap { resolveLocalFileUrl($0) }
        guard inputUrls.count == rawPaths.count else {
            call.reject("存在无效的本地分段文件路径")
            return
        }

        Task.detached(priority: .userInitiated) { [weak self] in
            guard let self = self else { return }
            await self.performAVFoundationStitch(
                inputUrls: inputUrls,
                outputFileName: finalFileName,
                call: call
            )
        }
    }

    private func performAVFoundationStitch(
        inputUrls: [URL],
        outputFileName: String,
        call: CAPPluginCall
    ) async {
        do {
            emitStitchProgress(percent: 5, stageLabel: "正在初始化 AVFoundation 无损时间轴...")

            let composition = AVMutableComposition()
            guard let compVideoTrack = composition.addMutableTrack(
                withMediaType: .video,
                preferredTrackID: kCMPersistentTrackID_Invalid
            ) else {
                call.reject("无法创建合成视频轨道")
                return
            }

            var compAudioTrack: AVMutableCompositionTrack?
            var cursorTime = CMTime.zero
            var appliedPreferredTransform = false

            for (index, fileUrl) in inputUrls.enumerated() {
                guard FileManager.default.fileExists(atPath: fileUrl.path) else {
                    call.reject("分段文件不存在: #\(index + 1)")
                    return
                }

                let pct = 8 + Int((Double(index) / Double(max(1, inputUrls.count))) * 32.0)
                emitStitchProgress(
                    percent: pct,
                    stageLabel: "正在拼接原生轨道 \(index + 1) / \(inputUrls.count)..."
                )

                let asset = AVURLAsset(url: fileUrl)
                let duration = try await asset.load(.duration)
                guard duration.isValid && !duration.isIndefinite && CMTimeGetSeconds(duration) > 0 else {
                    continue
                }

                let timeRange = CMTimeRange(start: .zero, duration: duration)
                let videoTracks = try await asset.loadTracks(withMediaType: .video)
                if let srcVideo = videoTracks.first {
                    if !appliedPreferredTransform {
                        let transform = try await srcVideo.load(.preferredTransform)
                        compVideoTrack.preferredTransform = transform
                        appliedPreferredTransform = true
                    }
                    try compVideoTrack.insertTimeRange(timeRange, of: srcVideo, at: cursorTime)
                }

                let audioTracks = try await asset.loadTracks(withMediaType: .audio)
                if let srcAudio = audioTracks.first {
                    if compAudioTrack == nil {
                        compAudioTrack = composition.addMutableTrack(
                            withMediaType: .audio,
                            preferredTrackID: kCMPersistentTrackID_Invalid
                        )
                    }
                    if let targetAudio = compAudioTrack {
                        try? targetAudio.insertTimeRange(timeRange, of: srcAudio, at: cursorTime)
                    }
                }

                cursorTime = CMTimeAdd(cursorTime, duration)
            }

            guard CMTimeGetSeconds(cursorTime) > 0 else {
                call.reject("合并后的视频时长为空")
                return
            }

            let exportDir = FileManager.default.temporaryDirectory
                .appendingPathComponent("changputai_exports", isDirectory: true)
            try FileManager.default.createDirectory(at: exportDir, withIntermediateDirectories: true)

            let outputUrl = exportDir.appendingPathComponent(outputFileName)
            if FileManager.default.fileExists(atPath: outputUrl.path) {
                try? FileManager.default.removeItem(at: outputUrl)
            }

            // Try lossless Passthrough first, then gracefully fall back to HighestQuality if codecs differ
            var usedLossless = true
            let passthroughSucceeded = await runExport(
                composition: composition,
                outputUrl: outputUrl,
                preset: AVAssetExportPresetPassthrough,
                stagePrefix: "正在原生无损导出 MP4"
            )

            if !passthroughSucceeded {
                usedLossless = false
                if FileManager.default.fileExists(atPath: outputUrl.path) {
                    try? FileManager.default.removeItem(at: outputUrl)
                }
                let fallbackSucceeded = await runExport(
                    composition: composition,
                    outputUrl: outputUrl,
                    preset: AVAssetExportPresetHighestQuality,
                    stagePrefix: "正在硬件兼容编码导出 MP4"
                )
                guard fallbackSucceeded else {
                    call.reject("AVFoundation 导出合并视频失败")
                    return
                }
            }

            emitStitchProgress(percent: 100, stageLabel: usedLossless ? "原生秒级无损合并完成" : "原生硬件合并完成")

            let attrs = try FileManager.default.attributesOfItem(atPath: outputUrl.path)
            let sizeBytes = (attrs[.size] as? NSNumber)?.int64Value ?? 0

            call.resolve([
                "outputPath": outputUrl.absoluteString,
                "sizeBytes": sizeBytes,
                "durationSec": CMTimeGetSeconds(cursorTime),
                "mimeType": "video/mp4",
                "lossless": usedLossless
            ])
        } catch {
            call.reject("AVFoundation 合并异常: \(error.localizedDescription)")
        }
    }

    private func runExport(
        composition: AVMutableComposition,
        outputUrl: URL,
        preset: String,
        stagePrefix: String
    ) async -> Bool {
        guard let exporter = AVAssetExportSession(asset: composition, presetName: preset) else {
            return false
        }
        guard exporter.supportedFileTypes.contains(.mp4) else {
            return false
        }

        exporter.outputURL = outputUrl
        exporter.outputFileType = .mp4
        exporter.shouldOptimizeForNetworkUse = true

        let timer = DispatchSource.makeTimerSource(queue: DispatchQueue.global(qos: .utility))
        timer.schedule(deadline: .now() + .milliseconds(120), repeating: .milliseconds(150))
        timer.setEventHandler { [weak self] in
            let status = exporter.status
            if status == .completed || status == .failed || status == .cancelled {
                timer.cancel()
                return
            }
            let pct = 42 + Int(exporter.progress * 56.0)
            self?.emitStitchProgress(percent: min(98, max(42, pct)), stageLabel: "\(stagePrefix)...")
        }
        timer.resume()

        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            exporter.exportAsynchronously {
                continuation.resume()
            }
        }
        timer.cancel()

        return exporter.status == .completed
    }

    @objc func saveVideoToAlbum(_ call: CAPPluginCall) {
        guard let rawPath = call.getString("filePath"),
              let fileUrl = resolveLocalFileUrl(rawPath),
              FileManager.default.fileExists(atPath: fileUrl.path) else {
            call.reject("待保存的视频文件不存在")
            return
        }

        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                call.reject("未获得系统相册写入权限 (PERMISSION_DENIED)", "PERMISSION_DENIED")
                return
            }

            PHPhotoLibrary.shared().performChanges({
                PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: fileUrl)
            }) { success, error in
                if success {
                    call.resolve([
                        "saved": true,
                        "albumName": "系统相册"
                    ])
                } else {
                    call.reject("保存到系统相册失败: \(error?.localizedDescription ?? "未知错误")")
                }
            }
        }
    }

    @objc func cleanupTempFiles(_ call: CAPPluginCall) {
        guard let rawPaths = call.getArray("filePaths", String.self) else {
            call.resolve(["cleaned": 0])
            return
        }

        let tempDir = FileManager.default.temporaryDirectory.standardizedFileURL.path
        let cacheDir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)
            .first?.standardizedFileURL.path

        var cleaned = 0
        for raw in rawPaths {
            guard let url = resolveLocalFileUrl(raw) else { continue }
            let standardized = url.standardizedFileURL.path
            let inTemp = standardized.hasPrefix(tempDir + "/")
            let inCache = cacheDir.map { standardized.hasPrefix($0 + "/") } ?? false
            if (inTemp || inCache), FileManager.default.fileExists(atPath: standardized) {
                if (try? FileManager.default.removeItem(atPath: standardized)) != nil {
                    cleaned += 1
                }
            }
        }

        call.resolve(["cleaned": cleaned])
    }

    private func emitStitchProgress(percent: Int, stageLabel: String) {
        let clamped = max(0, min(100, percent))
        notifyListeners("stitchProgress", data: [
            "percent": clamped,
            "stageLabel": stageLabel
        ])
    }

    private func resolveLocalFileUrl(_ rawPath: String) -> URL? {
        let trimmed = rawPath.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if trimmed.hasPrefix("file://") {
            return URL(string: trimmed)
        }
        return URL(fileURLWithPath: trimmed)
    }

    private func sanitizeFileName(_ raw: String, fallback: String) -> String {
        let lastComponent = (raw as NSString).lastPathComponent
        let forbidden = CharacterSet(charactersIn: "\\/:*?\"<>|\r\n")
        let cleaned = lastComponent.components(separatedBy: forbidden).joined(separator: "_")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return cleaned.isEmpty ? fallback : cleaned
    }
}
