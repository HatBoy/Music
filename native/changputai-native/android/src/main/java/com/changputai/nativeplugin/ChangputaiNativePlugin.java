package com.changputai.nativeplugin;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.WindowManager;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ChangputaiNative")
public class ChangputaiNativePlugin extends Plugin {

    private final ExecutorService workerExecutor = Executors.newSingleThreadExecutor();

    @Override
    protected void handleOnDestroy() {
        workerExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void configureAudioSession(PluginCall call) {
        String mode = call.getString("mode", "playback");
        Context ctx = getContext();
        AudioManager audioManager = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);

        int sampleRate = 48000;
        if (audioManager != null) {
            try {
                // Keep MODE_NORMAL so Android never routes accompaniment to the quiet earpiece
                audioManager.setMode(AudioManager.MODE_NORMAL);

                boolean hasExternalOutput = false;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    AudioDeviceInfo[] outputs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
                    for (AudioDeviceInfo dev : outputs) {
                        int type = dev.getType();
                        if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET
                                || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
                                || type == AudioDeviceInfo.TYPE_USB_HEADSET
                                || type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
                                || type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
                                || type == AudioDeviceInfo.TYPE_BLE_HEADSET) {
                            hasExternalOutput = true;
                            break;
                        }
                    }
                }

                if (!hasExternalOutput) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        audioManager.clearCommunicationDevice();
                    } else {
                        audioManager.setSpeakerphoneOn(false);
                    }
                }

                String rateProp = audioManager.getProperty(AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE);
                if (rateProp != null) {
                    int parsed = Integer.parseInt(rateProp);
                    if (parsed > 0) {
                        sampleRate = parsed;
                    }
                }
            } catch (Exception ignored) {
                // Non-fatal audio routing hint
            }
        }

        JSObject ret = new JSObject();
        ret.put("mode", mode);
        ret.put("sampleRate", sampleRate);
        call.resolve(ret);
    }

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Activity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("enabled", false);
            call.resolve(ret);
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                if (enabled) {
                    activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
                JSObject ret = new JSObject();
                ret.put("enabled", enabled);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("无法切换屏幕常亮状态: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void stitchVideoSegments(PluginCall call) {
        JSArray inputArray = call.getArray("inputPaths");
        String requestedName = call.getString("outputFileName", "changputai_export.mp4");

        if (inputArray == null || inputArray.length() == 0) {
            call.reject("缺少待合并的视频分段路径");
            return;
        }

        List<File> inputFiles = new ArrayList<>();
        try {
            for (int i = 0; i < inputArray.length(); i++) {
                String raw = inputArray.getString(i);
                File f = resolveLocalFile(raw);
                if (f == null || !f.exists() || f.length() == 0) {
                    call.reject("无法读取分段文件 #" + (i + 1));
                    return;
                }
                inputFiles.add(f);
            }
        } catch (Exception e) {
            call.reject("解析分段路径失败: " + e.getMessage());
            return;
        }

        String safeFileName = sanitizeFileName(requestedName, "changputai_export.mp4");
        if (!safeFileName.toLowerCase(Locale.US).endsWith(".mp4")) {
            safeFileName = safeFileName + ".mp4";
        }
        final String finalFileName = safeFileName;

        workerExecutor.execute(() -> performLosslessMp4Stitch(inputFiles, finalFileName, call));
    }

    private void performLosslessMp4Stitch(List<File> inputFiles, String outputFileName, PluginCall call) {
        MediaMuxer muxer = null;
        File outputFile = null;
        boolean muxerStarted = false;

        try {
            emitStitchProgress(5, "正在校验多段音视频轨道编码...");

            // Probe first file to validate MP4-compatible tracks
            MediaExtractor probe = new MediaExtractor();
            MediaFormat firstVideoFormat = null;
            MediaFormat firstAudioFormat = null;
            String firstVideoMime = null;
            String firstAudioMime = null;
            int rotationDegrees = 0;

            try {
                probe.setDataSource(inputFiles.get(0).getAbsolutePath());
                int trackCount = probe.getTrackCount();
                for (int i = 0; i < trackCount; i++) {
                    MediaFormat format = probe.getTrackFormat(i);
                    String mime = format.getString(MediaFormat.KEY_MIME);
                    if (mime == null) continue;

                    if (mime.startsWith("video/") && firstVideoFormat == null) {
                        if (!isMp4MuxerVideoMime(mime)) {
                            call.reject("INCOMPATIBLE_CONTAINER: " + mime);
                            return;
                        }
                        firstVideoFormat = format;
                        firstVideoMime = mime;
                        if (format.containsKey(MediaFormat.KEY_ROTATION)) {
                            rotationDegrees = format.getInteger(MediaFormat.KEY_ROTATION);
                        }
                    } else if (mime.startsWith("audio/") && firstAudioFormat == null) {
                        if (!isMp4MuxerAudioMime(mime)) {
                            call.reject("INCOMPATIBLE_CONTAINER: " + mime);
                            return;
                        }
                        firstAudioFormat = format;
                        firstAudioMime = mime;
                    }
                }
            } finally {
                probe.release();
            }

            if (firstVideoFormat == null) {
                call.reject("INCOMPATIBLE_CONTAINER: 缺少兼容的视频轨道");
                return;
            }

            File exportDir = new File(getContext().getCacheDir(), "changputai_exports");
            if (!exportDir.exists() && !exportDir.mkdirs()) {
                call.reject("无法创建临时导出目录");
                return;
            }
            outputFile = new File(exportDir, outputFileName);
            if (outputFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                outputFile.delete();
            }

            muxer = new MediaMuxer(outputFile.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            if (rotationDegrees != 0) {
                muxer.setOrientationHint(rotationDegrees);
            }

            int muxerVideoTrack = muxer.addTrack(firstVideoFormat);
            int muxerAudioTrack = firstAudioFormat != null ? muxer.addTrack(firstAudioFormat) : -1;
            muxer.start();
            muxerStarted = true;

            int bufferCapacity = 2 * 1024 * 1024;
            ByteBuffer sampleBuffer = ByteBuffer.allocateDirect(bufferCapacity);
            MediaCodec.BufferInfo bufferInfo = new MediaCodec.BufferInfo();

            long videoPtsOffsetUs = 0L;
            long audioPtsOffsetUs = 0L;
            long lastWrittenVideoPtsUs = -1L;
            long lastWrittenAudioPtsUs = -1L;

            int totalFiles = inputFiles.size();

            for (int fileIdx = 0; fileIdx < totalFiles; fileIdx++) {
                File segFile = inputFiles.get(fileIdx);
                int basePct = 10 + Math.round((fileIdx / (float) totalFiles) * 85f);
                emitStitchProgress(basePct, "正在硬件无损拼接分段 " + (fileIdx + 1) + " / " + totalFiles + "...");

                MediaExtractor extractor = new MediaExtractor();
                try {
                    extractor.setDataSource(segFile.getAbsolutePath());
                    int segVideoTrack = -1;
                    int segAudioTrack = -1;

                    for (int t = 0; t < extractor.getTrackCount(); t++) {
                        MediaFormat fmt = extractor.getTrackFormat(t);
                        String mime = fmt.getString(MediaFormat.KEY_MIME);
                        if (mime == null) continue;
                        if (mime.startsWith("video/") && segVideoTrack == -1) {
                            if (!mime.equals(firstVideoMime)) {
                                throw new IllegalStateException("INCOMPATIBLE_CONTAINER: video mime mismatch");
                            }
                            segVideoTrack = t;
                        } else if (mime.startsWith("audio/") && segAudioTrack == -1 && muxerAudioTrack != -1) {
                            if (!mime.equals(firstAudioMime)) {
                                throw new IllegalStateException("INCOMPATIBLE_CONTAINER: audio mime mismatch");
                            }
                            segAudioTrack = t;
                        }
                    }

                    if (segVideoTrack == -1) {
                        throw new IllegalStateException("INCOMPATIBLE_CONTAINER: missing video track in segment");
                    }

                    extractor.selectTrack(segVideoTrack);
                    if (segAudioTrack != -1) {
                        extractor.selectTrack(segAudioTrack);
                    }

                    long segFirstVideoPts = -1L;
                    long segLastVideoPts = 0L;
                    long segFirstAudioPts = -1L;
                    long segLastAudioPts = 0L;

                    while (true) {
                        int trackIndex = extractor.getSampleTrackIndex();
                        if (trackIndex < 0) {
                            break;
                        }

                        sampleBuffer.clear();
                        int sampleSize;
                        try {
                            sampleSize = extractor.readSampleData(sampleBuffer, 0);
                        } catch (IllegalArgumentException tooSmall) {
                            bufferCapacity = Math.min(16 * 1024 * 1024, bufferCapacity * 2);
                            sampleBuffer = ByteBuffer.allocateDirect(bufferCapacity);
                            sampleSize = extractor.readSampleData(sampleBuffer, 0);
                        }

                        if (sampleSize < 0) {
                            break;
                        }

                        long rawPts = Math.max(0L, extractor.getSampleTime());
                        int flags = extractor.getSampleFlags();

                        if (trackIndex == segVideoTrack) {
                            if (segFirstVideoPts < 0) segFirstVideoPts = rawPts;
                            long relPts = Math.max(0L, rawPts - segFirstVideoPts);
                            long targetPts = videoPtsOffsetUs + relPts;
                            if (targetPts <= lastWrittenVideoPtsUs) {
                                targetPts = lastWrittenVideoPtsUs + 1000L;
                            }
                            bufferInfo.offset = 0;
                            bufferInfo.size = sampleSize;
                            bufferInfo.presentationTimeUs = targetPts;
                            bufferInfo.flags = convertExtractorFlags(flags);
                            muxer.writeSampleData(muxerVideoTrack, sampleBuffer, bufferInfo);
                            lastWrittenVideoPtsUs = targetPts;
                            segLastVideoPts = Math.max(segLastVideoPts, relPts);
                        } else if (trackIndex == segAudioTrack && muxerAudioTrack != -1) {
                            if (segFirstAudioPts < 0) segFirstAudioPts = rawPts;
                            long relPts = Math.max(0L, rawPts - segFirstAudioPts);
                            long targetPts = audioPtsOffsetUs + relPts;
                            if (targetPts <= lastWrittenAudioPtsUs) {
                                targetPts = lastWrittenAudioPtsUs + 500L;
                            }
                            bufferInfo.offset = 0;
                            bufferInfo.size = sampleSize;
                            bufferInfo.presentationTimeUs = targetPts;
                            bufferInfo.flags = convertExtractorFlags(flags);
                            muxer.writeSampleData(muxerAudioTrack, sampleBuffer, bufferInfo);
                            lastWrittenAudioPtsUs = targetPts;
                            segLastAudioPts = Math.max(segLastAudioPts, relPts);
                        }

                        extractor.advance();
                    }

                    long segmentStepUs = Math.max(segLastVideoPts + 33_333L, segLastAudioPts + 23_220L);
                    videoPtsOffsetUs = Math.max(lastWrittenVideoPtsUs + 33_333L, videoPtsOffsetUs + segmentStepUs);
                    audioPtsOffsetUs = Math.max(lastWrittenAudioPtsUs + 23_220L, audioPtsOffsetUs + segmentStepUs);
                } finally {
                    extractor.release();
                }
            }

            muxer.stop();
            muxer.release();
            muxer = null;
            muxerStarted = false;

            emitStitchProgress(100, "原生无损封装完成");

            long finalDurationUs = Math.max(videoPtsOffsetUs, audioPtsOffsetUs);
            JSObject result = new JSObject();
            result.put("outputPath", Uri.fromFile(outputFile).toString());
            result.put("sizeBytes", outputFile.length());
            result.put("durationSec", finalDurationUs / 1_000_000.0);
            result.put("mimeType", "video/mp4");
            result.put("lossless", true);
            call.resolve(result);
        } catch (Exception e) {
            if (muxer != null) {
                try {
                    if (muxerStarted) {
                        muxer.stop();
                    }
                } catch (Exception ignored) {
                    // ignore stop failure during error cleanup
                }
                try {
                    muxer.release();
                } catch (Exception ignored) {
                    // ignore
                }
            }
            if (outputFile != null && outputFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                outputFile.delete();
            }
            call.reject(e.getMessage() != null ? e.getMessage() : "原生视频封装失败");
        }
    }

    @PluginMethod
    public void saveVideoToAlbum(PluginCall call) {
        String rawPath = call.getString("filePath");
        String title = call.getString("title", "唱谱台录唱");
        String albumName = call.getString("albumName", "唱谱台");

        File sourceFile = resolveLocalFile(rawPath);
        if (sourceFile == null || !sourceFile.exists() || sourceFile.length() == 0) {
            call.reject("待保存的视频文件不存在");
            return;
        }

        String safeAlbum = sanitizeFileName(albumName, "唱谱台");
        String ext = sourceFile.getName().toLowerCase(Locale.US).endsWith(".webm") ? ".webm" : ".mp4";
        String mime = ext.equals(".webm") ? "video/webm" : "video/mp4";
        String safeTitle = sanitizeFileName(title, "唱谱台录唱");
        String displayName = safeTitle + "_" + System.currentTimeMillis() + ext;

        workerExecutor.execute(() -> {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    saveViaMediaStore(sourceFile, displayName, mime, safeAlbum, call);
                } else {
                    saveViaLegacyMoviesDir(sourceFile, displayName, mime, safeAlbum, call);
                }
            } catch (Exception e) {
                call.reject("写入系统相册失败: " + e.getMessage());
            }
        });
    }

    private void saveViaMediaStore(
            File sourceFile,
            String displayName,
            String mimeType,
            String albumName,
            PluginCall call
    ) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Video.Media.DISPLAY_NAME, displayName);
        values.put(MediaStore.Video.Media.MIME_TYPE, mimeType);
        values.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + File.separator + albumName);
        values.put(MediaStore.Video.Media.IS_PENDING, 1);

        Uri collection = MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        Uri itemUri = resolver.insert(collection, values);
        if (itemUri == null) {
            throw new IOException("MediaStore 无法创建视频条目");
        }

        try (InputStream in = new FileInputStream(sourceFile);
             OutputStream out = resolver.openOutputStream(itemUri)) {
            if (out == null) {
                throw new IOException("无法打开系统相册写入流");
            }
            copyStream(in, out);
        } catch (IOException err) {
            resolver.delete(itemUri, null, null);
            throw err;
        }

        ContentValues doneValues = new ContentValues();
        doneValues.put(MediaStore.Video.Media.IS_PENDING, 0);
        resolver.update(itemUri, doneValues, null, null);

        JSObject ret = new JSObject();
        ret.put("saved", true);
        ret.put("albumName", "系统相册 (Movies/" + albumName + ")");
        call.resolve(ret);
    }

    private void saveViaLegacyMoviesDir(
            File sourceFile,
            String displayName,
            String mimeType,
            String albumName,
            PluginCall call
    ) throws IOException {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
            call.reject("未获得系统存储写入权限 (PERMISSION_DENIED)", "PERMISSION_DENIED");
            return;
        }

        File moviesRoot = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES);
        File albumDir = new File(moviesRoot, albumName);
        if (!albumDir.exists() && !albumDir.mkdirs()) {
            throw new IOException("无法创建系统相册目录");
        }

        File destFile = new File(albumDir, displayName);
        try (InputStream in = new FileInputStream(sourceFile);
             OutputStream out = new FileOutputStream(destFile)) {
            copyStream(in, out);
        }

        MediaScannerConnection.scanFile(
                getContext(),
                new String[]{destFile.getAbsolutePath()},
                new String[]{mimeType},
                null
        );

        JSObject ret = new JSObject();
        ret.put("saved", true);
        ret.put("albumName", "系统相册 (Movies/" + albumName + ")");
        call.resolve(ret);
    }

    @PluginMethod
    public void cleanupTempFiles(PluginCall call) {
        JSArray paths = call.getArray("filePaths");
        int cleaned = 0;
        if (paths != null) {
            try {
                String cacheRoot = getContext().getCacheDir().getCanonicalPath();
                String filesRoot = getContext().getFilesDir().getCanonicalPath();

                for (int i = 0; i < paths.length(); i++) {
                    File f = resolveLocalFile(paths.getString(i));
                    if (f == null || !f.exists() || !f.isFile()) continue;
                    String canonical = f.getCanonicalPath();
                    if (canonical.startsWith(cacheRoot + File.separator)
                            || canonical.startsWith(filesRoot + File.separator)) {
                        if (f.delete()) {
                            cleaned++;
                        }
                    }
                }
            } catch (Exception ignored) {
                // Best-effort cleanup
            }
        }

        JSObject ret = new JSObject();
        ret.put("cleaned", cleaned);
        call.resolve(ret);
    }

    private void emitStitchProgress(int percent, String stageLabel) {
        JSObject ev = new JSObject();
        ev.put("percent", Math.max(0, Math.min(100, percent)));
        ev.put("stageLabel", stageLabel);
        notifyListeners("stitchProgress", ev);
    }

    private static boolean isMp4MuxerVideoMime(String mime) {
        return MediaFormat.MIMETYPE_VIDEO_AVC.equals(mime)
                || MediaFormat.MIMETYPE_VIDEO_HEVC.equals(mime)
                || MediaFormat.MIMETYPE_VIDEO_MPEG4.equals(mime);
    }

    private static boolean isMp4MuxerAudioMime(String mime) {
        return MediaFormat.MIMETYPE_AUDIO_AAC.equals(mime);
    }

    private static int convertExtractorFlags(int extractorFlags) {
        int codecFlags = 0;
        if ((extractorFlags & MediaExtractor.SAMPLE_FLAG_SYNC) != 0) {
            codecFlags |= MediaCodec.BUFFER_FLAG_KEY_FRAME;
        }
        if ((extractorFlags & MediaExtractor.SAMPLE_FLAG_PARTIAL_FRAME) != 0) {
            codecFlags |= MediaCodec.BUFFER_FLAG_PARTIAL_FRAME;
        }
        return codecFlags;
    }

    private static File resolveLocalFile(String rawPath) {
        if (rawPath == null || rawPath.trim().isEmpty()) {
            return null;
        }
        String trimmed = rawPath.trim();
        if (trimmed.startsWith("file://")) {
            Uri uri = Uri.parse(trimmed);
            String path = uri.getPath();
            return path != null ? new File(path) : null;
        }
        return new File(trimmed);
    }

    private static String sanitizeFileName(String raw, String fallback) {
        if (raw == null) return fallback;
        String base = new File(raw).getName().replaceAll("[\\\\/:*?\"<>|\\r\\n]", "_").trim();
        return base.isEmpty() ? fallback : base;
    }

    private static void copyStream(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[64 * 1024];
        int read;
        while ((read = in.read(buf)) != -1) {
            out.write(buf, 0, read);
        }
        out.flush();
    }
}
