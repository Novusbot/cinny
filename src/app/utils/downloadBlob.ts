/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { downloadDir, join } from '@tauri-apps/api/path';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';

/**
 * Downloads a file in a way that works in both web browsers and Tauri v2.
 *
 * In Tauri v2 the webview does not handle browser style downloads (blob: URLs),
 * so the save is done natively:
 *   - Opens a native save dialog via @tauri-apps/plugin-dialog
 *   - Writes the file directly to disk via @tauri-apps/plugin-fs
 *   - Uses @tauri-apps/api/path to get the Downloads folder as default location
 *   - Avoids the WebKit "Not allowed to navigate top frame to data URL" /
 *     "network connection was lost" errors when downloading in the webview
 *
 * In browsers:
 *   - Uses a temporary <a> element with URL.createObjectURL
 *
 * NOTE: For Tauri v2 support, ensure these plugins are configured in src-tauri/:
 *   1. Add to Cargo.toml:
 *        tauri-plugin-dialog = "2"
 *        tauri-plugin-fs = "2"
 *   2. Add to src/lib.rs:
 *        .plugin(tauri_plugin_dialog::init())
 *        .plugin(tauri_plugin_fs::init())
 *   3. Add to capabilities:
 *        "permissions": ["core:path:default", "dialog:default", "fs:default"]
 */
export async function downloadBlob(blob: Blob, filename: string): Promise<void> {
  // Check if running inside Tauri v2
  const isTauri = '__TAURI_INTERNALS__' in window;

  if (isTauri) {
    try {
      // Get the system Downloads folder path, fall back to just the filename
      // if the path API is not allowed by the capability.
      let defaultPath = filename;
      try {
        defaultPath = await join(await downloadDir(), filename);
      } catch (pathErr) {
        console.warn('[downloadBlob] Could not resolve Downloads folder:', pathErr);
      }

      // Open native save dialog with correct default path
      const savePath = await save({ defaultPath });

      // User cancelled the dialog
      if (!savePath) return;

      // Convert Blob to Uint8Array for Tauri FS
      const uint8Array = new Uint8Array(await blob.arrayBuffer());

      // Write file to disk
      await writeFile(savePath, uint8Array);
      return;
    } catch (err) {
      // If Tauri plugins fail, fall back to browser method
      console.error('[downloadBlob] Tauri native save failed, falling back:', err);
    }
  }

  // Browser fallback (also used if Tauri API is unavailable or plugins not configured)
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 100);
}
