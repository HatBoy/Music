import { registerPlugin } from '@capacitor/core';

export const ChangputaiNative = registerPlugin('ChangputaiNative', {
  web: async () => ({
    async configureAudioSession(options) {
      return { mode: options?.mode || 'playback' };
    },
    async setKeepScreenOn(options) {
      return { enabled: Boolean(options?.enabled) };
    },
    async stitchVideoSegments() {
      throw new Error('NOT_NATIVE');
    },
    async saveVideoToAlbum() {
      throw new Error('NOT_NATIVE');
    },
    async cleanupTempFiles() {
      return { cleaned: 0 };
    },
  }),
});
