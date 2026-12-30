import { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import type { ViewTab } from '../types/studio';

const APP_ICON_SRC = '/src/assets/images/changputai_master_icon_1798610469874.jpg';

interface TopBarProps {
  activeTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  onOpenSettings: () => void;
}

const NAV_ITEMS: { id: ViewTab; label: string }[] = [
  { id: 'studio', label: '排练录制' },
  { id: 'library', label: '曲目库' },
];

export function TopBar({ activeTab, onSelectTab, onOpenSettings }: TopBarProps) {
  const [iconError, setIconError] = useState(false);
  const [showIconPreview, setShowIconPreview] = useState(false);

  useEffect(() => {
    if (!showIconPreview) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowIconPreview(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showIconPreview]);

  return (
    <>
      <header className="shrink-0 border-b border-stone-900/[0.09] dark:border-white/[0.08] bg-[#FDFBF7] dark:bg-[#0E1116] pt-safe pl-safe pr-safe no-touch-callout transition-colors duration-150">
        <div className="h-11 sm:h-12 px-3 sm:px-5 flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Single-line Brand Icon + Wordmark */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowIconPreview(true)}
              title="点击放大查看应用图标"
              aria-label="放大查看唱谱台应用图标"
              className="h-7 w-7 rounded-lg overflow-hidden bg-[#0D1426] border border-stone-900/[0.12] dark:border-white/[0.14] shadow-xs shrink-0 transition-transform duration-150 hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B5BDB] dark:focus-visible:outline-[#4F6DF5]"
            >
              {!iconError ? (
                <img
                  src={APP_ICON_SRC}
                  alt="唱谱台应用图标"
                  referrerPolicy="no-referrer"
                  onError={() => setIconError(true)}
                  className="h-full w-full object-cover scale-[1.10]"
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-xs font-bold text-slate-200">
                  谱
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('studio')}
              className="text-sm sm:text-[15px] font-bold tracking-tight text-stone-900 dark:text-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B5BDB] dark:focus-visible:outline-[#4F6DF5]"
            >
              唱谱台
            </button>
          </div>

          {/* Zone 2: Clean single-line navigation links */}
          <nav aria-label="主导航" className="flex items-center gap-5 sm:gap-8 h-full">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative h-full inline-flex items-center text-xs sm:text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B5BDB] dark:focus-visible:outline-[#4F6DF5] ${
                    isActive
                      ? 'text-stone-950 dark:text-white'
                      : 'text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#3B5BDB] dark:bg-[#4F6DF5]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Global Utility Entry (Unified Appearance & Studio Settings) */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onOpenSettings}
              title="应用设置（外观、节拍器、声学与伴奏）"
              aria-label="打开应用设置"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-900/[0.1] dark:border-white/[0.1] bg-[#F5F2EB] dark:bg-[#161B22] px-2.5 sm:px-3 py-1 text-xs font-medium text-stone-700 hover:text-stone-950 hover:border-stone-900/[0.18] dark:text-slate-200 dark:hover:text-white dark:hover:border-white/[0.2] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B5BDB] dark:focus-visible:outline-[#4F6DF5]"
            >
              <Settings className="h-3.5 w-3.5 text-stone-600 dark:text-slate-300 shrink-0" />
              <span className="hidden sm:inline">设置</span>
            </button>
          </div>
        </div>
      </header>

      {/* High-resolution App Icon Preview Modal */}
      {showIconPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="唱谱台应用图标预览"
          onClick={() => setShowIconPreview(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-stone-900/[0.1] dark:border-white/[0.10] bg-[#FDFBF7] dark:bg-[#141820] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-base font-semibold text-stone-900 dark:text-slate-100">
                  唱谱台 · 应用图标
                </h2>
                <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                  翻开合唱总谱 + 录制红点融合版
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIconPreview(false)}
                aria-label="关闭图标预览"
                className="h-8 w-8 rounded-lg flex items-center justify-center text-stone-500 hover:text-stone-900 hover:bg-stone-900/[0.06] dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Large iOS / iPadOS Squircle Preview */}
            <div className="flex flex-col items-center">
              <div className="h-44 w-44 rounded-[2.25rem] overflow-hidden bg-[#0D1426] border border-stone-900/[0.12] dark:border-white/[0.12] shadow-xl">
                {!iconError ? (
                  <img
                    src={APP_ICON_SRC}
                    alt="唱谱台高清应用图标"
                    referrerPolicy="no-referrer"
                    onError={() => setIconError(true)}
                    className="h-full w-full object-cover scale-[1.10]"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-4xl font-bold text-slate-200">
                    谱
                  </span>
                )}
              </div>

              {/* Home-screen size comparison */}
              <div className="mt-6 w-full grid grid-cols-3 gap-3 pt-5 border-t border-stone-900/[0.08] dark:border-white/[0.08]">
                <div className="flex flex-col items-center gap-2">
                  <div className="h-14 w-14 rounded-[14px] overflow-hidden bg-[#0D1426] border border-stone-900/[0.1] dark:border-white/[0.10]">
                    {!iconError && (
                      <img
                        src={APP_ICON_SRC}
                        alt="iPhone 桌面预览"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover scale-[1.10]"
                      />
                    )}
                  </div>
                  <span className="text-[11px] text-stone-500 dark:text-slate-400">iOS 桌面</span>
                </div>
                <div className="flex flex-col items-center gap-2">
                  <div className="h-14 w-14 rounded-full overflow-hidden bg-[#0D1426] border border-stone-900/[0.1] dark:border-white/[0.10]">
                    {!iconError && (
                      <img
                        src={APP_ICON_SRC}
                        alt="Android 圆形桌面预览"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover scale-[1.10]"
                      />
                    )}
                  </div>
                  <span className="text-[11px] text-stone-500 dark:text-slate-400">安卓圆形</span>
                </div>
                <div className="flex flex-col items-center gap-2">
                  <div className="h-14 w-14 rounded-lg overflow-hidden bg-[#0D1426] border border-stone-900/[0.1] dark:border-white/[0.10]">
                    {!iconError && (
                      <img
                        src={APP_ICON_SRC}
                        alt="方角应用预览"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover scale-[1.10]"
                      />
                    )}
                  </div>
                  <span className="text-[11px] text-stone-500 dark:text-slate-400">网页标签</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

