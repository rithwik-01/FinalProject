/* eslint-disable @typescript-eslint/no-unused-vars */
'use client';

import Ask from '@/components/Ask';
import Markdown from '@/components/Markdown';
import ModelSelectionModal from '@/components/ModelSelectionModal';
import AppHeader from '@/components/AppHeader';
import WikiTreeView from '@/components/WikiTreeView';
import { useLanguage } from '@/contexts/LanguageContext';
import { RepoInfo } from '@/types/repoinfo';
import getRepoUrl from '@/utils/getRepoUrl';
import {
  submitWikiTask,
  subscribeWikiTask,
  type WikiTaskStatusDto,
  type WikiTaskStructureDto,
} from '@/utils/wikiTask';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FaBars, FaBitbucket, FaBookOpen, FaComments, FaDownload, FaExclamationTriangle, FaFileExport, FaFolder, FaGithub, FaGitlab, FaSync, FaTimes } from 'react-icons/fa';
// Define the WikiSection and WikiStructure types directly in this file
// since the imported types don't have the sections and rootSections properties
interface WikiSection {
  id: string;
  title: string;
  pages: string[];
  subsections?: string[];
}

interface WikiPage {
  id: string;
  title: string;
  content: string;
  filePaths: string[];
  importance: 'high' | 'medium' | 'low';
  relatedPages: string[];
  parentId?: string;
  isSection?: boolean;
  children?: string[];
}

interface WikiStructure {
  id: string;
  title: string;
  description: string;
  pages: WikiPage[];
  sections: WikiSection[];
  rootSections: string[];
}

// Helper function to generate cache key for localStorage
const getCacheKey = (owner: string, repo: string, repoType: string, language: string, isComprehensive: boolean = true): string => {
  return `airs_cache_${repoType}_${owner}_${repo}_${language}_${isComprehensive ? 'comprehensive' : 'concise'}`;
};

// Generated pages usually open with their own "# Title"; avoid rendering the title twice.
const contentStartsWithTitle = (page: { title: string; content: string }): boolean => {
  const firstLine = page.content.trimStart().split('\n', 1)[0] ?? '';
  const match = /^#\s+(.+?)\s*#*$/.exec(firstLine);
  return !!match && match[1].trim().toLowerCase() === page.title.trim().toLowerCase();
};

export default function RepoWikiPage() {
  // Get route parameters and search params
  const params = useParams();
  const searchParams = useSearchParams();

  // Extract owner and repo from route params
  const owner = params.owner as string;
  const repo = params.repo as string;

  // Extract tokens from search params
  const token = searchParams.get('token') || '';
  const localPath = searchParams.get('local_path') ? decodeURIComponent(searchParams.get('local_path') || '') : undefined;
  const repoUrl = searchParams.get('repo_url') ? decodeURIComponent(searchParams.get('repo_url') || '') : undefined;
  const providerParam = searchParams.get('provider') || '';
  const modelParam = searchParams.get('model') || '';
  const isCustomModelParam = searchParams.get('is_custom_model') === 'true';
  const customModelParam = searchParams.get('custom_model') || '';
  const language = searchParams.get('language') || 'en';
  const repoHost = (() => {
    if (!repoUrl) return '';
    try {
      return new URL(repoUrl).hostname.toLowerCase();
    } catch (e) {
      console.warn(`Invalid repoUrl provided: ${repoUrl}`);
      return '';
    }
  })();
  const repoType = repoHost?.includes('bitbucket')
    ? 'bitbucket'
    : repoHost?.includes('gitlab')
      ? 'gitlab'
      : repoHost?.includes('github')
        ? 'github'
        : searchParams.get('type') || 'github';

  // Import language context for translations
  const { messages } = useLanguage();

  // Initialize repo info
  const repoInfo = useMemo<RepoInfo>(() => ({
    owner,
    repo,
    type: repoType,
    token: token || null,
    localPath: localPath || null,
    repoUrl: repoUrl || null
  }), [owner, repo, repoType, localPath, repoUrl, token]);

  // State variables
  const [isLoading, setIsLoading] = useState(true);
  const [loadingMessage, setLoadingMessage] = useState<string | undefined>(
    messages.loading?.initializing || 'Initializing wiki generation...'
  );
  const [error, setError] = useState<string | null>(null);
  const [wikiStructure, setWikiStructure] = useState<WikiStructure | undefined>();
  const [currentPageId, setCurrentPageId] = useState<string | undefined>();
  const [generatedPages, setGeneratedPages] = useState<Record<string, WikiPage>>({});
  const [pagesInProgress, setPagesInProgress] = useState(new Set<string>());
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [currentToken, setCurrentToken] = useState(token); // Track current effective token
  const [effectiveRepoInfo, setEffectiveRepoInfo] = useState(repoInfo); // Track effective repo info with cached data
  const [embeddingError, setEmbeddingError] = useState(false);

  // Backend-driven task progress (SPEC.md). Populated from the SSE stream while
  // the backend generates the wiki; drives the progress bar + processing list.
  const [generationProgress, setGenerationProgress] = useState<WikiTaskStatusDto | null>(null);
  // Unsubscribe handle for the active SSE task stream, so we can close it on
  // unmount / refresh and avoid leaking connections.
  const taskUnsubRef = useRef<null | (() => void)>(null);

  // Model selection state variables
  const [selectedProviderState, setSelectedProviderState] = useState(providerParam);
  const [selectedModelState, setSelectedModelState] = useState(modelParam);
  const [isCustomSelectedModelState, setIsCustomSelectedModelState] = useState(isCustomModelParam);
  const [customSelectedModelState, setCustomSelectedModelState] = useState(customModelParam);
  const [showModelOptions, setShowModelOptions] = useState(false); // Controls whether to show model options
  const excludedDirs = searchParams.get('excluded_dirs') || '';
  const excludedFiles = searchParams.get('excluded_files') || '';
  const [modelExcludedDirs, setModelExcludedDirs] = useState(excludedDirs);
  const [modelExcludedFiles, setModelExcludedFiles] = useState(excludedFiles);
  const includedDirs = searchParams.get('included_dirs') || '';
  const includedFiles = searchParams.get('included_files') || '';
  const [modelIncludedDirs, setModelIncludedDirs] = useState(includedDirs);
  const [modelIncludedFiles, setModelIncludedFiles] = useState(includedFiles);


  // Wiki type state - default to comprehensive view
  const isComprehensiveParam = searchParams.get('comprehensive') !== 'false';
  const [isComprehensiveView, setIsComprehensiveView] = useState(isComprehensiveParam);
  // Create a flag to track if data was loaded from cache to prevent immediate re-save
  const cacheLoadedSuccessfully = useRef(false);

  // Create a flag to ensure the effect only runs once
  const effectRan = React.useRef(false);

  // State for Ask modal
  const [isAskModalOpen, setIsAskModalOpen] = useState(false);
  const [isNavOpen, setIsNavOpen] = useState(false);
  const askCloseRef = useRef<HTMLButtonElement>(null);
  const askTriggerRef = useRef<HTMLButtonElement>(null);
  const askComponentRef = useRef<{ clearConversation: () => void } | null>(null);

  useEffect(() => {
    // Scroll to top when currentPageId changes
    const wikiContent = document.getElementById('wiki-content');
    if (wikiContent) {
      wikiContent.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [currentPageId]);

  // close the modal when escape is pressed
  useEffect(() => {
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAskModalOpen(false);
      }
    };

    if (isAskModalOpen) {
      window.addEventListener('keydown', handleEsc);
    }

    // Cleanup on unmount or when modal closes
    return () => {
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isAskModalOpen]);

  // Move focus into the Ask panel when it opens; restore it to the trigger on close.
  const wasAskOpen = useRef(false);
  useEffect(() => {
    if (isAskModalOpen) {
      askCloseRef.current?.focus();
    } else if (wasAskOpen.current) {
      askTriggerRef.current?.focus();
    }
    wasAskOpen.current = isAskModalOpen;
  }, [isAskModalOpen]);

  // Load a completed wiki from the server-side cache and render it. Returns true
  // when a valid cache was found and applied, false otherwise (caller then
  // submits a generation task). This is the render path for both the initial
  // page load and the SSE `done` handler.
  const loadWikiFromServerCache = useCallback(async (): Promise<boolean> => {
    setLoadingMessage(messages.loading?.fetchingCache || 'Checking for cached wiki...');
    try {
      const params = new URLSearchParams({
        owner: effectiveRepoInfo.owner,
        repo: effectiveRepoInfo.repo,
        repo_type: effectiveRepoInfo.type,
        language: language,
        comprehensive: isComprehensiveView.toString(),
      });
      const response = await fetch(`/api/wiki_cache?${params.toString()}`);

      if (!response.ok) {
        console.error('Error fetching wiki cache from server:', response.status, await response.text());
        return false;
      }

      const cachedData = await response.json(); // Returns null if no cache
      if (!(cachedData && cachedData.wiki_structure && cachedData.generated_pages && Object.keys(cachedData.generated_pages).length > 0)) {
        console.log('No valid wiki data in server cache or cache is empty.');
        return false;
      }

      console.log('Using server-cached wiki data');
      if (cachedData.model) {
        setSelectedModelState(cachedData.model);
      }
      if (cachedData.provider) {
        setSelectedProviderState(cachedData.provider);
      }

      // Update repoInfo
      if (cachedData.repo) {
        setEffectiveRepoInfo(cachedData.repo);
      } else if (cachedData.repo_url && !effectiveRepoInfo.repoUrl) {
        const updatedRepoInfo = { ...effectiveRepoInfo, repoUrl: cachedData.repo_url };
        setEffectiveRepoInfo(updatedRepoInfo); // Update effective repo info state
        console.log('Using cached repo_url:', cachedData.repo_url);
      }

      // Ensure the cached structure has sections and rootSections
      const cachedStructure = {
        ...cachedData.wiki_structure,
        sections: cachedData.wiki_structure.sections || [],
        rootSections: cachedData.wiki_structure.rootSections || []
      };

      // If sections or rootSections are missing, create intelligent ones based on page titles
      if (!cachedStructure.sections.length || !cachedStructure.rootSections.length) {
        const pages = cachedStructure.pages;
        const sections: WikiSection[] = [];
        const rootSections: string[] = [];

        // Group pages by common prefixes or categories
        const pageClusters = new Map<string, WikiPage[]>();

        // Define common categories that might appear in page titles
        const categories = [
          { id: 'overview', title: 'Overview', keywords: ['overview', 'introduction', 'about'] },
          { id: 'architecture', title: 'Architecture', keywords: ['architecture', 'structure', 'design', 'system'] },
          { id: 'features', title: 'Core Features', keywords: ['feature', 'functionality', 'core'] },
          { id: 'components', title: 'Components', keywords: ['component', 'module', 'widget'] },
          { id: 'api', title: 'API', keywords: ['api', 'endpoint', 'service', 'server'] },
          { id: 'data', title: 'Data Flow', keywords: ['data', 'flow', 'pipeline', 'storage'] },
          { id: 'models', title: 'Models', keywords: ['model', 'ai', 'ml', 'integration'] },
          { id: 'ui', title: 'User Interface', keywords: ['ui', 'interface', 'frontend', 'page'] },
          { id: 'setup', title: 'Setup & Configuration', keywords: ['setup', 'config', 'installation', 'deploy'] }
        ];

        // Initialize clusters with empty arrays
        categories.forEach(category => {
          pageClusters.set(category.id, []);
        });

        // Add an "Other" category for pages that don't match any category
        pageClusters.set('other', []);

        // Assign pages to categories based on title keywords
        pages.forEach((page: WikiPage) => {
          const title = page.title.toLowerCase();
          let assigned = false;

          // Try to find a matching category
          for (const category of categories) {
            if (category.keywords.some(keyword => title.includes(keyword))) {
              pageClusters.get(category.id)?.push(page);
              assigned = true;
              break;
            }
          }

          // If no category matched, put in "Other"
          if (!assigned) {
            pageClusters.get('other')?.push(page);
          }
        });

        // Create sections for non-empty categories
        for (const [categoryId, categoryPages] of pageClusters.entries()) {
          if (categoryPages.length > 0) {
            const category = categories.find(c => c.id === categoryId) ||
                            { id: categoryId, title: categoryId === 'other' ? 'Other' : categoryId.charAt(0).toUpperCase() + categoryId.slice(1) };

            const sectionId = `section-${categoryId}`;
            sections.push({
              id: sectionId,
              title: category.title,
              pages: categoryPages.map((p: WikiPage) => p.id)
            });
            rootSections.push(sectionId);

            // Update page parentId
            categoryPages.forEach((page: WikiPage) => {
              page.parentId = sectionId;
            });
          }
        }

        // If we still have no sections (unlikely), fall back to importance-based grouping
        if (sections.length === 0) {
          const highImportancePages = pages.filter((p: WikiPage) => p.importance === 'high').map((p: WikiPage) => p.id);
          const mediumImportancePages = pages.filter((p: WikiPage) => p.importance === 'medium').map((p: WikiPage) => p.id);
          const lowImportancePages = pages.filter((p: WikiPage) => p.importance === 'low').map((p: WikiPage) => p.id);

          if (highImportancePages.length > 0) {
            sections.push({ id: 'section-high', title: 'Core Components', pages: highImportancePages });
            rootSections.push('section-high');
          }
          if (mediumImportancePages.length > 0) {
            sections.push({ id: 'section-medium', title: 'Key Features', pages: mediumImportancePages });
            rootSections.push('section-medium');
          }
          if (lowImportancePages.length > 0) {
            sections.push({ id: 'section-low', title: 'Additional Information', pages: lowImportancePages });
            rootSections.push('section-low');
          }
        }

        cachedStructure.sections = sections;
        cachedStructure.rootSections = rootSections;
      }

      setWikiStructure(cachedStructure);
      setGeneratedPages(cachedData.generated_pages);
      setCurrentPageId(cachedStructure.pages.length > 0 ? cachedStructure.pages[0].id : undefined);
      setGenerationProgress(null);
      setIsLoading(false);
      setEmbeddingError(false);
      setLoadingMessage(undefined);
      cacheLoadedSuccessfully.current = true;
      return true;
    } catch (error) {
      console.error('Error loading from server cache:', error);
      return false;
    }
  }, [effectiveRepoInfo, language, isComprehensiveView, messages.loading?.fetchingCache]);

  // Map a backend task structure to the local WikiStructure shape used by the
  // progress UI (importance coercion + default sections/rootSections).
  const toWikiStructure = useCallback((s: WikiTaskStructureDto): WikiStructure => ({
    id: s.id,
    title: s.title,
    description: s.description,
    pages: s.pages.map(p => ({
      id: p.id,
      title: p.title,
      content: p.content,
      filePaths: p.filePaths,
      importance: p.importance === 'high' ? 'high' : p.importance === 'low' ? 'low' : 'medium',
      relatedPages: p.relatedPages,
    })),
    sections: [],
    rootSections: [],
  }), []);

  // Submit a backend wiki-generation task and follow it to completion via SSE.
  // The browser no longer orchestrates indexing / structure / page generation;
  // it only submits, streams progress, and loads the finished wiki from cache.
  const startGeneration = useCallback(async () => {
    // Tear down any previous stream before starting a new one.
    taskUnsubRef.current?.();
    taskUnsubRef.current = null;

    setWikiStructure(undefined);
    setCurrentPageId(undefined);
    setGeneratedPages({});
    setPagesInProgress(new Set());
    setGenerationProgress(null);
    setError(null);
    setEmbeddingError(false);
    setIsLoading(true);
    cacheLoadedSuccessfully.current = false;
    setLoadingMessage(messages.loading?.initializing || 'Initializing wiki generation...');

    const messageForStatus = (status: string): string => {
      switch (status) {
        case 'pending':
        case 'indexing':
          return messages.loading?.preparingIndex || 'Preparing repository index...';
        case 'determining_structure':
          return messages.loading?.determiningStructure || 'Determining wiki structure...';
        case 'generating':
          return messages.loading?.generatingPages || messages.common?.loading || 'Generating wiki pages...';
        default:
          return messages.common?.loading || 'Loading...';
      }
    };

    try {
      const model = isCustomSelectedModelState ? customSelectedModelState : selectedModelState;
      const result = await submitWikiTask({
        repo_url: getRepoUrl(effectiveRepoInfo),
        type: effectiveRepoInfo.type,
        owner: effectiveRepoInfo.owner,
        repo: effectiveRepoInfo.repo,
        comprehensive: isComprehensiveView,
        token: currentToken || undefined,
        provider: selectedProviderState || undefined,
        model: model || undefined,
        language,
        excluded_dirs: modelExcludedDirs || undefined,
        excluded_files: modelExcludedFiles || undefined,
        included_dirs: modelIncludedDirs || undefined,
        included_files: modelIncludedFiles || undefined,
      });

      // The variant is already generated: load it straight from the cache.
      if (result.from_cache) {
        const ok = await loadWikiFromServerCache();
        if (!ok) {
          setError('Wiki reported as cached but could not be loaded from the server.');
          setIsLoading(false);
          setLoadingMessage(undefined);
        }
        return;
      }

      // Otherwise follow the (new or joined) task via its SSE progress stream.
      const applyStatus = (status: WikiTaskStatusDto) => {
        setGenerationProgress(status);
        setLoadingMessage(messageForStatus(status.status));
        if (status.wiki_structure) {
          const structure = toWikiStructure(status.wiki_structure);
          setWikiStructure(prev => prev ?? structure);
          setCurrentPageId(prev => prev ?? (structure.pages[0]?.id));
        }
      };

      taskUnsubRef.current = subscribeWikiTask(result.task_id, {
        onProgress: applyStatus,
        onDone: async (status) => {
          if (status) setGenerationProgress(status);
          const ok = await loadWikiFromServerCache();
          if (!ok) {
            setError('Wiki generation finished but its result could not be loaded.');
            setIsLoading(false);
            setLoadingMessage(undefined);
          }
        },
        onError: async (message) => {
          // The task may have completed and expired (TTL) before we could read a
          // terminal event; try the cache before surfacing an error.
          const ok = await loadWikiFromServerCache();
          if (ok) return;
          if (message.toLowerCase().includes('ollama') && message.toLowerCase().includes('not found')) {
            setEmbeddingError(true);
          }
          setError(message);
          setIsLoading(false);
          setLoadingMessage(undefined);
        },
      });
    } catch (err) {
      console.error('Error starting wiki generation:', err);
      setError(err instanceof Error ? err.message : 'An unknown error occurred');
      setIsLoading(false);
      setLoadingMessage(undefined);
    }
  }, [
    effectiveRepoInfo,
    currentToken,
    selectedProviderState,
    selectedModelState,
    isCustomSelectedModelState,
    customSelectedModelState,
    language,
    isComprehensiveView,
    modelExcludedDirs,
    modelExcludedFiles,
    modelIncludedDirs,
    modelIncludedFiles,
    messages.loading,
    messages.common?.loading,
    loadWikiFromServerCache,
    toWikiStructure,
  ]);

  // Close the SSE task stream when the component unmounts.
  useEffect(() => {
    return () => {
      taskUnsubRef.current?.();
      taskUnsubRef.current = null;
    };
  }, []);

  // Function to export wiki content
  const exportWiki = useCallback(async (format: 'markdown' | 'json') => {
    if (!wikiStructure || Object.keys(generatedPages).length === 0) {
      setExportError('No wiki content to export');
      return;
    }

    try {
      setIsExporting(true);
      setExportError(null);
      setLoadingMessage(`${language === 'ja' ? 'Wikiを' : 'Exporting wiki as '} ${format} ${language === 'ja' ? 'としてエクスポート中...' : '...'}`);

      // Prepare the pages for export
      const pagesToExport = wikiStructure.pages.map(page => {
        // Use the generated content if available, otherwise use an empty string
        const content = generatedPages[page.id]?.content || 'Content not generated';
        return {
          ...page,
          content
        };
      });

      // Get repository URL
      const repoUrl = getRepoUrl(effectiveRepoInfo);

      // Make API call to export wiki
      const response = await fetch(`/export/wiki`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          repo_url: repoUrl,
          type: effectiveRepoInfo.type,
          pages: pagesToExport,
          format
        })
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'No error details available');
        throw new Error(`Error exporting wiki: ${response.status} - ${errorText}`);
      }

      // Get the filename from the Content-Disposition header if available
      const contentDisposition = response.headers.get('Content-Disposition');
      let filename = `${effectiveRepoInfo.repo}_wiki.${format === 'markdown' ? 'md' : 'json'}`;

      if (contentDisposition) {
        const filenameMatch = contentDisposition.match(/filename=(.+)/);
        if (filenameMatch && filenameMatch[1]) {
          filename = filenameMatch[1].replace(/"/g, '');
        }
      }

      // Convert the response to a blob and download it
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

    } catch (err) {
      console.error('Error exporting wiki:', err);
      const errorMessage = err instanceof Error ? err.message : 'Unknown error during export';
      setExportError(errorMessage);
    } finally {
      setIsExporting(false);
      setLoadingMessage(undefined);
    }
  }, [wikiStructure, generatedPages, effectiveRepoInfo, language]);

  // No longer needed as we use the modal directly

  const confirmRefresh = useCallback(async (newToken?: string) => {
    setShowModelOptions(false);
    setLoadingMessage(messages.loading?.clearingCache || 'Clearing server cache...');
    setIsLoading(true); // Show loading indicator immediately

    try {
      const params = new URLSearchParams({
        owner: effectiveRepoInfo.owner,
        repo: effectiveRepoInfo.repo,
        repo_type: effectiveRepoInfo.type,
        language: language,
        provider: selectedProviderState,
        model: selectedModelState,
        is_custom_model: isCustomSelectedModelState.toString(),
        custom_model: customSelectedModelState,
        comprehensive: isComprehensiveView.toString(),
      });

      // Add file filters configuration
      if (modelExcludedDirs) {
        params.append('excluded_dirs', modelExcludedDirs);
      }
      if (modelExcludedFiles) {
        params.append('excluded_files', modelExcludedFiles);
      }

      const response = await fetch(`/api/wiki_cache?${params.toString()}`, {
        method: 'DELETE',
        headers: {
          'Accept': 'application/json',
        }
      });

      if (response.ok) {
        console.log('Server-side wiki cache cleared successfully.');
      } else {
        const errorText = await response.text();
        console.warn(`Failed to clear server-side wiki cache (status: ${response.status}): ${errorText}. Proceeding with refresh anyway.`);
        if(response.status == 401) {
          setIsLoading(false);
          setLoadingMessage(undefined);
          setError('Failed to validate the authorization code');
          console.error('Failed to validate the authorization code')
          return;
        }
      }
    } catch (err) {
      console.warn('Error calling DELETE /api/wiki_cache:', err);
      setIsLoading(false);
      setEmbeddingError(false); // Reset embedding error state
      throw err;
    }

    // Update token if provided
    if (newToken) {
      // Update current token state
      setCurrentToken(newToken);
      // Update the URL parameters to include the new token
      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.set('token', newToken);
      window.history.replaceState({}, '', currentUrl.toString());
    }

    // Proceed with the rest of the refresh logic
    console.log('Refreshing wiki. Server cache will be overwritten upon new generation if not cleared.');

    // Clear the localStorage cache (if any remnants or if it was used before this change)
    const localStorageCacheKey = getCacheKey(effectiveRepoInfo.owner, effectiveRepoInfo.repo, effectiveRepoInfo.type, language, isComprehensiveView);
    localStorage.removeItem(localStorageCacheKey);

    // Reset cache loaded flag
    cacheLoadedSuccessfully.current = false;
    effectRan.current = false; // Allow the main data loading useEffect to run again

    // The server cache was just cleared, so submit a fresh generation task
    // directly. startGeneration() resets all wiki/progress/error state itself.
    await startGeneration();
  }, [effectiveRepoInfo, language, messages.loading, selectedProviderState, selectedModelState, isCustomSelectedModelState, customSelectedModelState, modelExcludedDirs, modelExcludedFiles, isComprehensiveView, startGeneration]);

  // Start wiki generation when component mounts
  useEffect(() => {
    if (effectRan.current === false) {
      effectRan.current = true; // Set to true immediately to prevent re-entry due to StrictMode

      const loadData = async () => {
        // Try the server-side wiki cache first; if there is nothing to render,
        // submit a backend generation task and follow it via SSE.
        const loaded = await loadWikiFromServerCache();
        if (loaded) {
          return;
        }
        await startGeneration();
      };

      loadData();

    } else {
      console.log('Skipping duplicate repository fetch/cache check');
    }

    // Clean up function for this effect is not strictly necessary for loadData,
    // but keeping the main unmount cleanup in the other useEffect
  }, [effectiveRepoInfo.owner, effectiveRepoInfo.repo, effectiveRepoInfo.type, language, isComprehensiveView, loadWikiFromServerCache, startGeneration]);

  // Save wiki to server-side cache when generation is complete
  useEffect(() => {
    const saveCache = async () => {
      if (!isLoading &&
          !error &&
          wikiStructure &&
          Object.keys(generatedPages).length > 0 &&
          Object.keys(generatedPages).length >= wikiStructure.pages.length &&
          !cacheLoadedSuccessfully.current) {

        const allPagesHaveContent = wikiStructure.pages.every(page =>
          generatedPages[page.id] && generatedPages[page.id].content && generatedPages[page.id].content !== 'Loading...');

        if (allPagesHaveContent) {
          console.log('Attempting to save wiki data to server cache via Next.js proxy');

          try {
            // Make sure wikiStructure has sections and rootSections
            const structureToCache = {
              ...wikiStructure,
              sections: wikiStructure.sections || [],
              rootSections: wikiStructure.rootSections || []
            };
            const dataToCache = {
              repo: effectiveRepoInfo,
              language: language,
              comprehensive: isComprehensiveView,
              wiki_structure: structureToCache,
              generated_pages: generatedPages,
              provider: selectedProviderState,
              model: selectedModelState
            };
            const response = await fetch(`/api/wiki_cache`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(dataToCache),
            });

            if (response.ok) {
              console.log('Wiki data successfully saved to server cache');
            } else {
              console.error('Error saving wiki data to server cache:', response.status, await response.text());
            }
          } catch (error) {
            console.error('Error saving to server cache:', error);
          }
        }
      }
    };

    saveCache();
  }, [isLoading, error, wikiStructure, generatedPages, effectiveRepoInfo.owner, effectiveRepoInfo.repo, effectiveRepoInfo.type, effectiveRepoInfo.repoUrl, repoUrl, language, isComprehensiveView]);

  const handlePageSelect = (pageId: string) => {
    setIsNavOpen(false);
    if (currentPageId != pageId) {
      setCurrentPageId(pageId)
    }
  };

  const [isModelSelectionModalOpen, setIsModelSelectionModalOpen] = useState(false);

  // Progress figures for the loading UI. Prefer the backend task progress
  // (SPEC.md: pages_done / pages_total + currently-processing page ids); fall
  // back to the local in-progress set for backward compatibility.
  const progressTotal = generationProgress?.pages_total || wikiStructure?.pages.length || 0;
  const progressDone = generationProgress
    ? generationProgress.pages_done
    : (wikiStructure ? wikiStructure.pages.length - pagesInProgress.size : 0);
  // Pages still to come, in structure order (backend generates them in order).
  // With per-page concurrency 1 the backend only reports a single in-flight id,
  // so we surface the remaining backlog (done count onward) to keep the old
  // "currently processing" list showing several upcoming titles.
  const processingPageIds = generationProgress
    ? (wikiStructure
        ? wikiStructure.pages.slice(generationProgress.pages_done).map(p => p.id)
        : generationProgress.current_page_ids)
    : Array.from(pagesInProgress);

  const repoLabel = `${effectiveRepoInfo.owner} / ${effectiveRepoInfo.repo}`;
  const repoContext = (
    <div className="flex items-center gap-2 min-w-0 text-sm">
      {effectiveRepoInfo.type === 'local' ? (
        <FaFolder className="flex-shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
      ) : effectiveRepoInfo.type === 'github' ? (
        <FaGithub className="flex-shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
      ) : effectiveRepoInfo.type === 'gitlab' ? (
        <FaGitlab className="flex-shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
      ) : (
        <FaBitbucket className="flex-shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
      )}
      {effectiveRepoInfo.type !== 'local' && effectiveRepoInfo.repoUrl ? (
        <a
          href={effectiveRepoInfo.repoUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={`View source: ${repoLabel}`}
          className="font-mono truncate text-[var(--text-primary)] hover:text-[var(--primary)]"
        >
          {repoLabel}
        </a>
      ) : (
        <span className="font-mono truncate" title={effectiveRepoInfo.localPath ?? repoLabel}>{repoLabel}</span>
      )}
    </div>
  );

  const hasWiki = !isLoading && !error && !!wikiStructure;

  return (
    <div className="h-screen flex flex-col bg-[var(--app-bg)]">
      <AppHeader
        context={repoContext}
        leading={hasWiki ? (
          <button
            type="button"
            onClick={() => setIsNavOpen(true)}
            className="lg:hidden p-2 -ml-2 rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-2)]"
            aria-label={messages.repoPage?.pages || 'Pages'}
            aria-expanded={isNavOpen}
          >
            <FaBars aria-hidden="true" />
          </button>
        ) : undefined}
        actions={hasWiki ? (
          <button
            ref={askTriggerRef}
            type="button"
 onClick={() => { setIsAskModalOpen(true); }}
            className="btn-secondary inline-flex items-center gap-2 !min-h-9 !py-1.5 text-sm"
            aria-label={messages.repoPage?.askAboutRepo || 'Ask about this repository'}
          >
            <FaComments aria-hidden="true" />
            <span className="hidden sm:inline">{messages.ask?.askButton || 'Ask'}</span>
          </button>
        ) : undefined}
      />

      <main className="flex-1 min-h-0 flex flex-col">
        {isLoading ? (
          <div className="flex-1 overflow-y-auto px-4 py-10">
            <div className="panel max-w-xl mx-auto p-6" role="status" aria-live="polite">
              <p className="text-xs font-mono text-[var(--text-secondary)] truncate" title={repoLabel}>{repoLabel}</p>
              <div className="mt-3 flex items-center gap-3">
                <span className="w-4 h-4 flex-shrink-0 rounded-full border-2 border-[var(--border-strong)] border-t-[var(--primary)] animate-spin" aria-hidden="true" />
                <p className="text-base font-medium text-[var(--text-primary)]">
                  {loadingMessage || messages.common?.loading || 'Loading...'}
                  {isExporting && (messages.loading?.preparingDownload || ' Please wait while we prepare your download...')}
                </p>
              </div>

              {/* Progress is shown only when the backend reports real page counts */}
              {wikiStructure && progressTotal > 0 && (
                <div className="mt-5">
                  <div
                    className="bg-[var(--surface-3)] rounded h-1.5 overflow-hidden"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={progressTotal}
                    aria-valuenow={progressDone}
                  >
                    <div
                      className="bg-[var(--primary)] h-1.5 transition-[width] duration-200"
                      style={{ width: `${(100 * progressDone) / progressTotal}%` }}
                    />
                  </div>
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">
                    {language === 'ja'
                      ? `${progressTotal}ページ中${progressDone}ページ完了`
                      : messages.repoPage?.pagesCompleted
                          ? messages.repoPage.pagesCompleted
                              .replace('{completed}', progressDone.toString())
                              .replace('{total}', progressTotal.toString())
                          : `${progressDone} of ${progressTotal} pages completed`}
                  </p>

                  {processingPageIds.length > 0 && (
                    <div className="mt-4 text-sm">
                      <p className="text-[var(--text-secondary)] mb-2">
                        {messages.repoPage?.currentlyProcessing || 'Currently processing:'}
                      </p>
                      <ul className="text-[var(--text-primary)] space-y-1">
                        {processingPageIds.slice(0, 3).map(pageId => {
                          const page = wikiStructure.pages.find(p => p.id === pageId);
                          return page ? <li key={pageId} className="truncate border-l-2 border-[var(--border-strong)] pl-3">{page.title}</li> : null;
                        })}
                        {processingPageIds.length > 3 && (
                          <li className="text-[var(--text-secondary)] pl-3">
                            {language === 'ja'
                              ? `...他に${processingPageIds.length - 3}ページ`
                              : messages.repoPage?.andMorePages
                                  ? messages.repoPage.andMorePages.replace('{count}', (processingPageIds.length - 3).toString())
                                  : `...and ${processingPageIds.length - 3} more`}
                          </li>
                        )}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : error ? (
          <div className="flex-1 overflow-y-auto px-4 py-10">
            <div className="panel max-w-xl mx-auto p-6 border-l-4 !border-l-[var(--danger)]" role="alert">
              <div className="flex items-center gap-2 text-[var(--danger)] mb-2">
                <FaExclamationTriangle aria-hidden="true" />
                <h1 className="font-semibold text-lg">{messages.repoPage?.errorTitle || messages.common?.error || 'Error'}</h1>
              </div>
              <p className="text-[var(--text-primary)] text-sm mb-3 break-words">{error}</p>
              <p className="text-[var(--text-secondary)] text-sm">
                {embeddingError ? (
                  messages.repoPage?.embeddingErrorDefault || 'This error is related to the document embedding system used for analyzing your repository. Please verify your embedding model configuration, API keys, and try again. If the issue persists, consider switching to a different embedding provider in the model settings.'
                ) : (
                  messages.repoPage?.errorMessageDefault || 'Please check that your repository exists and is public. Valid formats are "owner/repo", "https://github.com/owner/repo", "https://gitlab.com/owner/repo", "https://bitbucket.org/owner/repo", or local folder paths like "C:\\path\\to\\folder" or "/path/to/folder".'
                )}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button type="button" onClick={() => window.location.reload()} className="btn-primary inline-flex items-center gap-2">
                  <FaSync className="text-sm" aria-hidden="true" />
                  Try again
                </button>
                <Link href="/" className="btn-secondary inline-flex items-center">
                  {messages.repoPage?.backToHome || 'Back to Home'}
                </Link>
              </div>
            </div>
          </div>
        ) : wikiStructure ? (
          <div className="flex-1 min-h-0 flex relative">
            {/* Mobile nav scrim */}
            {isNavOpen && (
              <div className="fixed inset-0 top-16 z-30 bg-black/40 lg:hidden" onClick={() => setIsNavOpen(false)} aria-hidden="true" />
            )}

            {/* Wiki Navigation */}
            <aside
              aria-label={messages.repoPage?.pages || 'Pages'}
              className={`${isNavOpen ? 'translate-x-0 shadow-overlay' : '-translate-x-full'} lg:translate-x-0 fixed lg:static top-16 bottom-0 left-0 z-40 lg:z-auto w-72 lg:w-[272px] flex-shrink-0 bg-[var(--sidebar-bg)] border-r border-[var(--border)] overflow-y-auto p-4 transition-transform duration-200`}
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-base font-semibold text-[var(--text-primary)] mb-1 break-words">{wikiStructure.title}</h2>
                <button
                  type="button"
                  onClick={() => setIsNavOpen(false)}
                  className="lg:hidden p-1.5 -mr-1 rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-2)]"
                  aria-label="Close navigation"
                >
                  <FaTimes aria-hidden="true" />
                </button>
              </div>
              <p className="text-[var(--text-secondary)] text-sm mb-4 leading-snug">{wikiStructure.description}</p>

              <div className="mb-4 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>{messages.form?.wikiType || 'Wiki Type'}:</span>
                <span className="px-2 py-0.5 rounded bg-[var(--surface-3)] text-[var(--text-primary)]">
                  {isComprehensiveView
                    ? (messages.form?.comprehensive || 'Comprehensive')
                    : (messages.form?.concise || 'Concise')}
                </span>
              </div>

              <div className="mb-4 flex flex-col gap-2">
                <button
                  onClick={() => setIsModelSelectionModalOpen(true)}
                  disabled={isLoading}
                  className="btn-secondary flex items-center justify-center gap-2 text-sm !min-h-9 !py-1.5"
                >
                  <FaSync className={isLoading ? 'animate-spin' : ''} aria-hidden="true" />
                  {messages.repoPage?.refreshWiki || 'Refresh Wiki'}
                </button>
              </div>

              {Object.keys(generatedPages).length > 0 && (
                <div className="mb-5 pt-4 border-t border-[var(--border)]">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
                    {messages.repoPage?.exportWiki || 'Export Wiki'}
                  </h3>
                  <div className="flex flex-col gap-2">
                    <button
                      onClick={() => exportWiki('markdown')}
                      disabled={isExporting}
                      className="btn-secondary flex items-center gap-2 text-sm !min-h-9 !py-1.5"
                    >
                      <FaDownload aria-hidden="true" />
                      {messages.repoPage?.exportAsMarkdown || 'Export as Markdown'}
                    </button>
                    <button
                      onClick={() => exportWiki('json')}
                      disabled={isExporting}
                      className="btn-secondary flex items-center gap-2 text-sm !min-h-9 !py-1.5"
                    >
                      <FaFileExport aria-hidden="true" />
                      {messages.repoPage?.exportAsJson || 'Export as JSON'}
                    </button>
                  </div>
                  {exportError && (
                    <div role="alert" className="mt-2 text-xs text-[var(--danger)]">
                      {exportError}
                    </div>
                  )}
                </div>
              )}

              <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2 pt-4 border-t border-[var(--border)]">
                {messages.repoPage?.pages || 'Pages'}
              </h3>
              <WikiTreeView
                wikiStructure={wikiStructure}
                currentPageId={currentPageId}
                onPageSelect={handlePageSelect}
                messages={messages.repoPage}
              />
            </aside>

            {/* Wiki Content */}
            <div id="wiki-content" className="flex-1 min-w-0 overflow-y-auto bg-[var(--surface-1)] px-4 py-8 md:px-10 lg:px-12">
              {currentPageId && generatedPages[currentPageId] ? (
                <article className="max-w-[780px] mx-auto">
                  {!contentStartsWithTitle(generatedPages[currentPageId]) && (
                    <h1 className="text-[26px] md:text-[30px] leading-[1.25] tracking-[-0.02em] font-semibold text-[var(--text-primary)] break-words">
                      {generatedPages[currentPageId].title}
                    </h1>
                  )}

                  <Markdown content={generatedPages[currentPageId].content} />

                  {generatedPages[currentPageId].relatedPages.length > 0 && (
                    <div className="mt-10 pt-4 border-t border-[var(--border)]">
                      <h2 className="text-sm font-semibold text-[var(--text-secondary)] mb-3">
                        {messages.repoPage?.relatedPages || 'Related Pages:'}
                      </h2>
                      <div className="flex flex-wrap gap-2">
                        {generatedPages[currentPageId].relatedPages.map(relatedId => {
                          const relatedPage = wikiStructure.pages.find(p => p.id === relatedId);
                          return relatedPage ? (
                            <button
                              key={relatedId}
                              className="bg-[var(--primary-soft)] hover:bg-[var(--surface-3)] text-sm text-[var(--primary)] px-3 py-1.5 rounded-md transition-colors truncate max-w-full"
                              title={relatedPage.title}
                              onClick={() => handlePageSelect(relatedId)}
                            >
                              {relatedPage.title}
                            </button>
                          ) : null;
                        })}
                      </div>
                    </div>
                  )}
                </article>
              ) : (
                <div className="flex flex-col items-center justify-center p-8 text-[var(--text-secondary)] h-full">
                  <FaBookOpen className="text-3xl mb-3" aria-hidden="true" />
                  <p>
                    {messages.repoPage?.selectPagePrompt || 'Select a page from the navigation to view its content'}
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </main>

      {/* Ask panel — always rendered so the conversation survives close/reopen */}
      <div className={`fixed inset-0 z-50 ${isAskModalOpen ? '' : 'pointer-events-none'}`} inert={!isAskModalOpen}>
        <div
          className={`absolute inset-0 bg-black/40 transition-opacity duration-200 ${isAskModalOpen ? 'opacity-100' : 'opacity-0'}`}
 onClick={() => { setIsAskModalOpen(false); }}
          aria-hidden="true"
        />
        <section
          role="dialog"
          aria-label={messages.repoPage?.askAboutRepo || 'Ask about this repository'}
          className={`absolute inset-y-0 right-0 flex flex-col bg-[var(--surface-1)] border-l border-[var(--border)] shadow-overlay transition-transform duration-200 ${isAskModalOpen ? 'translate-x-0' : 'translate-x-full'} ${'w-full sm:w-[480px] lg:w-[520px]'}`}
        >
          <div className="h-14 flex-shrink-0 flex items-center justify-between px-4 border-b border-[var(--border)]">
            <h2 className="text-base font-semibold">{messages.repoPage?.askAboutRepo || 'Ask about this repository'}</h2>
            <button
              ref={askCloseRef}
              onClick={() => {
                // Just close the panel without clearing the conversation
                setIsAskModalOpen(false);
              }}
              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] rounded-md p-2"
              aria-label="Close"
            >
              <FaTimes aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 flex min-h-0">
            <div className={`overflow-y-auto p-4 min-h-0 ${'w-full'}`}>
              <Ask
                repoInfo={effectiveRepoInfo}
                provider={selectedProviderState}
                model={selectedModelState}
                isCustomModel={isCustomSelectedModelState}
                customModel={customSelectedModelState}
                language={language}
                onRef={(ref) => (askComponentRef.current = ref)}
              />
            </div>
          </div>
        </section>
      </div>

      <ModelSelectionModal
        isOpen={isModelSelectionModalOpen}
        onClose={() => setIsModelSelectionModalOpen(false)}
        provider={selectedProviderState}
        setProvider={setSelectedProviderState}
        model={selectedModelState}
        setModel={setSelectedModelState}
        isCustomModel={isCustomSelectedModelState}
        setIsCustomModel={setIsCustomSelectedModelState}
        customModel={customSelectedModelState}
        setCustomModel={setCustomSelectedModelState}
        isComprehensiveView={isComprehensiveView}
        setIsComprehensiveView={setIsComprehensiveView}
        showFileFilters={true}
        excludedDirs={modelExcludedDirs}
        setExcludedDirs={setModelExcludedDirs}
        excludedFiles={modelExcludedFiles}
        setExcludedFiles={setModelExcludedFiles}
        includedDirs={modelIncludedDirs}
        setIncludedDirs={setModelIncludedDirs}
        includedFiles={modelIncludedFiles}
        setIncludedFiles={setModelIncludedFiles}
        onApply={confirmRefresh}
        showWikiType={true}
        showTokenInput={effectiveRepoInfo.type !== 'local' && !currentToken} // Show token input if not local and no current token
        repositoryType={effectiveRepoInfo.type as 'github' | 'gitlab' | 'bitbucket'}
      />
    </div>
  );
}
