/**
 * Options Page - Full-screen settings
 */

import { useState, useEffect } from 'react';
import { Settings } from '../popup/components/Settings';
import type { UserSettings } from '@shared/types.js';
import { STORAGE_KEYS, DEFAULT_SETTINGS } from '@shared/constants.js';

export function OptionsApp() {
  const [settings, setSettings] = useState<UserSettings>({ ...DEFAULT_SETTINGS } as UserSettings);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    const result = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    const loaded = result[STORAGE_KEYS.SETTINGS] || {};
    setSettings({
      ...DEFAULT_SETTINGS,
      ...loaded,
      aiProvider: {
        ...DEFAULT_SETTINGS.aiProvider,
        ...(loaded.aiProvider || {}),
      },
      uploadTags: loaded.uploadTags || DEFAULT_SETTINGS.uploadTags || [],
    } as UserSettings);
  };

  const handleChange = (newSettings: UserSettings) => {
    setSettings(newSettings);
    setSaved(false);
  };

  const handleSave = async () => {
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
    await chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      payload: settings,
      timestamp: Date.now(),
    }).catch(() => {});
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="min-h-screen bg-dark-900 text-dark-100">
      {/* Header */}
      <header className="bg-dark-950 border-b border-dark-800 px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
            <div>
              <h1 className="text-xl font-bold">YouTube AI Clip Maker</h1>
              <p className="text-sm text-dark-400">Settings & Configuration</p>
            </div>
          </div>
          <button
            onClick={handleSave}
            disabled={saved}
            className="btn btn-primary"
          >
            {saved ? '✅ Saved' : '💾 Save Changes'}
          </button>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-4xl mx-auto px-6 py-8">
        <Settings
          settings={settings}
          onChange={handleChange}
        />
      </main>
    </div>
  );
}