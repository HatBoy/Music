/**
 * Runtime ES2025 / ES2026 polyfills for Android System WebView and iOS WKWebView.
 *
 * Ensures pdfjs-dist (both main thread and Web Worker) never throws
 * `a.toHex is not a function`, `getOrInsertComputed is not a function`,
 * `toBase64 is not a function`, or `Promise.withResolvers is not a function`
 * on real Android phones and iOS 16-18 devices.
 */

const HEX_TABLE: string[] = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, '0')
);

function encodeBase64(bytes: Uint8Array, alphabet: 'base64' | 'base64url', omitPadding: boolean): string {
  const chars =
    alphabet === 'base64url'
      ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
      : 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;

    out += chars[(triple >> 18) & 0x3f];
    out += chars[(triple >> 12) & 0x3f];
    if (has1) {
      out += chars[(triple >> 6) & 0x3f];
    } else if (!omitPadding) {
      out += '=';
    }
    if (has2) {
      out += chars[triple & 0x3f];
    } else if (!omitPadding) {
      out += '=';
    }
  }
  return out;
}

function decodeBase64(input: string, alphabet: 'base64' | 'base64url'): Uint8Array {
  let clean = input.replace(/[\t\n\f\r ]+/g, '');
  if (alphabet === 'base64url') {
    clean = clean.replace(/-/g, '+').replace(/_/g, '/');
  }
  const mod = clean.length % 4;
  if (mod === 2) clean += '==';
  else if (mod === 3) clean += '=';
  else if (mod === 1) throw new SyntaxError('Invalid base64 string length');

  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function installWebviewPolyfills(): void {
  const u8Proto = Uint8Array.prototype as Uint8Array & {
    toHex?: () => string;
    toBase64?: (options?: { alphabet?: 'base64' | 'base64url'; omitPadding?: boolean }) => string;
  };

  if (typeof u8Proto.toHex !== 'function') {
    Object.defineProperty(Uint8Array.prototype, 'toHex', {
      configurable: true,
      writable: true,
      value: function toHex(this: Uint8Array): string {
        let hex = '';
        for (let i = 0; i < this.length; i++) {
          hex += HEX_TABLE[this[i]];
        }
        return hex;
      },
    });
  }

  if (typeof (Uint8Array as unknown as { fromHex?: unknown }).fromHex !== 'function') {
    Object.defineProperty(Uint8Array, 'fromHex', {
      configurable: true,
      writable: true,
      value: function fromHex(str: string): Uint8Array {
        if (typeof str !== 'string' || str.length % 2 !== 0) {
          throw new SyntaxError('Invalid hex string');
        }
        const out = new Uint8Array(str.length / 2);
        for (let i = 0; i < out.length; i++) {
          const byte = Number.parseInt(str.slice(i * 2, i * 2 + 2), 16);
          if (Number.isNaN(byte)) {
            throw new SyntaxError('Invalid hex character');
          }
          out[i] = byte;
        }
        return out;
      },
    });
  }

  if (typeof u8Proto.toBase64 !== 'function') {
    Object.defineProperty(Uint8Array.prototype, 'toBase64', {
      configurable: true,
      writable: true,
      value: function toBase64(
        this: Uint8Array,
        options?: { alphabet?: 'base64' | 'base64url'; omitPadding?: boolean }
      ): string {
        const alphabet = options?.alphabet === 'base64url' ? 'base64url' : 'base64';
        const omitPadding = Boolean(options?.omitPadding);
        return encodeBase64(this, alphabet, omitPadding);
      },
    });
  }

  if (typeof (Uint8Array as unknown as { fromBase64?: unknown }).fromBase64 !== 'function') {
    Object.defineProperty(Uint8Array, 'fromBase64', {
      configurable: true,
      writable: true,
      value: function fromBase64(
        str: string,
        options?: { alphabet?: 'base64' | 'base64url' }
      ): Uint8Array {
        if (typeof str !== 'string') {
          throw new TypeError('fromBase64 expects a string');
        }
        const alphabet = options?.alphabet === 'base64url' ? 'base64url' : 'base64';
        return decodeBase64(str, alphabet);
      },
    });
  }

  const mapProto = Map.prototype as Map<unknown, unknown> & {
    getOrInsert?: (key: unknown, defaultValue: unknown) => unknown;
    getOrInsertComputed?: (key: unknown, callbackfn: (key: unknown) => unknown) => unknown;
  };

  if (typeof mapProto.getOrInsert !== 'function') {
    Object.defineProperty(Map.prototype, 'getOrInsert', {
      configurable: true,
      writable: true,
      value: function getOrInsert<K, V>(this: Map<K, V>, key: K, defaultValue: V): V {
        if (this.has(key)) {
          return this.get(key) as V;
        }
        this.set(key, defaultValue);
        return defaultValue;
      },
    });
  }

  if (typeof mapProto.getOrInsertComputed !== 'function') {
    Object.defineProperty(Map.prototype, 'getOrInsertComputed', {
      configurable: true,
      writable: true,
      value: function getOrInsertComputed<K, V>(
        this: Map<K, V>,
        key: K,
        callbackfn: (key: K) => V
      ): V {
        if (this.has(key)) {
          return this.get(key) as V;
        }
        const computed = callbackfn(key);
        this.set(key, computed);
        return computed;
      },
    });
  }

  const weakMapProto = WeakMap.prototype as WeakMap<WeakKey, unknown> & {
    getOrInsert?: (key: WeakKey, defaultValue: unknown) => unknown;
    getOrInsertComputed?: (key: WeakKey, callbackfn: (key: WeakKey) => unknown) => unknown;
  };

  if (typeof weakMapProto.getOrInsert !== 'function') {
    Object.defineProperty(WeakMap.prototype, 'getOrInsert', {
      configurable: true,
      writable: true,
      value: function getOrInsert<K extends WeakKey, V>(
        this: WeakMap<K, V>,
        key: K,
        defaultValue: V
      ): V {
        if (this.has(key)) {
          return this.get(key) as V;
        }
        this.set(key, defaultValue);
        return defaultValue;
      },
    });
  }

  if (typeof weakMapProto.getOrInsertComputed !== 'function') {
    Object.defineProperty(WeakMap.prototype, 'getOrInsertComputed', {
      configurable: true,
      writable: true,
      value: function getOrInsertComputed<K extends WeakKey, V>(
        this: WeakMap<K, V>,
        key: K,
        callbackfn: (key: K) => V
      ): V {
        if (this.has(key)) {
          return this.get(key) as V;
        }
        const computed = callbackfn(key);
        this.set(key, computed);
        return computed;
      },
    });
  }

  if (typeof (Promise as unknown as { withResolvers?: unknown }).withResolvers !== 'function') {
    Object.defineProperty(Promise, 'withResolvers', {
      configurable: true,
      writable: true,
      value: function withResolvers<T>() {
        let resolve!: (value: T | PromiseLike<T>) => void;
        let reject!: (reason?: unknown) => void;
        const promise = new Promise<T>((res, rej) => {
          resolve = res;
          reject = rej;
        });
        return { promise, resolve, reject };
      },
    });
  }

  if (typeof (Math as unknown as { sumPrecise?: unknown }).sumPrecise !== 'function') {
    Object.defineProperty(Math, 'sumPrecise', {
      configurable: true,
      writable: true,
      value: function sumPrecise(items: Iterable<number>): number {
        let sum = 0;
        let c = 0;
        for (const val of items) {
          const y = Number(val) - c;
          const t = sum + y;
          c = t - sum - y;
          sum = t;
        }
        return sum;
      },
    });
  }
}

installWebviewPolyfills();
