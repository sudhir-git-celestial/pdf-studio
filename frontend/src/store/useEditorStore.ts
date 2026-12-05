import { create } from 'zustand';
import type {
  CropBox,
  FileVersion,
  ImagePlacementDraft,
  NormalizedRect,
  TextBlockItem,
  ToastState,
  ToolTabId,
  ZoomMode,
} from '../types';

const THEME_STORAGE_KEY = 'pdf-studio-theme';

function loadInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'light';
}

interface EditorState {
  history: FileVersion[];
  historyIndex: number;
  originalFileName: string | null;
  activeTab: ToolTabId;
  selectedPage: number;
  selectedPages: number[];
  zoom: number;
  zoomMode: ZoomMode;
  viewRotation: number;
  themeMode: 'light' | 'dark';
  searchQuery: string;
  searchOpen: boolean;
  activeMatchGlobalIndex: number;
  commandPaletteOpen: boolean;
  helpOpen: boolean;
  mobileSheetOpen: boolean;
  mobileThumbnailsOpen: boolean;
  cropMode: boolean;
  cropBox: CropBox;
  clickToEditActive: boolean;
  selectedTextBlock: TextBlockItem | null;
  textboxPlacementMode: boolean;
  textboxBox: NormalizedRect;
  imageDraft: ImagePlacementDraft | null;
  inkDrawMode: boolean;
  inkStrokes: Array<Array<[number, number]>>;
  suggestionDismissed: boolean;
  busyMessage: string | null;
  uploadProgress: number | null;
  toast: ToastState | null;

  loadInitialVersion: (version: FileVersion, fileName?: string) => void;
  pushVersion: (version: FileVersion) => void;
  undo: () => void;
  redo: () => void;
  resetDocument: () => void;
  setActiveTab: (tab: ToolTabId) => void;
  setSelectedPage: (page: number) => void;
  togglePageSelection: (page: number) => void;
  setSelectedPages: (pages: number[]) => void;
  setZoom: (zoom: number) => void;
  setZoomMode: (mode: ZoomMode) => void;
  rotateView: (delta: 90 | -90) => void;
  toggleTheme: () => void;
  setSearchQuery: (q: string) => void;
  setSearchOpen: (open: boolean) => void;
  setActiveMatchGlobalIndex: (idx: number) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setHelpOpen: (open: boolean) => void;
  setMobileSheetOpen: (open: boolean) => void;
  setMobileThumbnailsOpen: (open: boolean) => void;
  setCropMode: (enabled: boolean) => void;
  setCropBox: (box: CropBox) => void;
  setClickToEditActive: (enabled: boolean) => void;
  setSelectedTextBlock: (block: TextBlockItem | null) => void;
  setTextboxPlacementMode: (enabled: boolean) => void;
  setTextboxBox: (box: NormalizedRect) => void;
  setImageDraft: (draft: ImagePlacementDraft | null) => void;
  setInkDrawMode: (enabled: boolean) => void;
  addInkStroke: (stroke: Array<[number, number]>) => void;
  clearInkStrokes: () => void;
  dismissSuggestion: () => void;
  setBusyMessage: (msg: string | null) => void;
  setUploadProgress: (pct: number | null) => void;
  showToast: (message: string, severity?: ToastState['severity']) => void;
  clearToast: () => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  history: [],
  historyIndex: -1,
  originalFileName: null,
  activeTab: 'view',
  selectedPage: 1,
  selectedPages: [1],
  zoom: 1,
  zoomMode: 'fit-width',
  viewRotation: 0,
  themeMode: loadInitialTheme(),
  searchQuery: '',
  searchOpen: false,
  activeMatchGlobalIndex: 0,
  commandPaletteOpen: false,
  helpOpen: false,
  mobileSheetOpen: false,
  mobileThumbnailsOpen: false,
  cropMode: false,
  cropBox: { x: 0.08, y: 0.08, width: 0.84, height: 0.84 },
  clickToEditActive: false,
  selectedTextBlock: null,
  textboxPlacementMode: false,
  textboxBox: { x: 0.12, y: 0.18, width: 0.55, height: 0.14 },
  imageDraft: null,
  inkDrawMode: false,
  inkStrokes: [],
  suggestionDismissed: false,
  busyMessage: null,
  uploadProgress: null,
  toast: null,

  loadInitialVersion: (version, fileName) =>
    set({
      history: [version],
      historyIndex: 0,
      originalFileName: fileName || 'document.pdf',
      activeTab: 'view',
      selectedPage: 1,
      selectedPages: [1],
      viewRotation: 0,
      searchQuery: '',
      activeMatchGlobalIndex: 0,
      cropMode: false,
      suggestionDismissed: false,
      uploadProgress: null,
    }),

  pushVersion: (version) =>
    set((state) => {
      const nextHistory = state.history.slice(0, state.historyIndex + 1);
      nextHistory.push(version);
      const clampedPage = Math.min(state.selectedPage, version.page_count);
      const clampedSelection = state.selectedPages.filter((p) => p <= version.page_count);
      return {
        history: nextHistory,
        historyIndex: nextHistory.length - 1,
        selectedPage: Math.max(1, clampedPage),
        selectedPages: clampedSelection.length > 0 ? clampedSelection : [Math.max(1, clampedPage)],
        cropMode: false,
        selectedTextBlock: null,
        imageDraft: null,
        textboxPlacementMode: false,
        inkDrawMode: false,
        inkStrokes: [],
      };
    }),

  undo: () =>
    set((state) => {
      if (state.historyIndex <= 0) return state;
      const nextIdx = state.historyIndex - 1;
      const target = state.history[nextIdx];
      const clampedPage = Math.min(state.selectedPage, target.page_count);
      return {
        historyIndex: nextIdx,
        selectedPage: Math.max(1, clampedPage),
        selectedPages: [Math.max(1, clampedPage)],
        cropMode: false,
        selectedTextBlock: null,
        imageDraft: null,
        textboxPlacementMode: false,
        inkDrawMode: false,
        inkStrokes: [],
      };
    }),

  redo: () =>
    set((state) => {
      if (state.historyIndex >= state.history.length - 1) return state;
      const nextIdx = state.historyIndex + 1;
      const target = state.history[nextIdx];
      const clampedPage = Math.min(state.selectedPage, target.page_count);
      return {
        historyIndex: nextIdx,
        selectedPage: Math.max(1, clampedPage),
        selectedPages: [Math.max(1, clampedPage)],
        cropMode: false,
        selectedTextBlock: null,
        imageDraft: null,
        textboxPlacementMode: false,
        inkDrawMode: false,
        inkStrokes: [],
      };
    }),

  resetDocument: () =>
    set({
      history: [],
      historyIndex: -1,
      originalFileName: null,
      selectedPage: 1,
      selectedPages: [1],
      searchQuery: '',
      searchOpen: false,
      cropMode: false,
      clickToEditActive: false,
      selectedTextBlock: null,
      textboxPlacementMode: false,
      imageDraft: null,
      inkDrawMode: false,
      inkStrokes: [],
      mobileSheetOpen: false,
      mobileThumbnailsOpen: false,
    }),

  setActiveTab: (activeTab) =>
    set((state) => ({
      activeTab,
      cropMode: activeTab === 'pages' ? state.cropMode : false,
      clickToEditActive: activeTab === 'text' ? state.clickToEditActive : false,
      textboxPlacementMode: activeTab === 'text' ? state.textboxPlacementMode : false,
      imageDraft: activeTab === 'images' ? state.imageDraft : null,
      inkDrawMode: activeTab === 'annotate' ? state.inkDrawMode : false,
    })),
  setSelectedPage: (page) => set({ selectedPage: page, selectedPages: [page] }),
  togglePageSelection: (page) =>
    set((state) => {
      const exists = state.selectedPages.includes(page);
      if (exists && state.selectedPages.length === 1) {
        return state;
      }
      const next = exists
        ? state.selectedPages.filter((p) => p !== page)
        : [...state.selectedPages, page].sort((a, b) => a - b);
      return { selectedPages: next, selectedPage: page };
    }),
  setSelectedPages: (pages) =>
    set({
      selectedPages: pages.length > 0 ? pages : [1],
      selectedPage: pages[0] ?? 1,
    }),

  setZoom: (zoom) =>
    set({
      zoom: Math.min(4, Math.max(0.25, Number(zoom.toFixed(2)))),
      zoomMode: 'custom',
    }),
  setZoomMode: (zoomMode) => set({ zoomMode }),
  rotateView: (delta) =>
    set((state) => ({
      viewRotation: (state.viewRotation + delta + 360) % 360,
    })),

  toggleTheme: () =>
    set((state) => {
      const next = state.themeMode === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return { themeMode: next };
    }),

  setSearchQuery: (searchQuery) => set({ searchQuery, activeMatchGlobalIndex: 0 }),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setActiveMatchGlobalIndex: (activeMatchGlobalIndex) => set({ activeMatchGlobalIndex }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  setMobileSheetOpen: (mobileSheetOpen) => set({ mobileSheetOpen }),
  setMobileThumbnailsOpen: (mobileThumbnailsOpen) => set({ mobileThumbnailsOpen }),
  setCropMode: (cropMode) => set({ cropMode }),
  setCropBox: (cropBox) => set({ cropBox }),
  setClickToEditActive: (clickToEditActive) => set({ clickToEditActive }),
  setSelectedTextBlock: (selectedTextBlock) => set({ selectedTextBlock }),
  setTextboxPlacementMode: (textboxPlacementMode) => set({ textboxPlacementMode }),
  setTextboxBox: (textboxBox) => set({ textboxBox }),
  setImageDraft: (imageDraft) => set({ imageDraft }),
  setInkDrawMode: (inkDrawMode) => set({ inkDrawMode }),
  addInkStroke: (stroke) =>
    set((state) => ({ inkStrokes: [...state.inkStrokes, stroke] })),
  clearInkStrokes: () => set({ inkStrokes: [] }),
  dismissSuggestion: () => set({ suggestionDismissed: true }),
  setBusyMessage: (busyMessage) => set({ busyMessage }),
  setUploadProgress: (uploadProgress) => set({ uploadProgress }),
  showToast: (message, severity = 'info') =>
    set({ toast: { id: Date.now(), message, severity } }),
  clearToast: () => set({ toast: null }),
}));
