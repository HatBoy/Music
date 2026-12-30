import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { RehearsalPiece } from '../types/studio';
import {
  isNativeApp,
  readBinaryFromNativeFile,
  writeBinaryChunked,
} from './nativeBridge';

const DB_NAME = 'choraldesk_library_v1';
const STORE_NAME = 'pieces';
const DB_VERSION = 1;

const NATIVE_ROOT = 'changputai_library';
const NATIVE_INDEX_PATH = `${NATIVE_ROOT}/index.json`;
const NATIVE_FILES_DIR = `${NATIVE_ROOT}/files`;

interface NativePieceManifest {
  id: string;
  title: string;
  composer?: string;
  pdfName: string;
  pdfRelPath: string;
  pdfByteLength: number;
  audioName: string;
  audioRelPath: string;
  audioByteLength: number;
  audioMimeType: string;
  pageCount: number;
  autoScrollSpeed: number;
  annotationsByPage: RehearsalPiece['annotationsByPage'];
  createdAt: number;
  updatedAt: number;
}

// ---------- Native Filesystem Engine (Never evicted by iOS Safari storage pressure) ----------

async function readNativeManifestList(): Promise<NativePieceManifest[]> {
  try {
    const res = await Filesystem.readFile({
      path: NATIVE_INDEX_PATH,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    });
    if (typeof res.data !== 'string' || !res.data.trim()) return [];
    const parsed = JSON.parse(res.data);
    return Array.isArray(parsed) ? (parsed as NativePieceManifest[]) : [];
  } catch {
    return [];
  }
}

async function writeNativeManifestList(list: NativePieceManifest[]): Promise<void> {
  await Filesystem.writeFile({
    path: NATIVE_INDEX_PATH,
    directory: Directory.Data,
    data: JSON.stringify(list),
    encoding: Encoding.UTF8,
    recursive: true,
  });
}

async function loadAllPiecesNative(): Promise<RehearsalPiece[]> {
  const manifests = await readNativeManifestList();
  if (manifests.length === 0) return [];

  const loaded: RehearsalPiece[] = [];
  for (const meta of manifests) {
    try {
      const [pdfData, audioData] = await Promise.all([
        readBinaryFromNativeFile(meta.pdfRelPath, Directory.Data),
        readBinaryFromNativeFile(meta.audioRelPath, Directory.Data),
      ]);
      loaded.push({
        id: meta.id,
        title: meta.title,
        composer: meta.composer,
        pdfName: meta.pdfName,
        pdfData,
        audioName: meta.audioName,
        audioData,
        audioMimeType: meta.audioMimeType,
        pageCount: meta.pageCount,
        autoScrollSpeed: meta.autoScrollSpeed,
        annotationsByPage: meta.annotationsByPage ?? {},
        createdAt: meta.createdAt,
        updatedAt: meta.updatedAt,
      });
    } catch {
      // Skip corrupted or orphaned entry gracefully
    }
  }

  loaded.sort((a, b) => b.updatedAt - a.updatedAt);
  return loaded;
}

export interface SavePieceOptions {
  forceWritePdf?: boolean;
  forceWriteAudio?: boolean;
}

async function savePieceNative(piece: RehearsalPiece, options?: SavePieceOptions): Promise<void> {
  const manifests = await readNativeManifestList();
  const existing = manifests.find((m) => m.id === piece.id);
  const pdfRelPath = `${NATIVE_FILES_DIR}/${piece.id}.pdf`;
  const audioRelPath = `${NATIVE_FILES_DIR}/${piece.id}.audio`;

  // Skip rewriting heavy binary files when only annotations, page count, or scroll speed changed
  const needWritePdf =
    Boolean(options?.forceWritePdf) ||
    !existing ||
    existing.pdfByteLength !== piece.pdfData.byteLength ||
    existing.pdfName !== piece.pdfName;
  const needWriteAudio =
    Boolean(options?.forceWriteAudio) ||
    !existing ||
    existing.audioByteLength !== piece.audioData.byteLength ||
    existing.audioName !== piece.audioName;

  if (needWritePdf) {
    await writeBinaryChunked(pdfRelPath, Directory.Data, piece.pdfData);
  }
  if (needWriteAudio) {
    await writeBinaryChunked(audioRelPath, Directory.Data, piece.audioData);
  }

  const nextEntry: NativePieceManifest = {
    id: piece.id,
    title: piece.title,
    composer: piece.composer,
    pdfName: piece.pdfName,
    pdfRelPath,
    pdfByteLength: piece.pdfData.byteLength,
    audioName: piece.audioName,
    audioRelPath,
    audioByteLength: piece.audioData.byteLength,
    audioMimeType: piece.audioMimeType,
    pageCount: piece.pageCount,
    autoScrollSpeed: piece.autoScrollSpeed,
    annotationsByPage: piece.annotationsByPage,
    createdAt: piece.createdAt,
    updatedAt: piece.updatedAt,
  };

  const nextList = [nextEntry, ...manifests.filter((m) => m.id !== piece.id)];
  await writeNativeManifestList(nextList);
}

async function deletePieceNative(id: string): Promise<void> {
  const manifests = await readNativeManifestList();
  const target = manifests.find((m) => m.id === id);
  const nextList = manifests.filter((m) => m.id !== id);
  await writeNativeManifestList(nextList);

  if (target) {
    await Promise.all([
      Filesystem.deleteFile({ path: target.pdfRelPath, directory: Directory.Data }).catch(() => {}),
      Filesystem.deleteFile({ path: target.audioRelPath, directory: Directory.Data }).catch(
        () => {}
      ),
    ]);
  }
}

// ---------- Web IndexedDB Fallback Engine ----------

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本地曲目数据库'));
  });
}

async function loadAllPiecesWeb(): Promise<RehearsalPiece[]> {
  try {
    const db = await openDb();
    return await new Promise<RehearsalPiece[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as RehearsalPiece[]) || [];
        items.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function savePieceWeb(piece: RehearsalPiece): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(piece);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('保存曲目失败'));
  });
}

async function deletePieceWeb(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('删除曲目失败'));
  });
}

// ---------- Unified Public Persistence API ----------

export async function loadAllPieces(): Promise<RehearsalPiece[]> {
  if (isNativeApp()) {
    try {
      return await loadAllPiecesNative();
    } catch {
      return loadAllPiecesWeb();
    }
  }
  return loadAllPiecesWeb();
}

export async function savePiece(
  piece: RehearsalPiece,
  options?: SavePieceOptions
): Promise<void> {
  if (isNativeApp()) {
    try {
      await savePieceNative(piece, options);
      return;
    } catch {
      // Fallback safely to IndexedDB if filesystem call fails
    }
  }
  await savePieceWeb(piece);
}

export async function deletePieceById(id: string): Promise<void> {
  if (isNativeApp()) {
    try {
      await deletePieceNative(id);
      return;
    } catch {
      // Fallback safely to IndexedDB
    }
  }
  await deletePieceWeb(id);
}
