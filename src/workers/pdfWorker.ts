/**
 * Compatibility PDF.js Web Worker Entrypoint
 *
 * Installs ES2025/ES2026 WebView polyfills inside the dedicated Worker global scope
 * BEFORE evaluating pdf.worker.min.mjs, preventing `a.toHex is not a function` and
 * `getOrInsertComputed is not a function` crashes on older Android WebView & iOS WKWebView.
 */
import '../utils/webviewPolyfills';
import 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';
