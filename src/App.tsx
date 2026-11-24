import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Activity, MessageSquare, Monitor, Moon, Sun, ShieldCheck, UserCircle2, Sparkles } from 'lucide-react';
import { auth } from './firebase';
import {
  ProjectRepository,
  TaskRepository,
  UserProfileRepository,
} from './services/firestoreRepository';
import { SEED_PROJECTS, INITIAL_MEMORY_SNAPSHOT } from './data/seedProjects';
import type {
  BatchJobItem,
  FocusModeId,
  LanguageCode,
  MemoryTierSnapshot,
  SmartIngestResult,
  SourceItem,
  StudioProject,
  StudioTab,
  TemplateId,
  ThemePreference,
  UserProfile,
  VideoFormatId,
  VisualStyleId,
} from './types/studio';
import {
  INITIAL_SOURCES,
  createStableId,
  estimateAiUsage,
  getTemplateById,
  resolveEffectiveTheme,
} from './utils/studioEngine';
import { useGatewayRealtime } from './hooks/useGatewayRealtime';
import { TopBar } from './components/TopBar';
import { StudioView } from './components/StudioView';
import { StoryboardView, type StoryboardSubTab } from './components/StoryboardView';
import { ChatOSView } from './components/ChatOSView';
import { BatchQueuePanel } from './components/BatchQueuePanel';
import { AnalyticsView } from './components/AnalyticsView';
import { YppAuditView } from './components/YppAuditView';
import { VaultMemoryView } from './components/VaultMemoryView';
import { ChronosForgeView } from './components/ChronosForgeView';
import { MemoryExplorer } from './components/MemoryExplorer';
import { SourceDrawer } from './components/SourceDrawer';
import { CustomStyleModal } from './components/CustomStyleModal';
import { AuthProfileModal } from './components/AuthProfileModal';

const THEME_STORAGE_KEY = 'edc_theme_preference';

function readStoredTheme(): ThemePreference {
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') {
      return val;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('studio');
  const [storyboardSubTabRequest, setStoryboardSubTabRequest] = useState<
    { tab: StoryboardSubTab; key: number } | undefined
  >(undefined);
  const [themePreference, setThemePreference] = useState<ThemePreference>(readStoredTheme);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true
  );

  const [language, setLanguage] = useState<LanguageCode>('cs');
  const [format, setFormat] = useState<VideoFormatId>('kratky');
  const [style, setStyle] = useState<VisualStyleId>('vystrihovankovy');
  const [customStylePrompt, setCustomStylePrompt] = useState('');
  const [templateId, setTemplateId] = useState<TemplateId>('komercni_makak');
  const [focusMode, setFocusMode] = useState<FocusModeId>('sablony');
  const [topicPrompt, setTopicPrompt] = useState('');
  const [thinkingMode, setThinkingMode] = useState(false);

  const [sources, setSources] = useState<SourceItem[]>(INITIAL_SOURCES);
  const [projects, setProjects] = useState<StudioProject[]>(SEED_PROJECTS);
  const [activeProjectId, setActiveProjectId] = useState<string>(SEED_PROJECTS[0].id);
  const [memory, setMemory] = useState<MemoryTierSnapshot>(INITIAL_MEMORY_SNAPSHOT);
  const [usedTodayTokens, setUsedTodayTokens] = useState<number>(8410);

  const [sourceDrawerOpen, setSourceDrawerOpen] = useState(false);
  const [customStyleOpen, setCustomStyleOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [generatingMode, setGeneratingMode] = useState<'draft' | 'full' | null>(null);
  const [ingestingSmart, setIngestingSmart] = useState(false);
  const [autoShipping, setAutoShipping] = useState(false);
  const [smartIngestResult, setSmartIngestResult] = useState<SmartIngestResult | null>(null);
  const [queuingCurrent, setQueuingCurrent] = useState(false);
  const [queueSuccessMessage, setQueueSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const syncedBatchProjectIds = useRef<Set<string>>(new Set());
  const [realtimeBatch, setRealtimeBatch] = useState<{
    jobs: BatchJobItem[];
    workerRunning: boolean;
    queuePaused: boolean;
  } | null>(null);

  const handleVaultRealtime = useCallback(
    (payload: {
      projects: StudioProject[];
      sources: SourceItem[];
      memory: MemoryTierSnapshot;
      usedTodayTokens: number;
    }) => {
      if (Array.isArray(payload.projects) && payload.projects.length > 0) {
        setProjects((prev) => {
          const map = new Map<string, StudioProject>();
          for (const p of payload.projects) map.set(p.id, p);
          for (const p of prev) {
            if (p.ownerId === user?.uid && !map.has(p.id)) {
              map.set(p.id, p);
            }
          }
          return Array.from(map.values());
        });
      }
      if (Array.isArray(payload.sources)) {
        setSources(payload.sources);
      }
      if (payload.memory) {
        setMemory(payload.memory);
      }
      if (typeof payload.usedTodayTokens === 'number') {
        setUsedTodayTokens(payload.usedTodayTokens);
      }
    },
    [user?.uid]
  );

  const gateway = useGatewayRealtime({
    onVaultUpdated: handleVaultRealtime,
    onBatchUpdated: setRealtimeBatch,
  });

  // Sync OS prefers-color-scheme changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(media.matches);
    const listener = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  // Apply resolved dark/light class to <html>
  const effectiveTheme = resolveEffectiveTheme(themePreference, systemPrefersDark);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', effectiveTheme === 'dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themePreference);
    } catch {
      // Ignore storage failures
    }
  }, [effectiveTheme, themePreference]);

  // Hydrate server vault (sources, memory, local projects & today token count)
  const hydrateVault = useCallback(async () => {
    try {
      const res = await fetch('/api/vault');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.projects) && data.projects.length > 0) {
        if (!user) {
          setProjects(data.projects);
          setActiveProjectId((prev) =>
            data.projects.some((p: StudioProject) => p.id === prev) ? prev : data.projects[0].id
          );
        } else {
          setProjects((prev) => {
            const byId = new Map(prev.map((p) => [p.id, p]));
            for (const vp of data.projects as StudioProject[]) {
              if (!byId.has(vp.id)) {
                byId.set(vp.id, vp);
              }
            }
            return Array.from(byId.values()).sort((a, b) =>
              (b.updatedAt || '').localeCompare(a.updatedAt || '')
            );
          });
        }
      }
      if (Array.isArray(data.sources)) {
        setSources(data.sources);
      }
      if (data.memory) {
        setMemory(data.memory);
      }
      if (typeof data.usedTodayTokens === 'number') {
        setUsedTodayTokens(data.usedTodayTokens);
      }
    } catch {
      // Keep initial seed state if offline
    }
  }, [user]);

  useEffect(() => {
    void hydrateVault();
  }, [hydrateVault]);

  // Subscribe to Firebase Auth & User Profile + Firestore Projects
  useEffect(() => {
    let unsubProjects: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (unsubProjects) {
        unsubProjects();
        unsubProjects = null;
      }

      if (!firebaseUser) {
        setUserProfile(null);
        return;
      }

      try {
        let loaded = await UserProfileRepository.getProfile(firebaseUser.uid);
        if (!loaded) {
          await UserProfileRepository.saveProfile(
            {
              uid: firebaseUser.uid,
              displayName: firebaseUser.displayName || 'Tvůrce',
              email: firebaseUser.email || '',
              avatarDataUrl: firebaseUser.photoURL || undefined,
              preferredStyle: style,
              defaultFormat: format,
              language,
              themePreference,
            },
            true
          );
          loaded = await UserProfileRepository.getProfile(firebaseUser.uid);
        }
        if (loaded) {
          setUserProfile(loaded);
          setStyle(loaded.preferredStyle);
          setFormat(loaded.defaultFormat);
          setLanguage(loaded.language);
          setThemePreference(loaded.themePreference);
        }
      } catch (err) {
        console.error('Failed to load/initialize user profile:', err);
      }

      unsubProjects = ProjectRepository.subscribeUserProjects(firebaseUser.uid, (cloudProjects) => {
        if (cloudProjects.length > 0) {
          setProjects((prev) => {
            const byId = new Map<string, StudioProject>();
            for (const p of cloudProjects) byId.set(p.id, p);
            for (const p of prev) {
              if (!byId.has(p.id)) byId.set(p.id, p);
            }
            return Array.from(byId.values());
          });
          setActiveProjectId((prev) => prev || cloudProjects[0].id);
        }
      });
    });

    return () => {
      unsubAuth();
      if (unsubProjects) unsubProjects();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? SEED_PROJECTS[0];

  const usage = estimateAiUsage({
    format,
    focusMode,
    thinkingMode,
    sources,
    usedTodayTokens,
  });

  function handleSelectTemplate(id: TemplateId) {
    setTemplateId(id);
    const tpl = getTemplateById(id);
    setFormat(tpl.recommendedFormat);
    setStyle(tpl.recommendedStyle);
    if (id === 'expertni_panel') {
      setFocusMode('expertni_panel');
    } else if (id === 'viral_meme_factory') {
      setFocusMode('madlipz_cz');
    }
  }

  function handleResetDefaults() {
    setLanguage(userProfile?.language ?? 'cs');
    setFormat(userProfile?.defaultFormat ?? 'kratky');
    setStyle(userProfile?.preferredStyle ?? 'vystrihovankovy');
    setTemplateId('komercni_makak');
    setFocusMode('sablony');
    setTopicPrompt('');
    setThinkingMode(false);
    setSmartIngestResult(null);
    setErrorMessage(null);
  }

  function handleNewProject() {
    handleResetDefaults();
    setActiveTab('studio');
  }

  async function handleThemeChange(nextTheme: ThemePreference) {
    setThemePreference(nextTheme);
    if (user && userProfile) {
      try {
        await UserProfileRepository.saveProfile(
          {
            uid: user.uid,
            displayName: userProfile.displayName,
            email: user.email || userProfile.email,
            avatarDataUrl: userProfile.avatarDataUrl,
            preferredStyle: userProfile.preferredStyle,
            defaultFormat: userProfile.defaultFormat,
            language: userProfile.language,
            themePreference: nextTheme,
          },
          false
        );
        setUserProfile((prev) => (prev ? { ...prev, themePreference: nextTheme } : prev));
      } catch (err) {
        console.error('Failed to sync theme preference to Firestore:', err);
      }
    }
  }

  async function handleSaveProfileSettings(draft: {
    displayName: string;
    avatarDataUrl?: string;
    preferredStyle: VisualStyleId;
    defaultFormat: VideoFormatId;
    language: LanguageCode;
    themePreference: ThemePreference;
  }) {
    setStyle(draft.preferredStyle);
    setFormat(draft.defaultFormat);
    setLanguage(draft.language);
    setThemePreference(draft.themePreference);

    if (user) {
      await UserProfileRepository.saveProfile(
        {
          uid: user.uid,
          displayName: draft.displayName,
          email: user.email || '',
          avatarDataUrl: draft.avatarDataUrl,
          preferredStyle: draft.preferredStyle,
          defaultFormat: draft.defaultFormat,
          language: draft.language,
          themePreference: draft.themePreference,
        },
        !userProfile
      );
      const refreshed = await UserProfileRepository.getProfile(user.uid);
      if (refreshed) {
        setUserProfile(refreshed);
      }
    }
  }

  async function handleAddSource(input: {
    title: string;
    kind: SourceItem['kind'];
    uriOrSnippet: string;
  }) {
    const res = await fetch('/api/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Chyba při ukládání zdroje.');
    }
    setSources(data.sources);
  }

  async function handleToggleSource(id: string) {
    setSources((prev) =>
      prev.map((s) => (s.id === id ? { ...s, selected: !s.selected } : s))
    );
    try {
      await fetch('/api/sources/toggle', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
    } catch {
      // Optimistic state already updated
    }
  }

  async function handleDeleteSource(id: string) {
    setSources((prev) => prev.filter((s) => s.id !== id));
    try {
      await fetch(`/api/sources/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      // Ignore transient network failure
    }
  }

  async function handleQueueCurrentTopic() {
    const tpl = getTemplateById(templateId);
    const effectiveTopic = topicPrompt.trim() || tpl.sampleTopics[0];
    setQueuingCurrent(true);
    setErrorMessage(null);
    setQueueSuccessMessage(null);
    try {
      const res = await fetch('/api/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerId: user?.uid ?? 'local_workspace',
          items: [
            {
              title: effectiveTopic.slice(0, 120),
              topicPrompt: effectiveTopic,
              format,
              style,
              templateId,
              language,
              thinkingMode,
              mode: 'full',
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Zařazení do fronty selhalo.');
      }
      setQueueSuccessMessage(`Úloha „${effectiveTopic.slice(0, 60)}“ byla zařazena do sekvenční fronty.`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Nepodařilo se zařadit úlohu do fronty.'
      );
    } finally {
      setQueuingCurrent(false);
    }
  }

  async function handleIngestLiveUrl(rawInput: string) {
    const completed = await gateway.dispatchAndWait({
      taskType: 'smart_ingest',
      label: `Živý ingest: ${rawInput.slice(0, 48)}`,
      payload: { rawInput },
    });
    const result = completed.result?.ingested as SmartIngestResult | undefined;
    if (Array.isArray(completed.result?.sources)) {
      setSources(completed.result.sources as SourceItem[]);
    }
    if (result) {
      setSmartIngestResult(result);
    }
  }

  async function handleGenerate(mode: 'draft' | 'full') {
    setGeneratingMode(mode);
    setErrorMessage(null);
    try {
      const completed = await gateway.dispatchAndWait({
        taskType: 'generate_package',
        label: `${mode === 'draft' ? 'Draft' : 'Produkce'}: ${(topicPrompt || getTemplateById(templateId).title).slice(0, 48)}`,
        payload: {
          mode,
          language,
          format,
          style,
          customStylePrompt: style === 'vlastni' ? customStylePrompt : undefined,
          templateId,
          focusMode,
          topicPrompt,
          thinkingMode,
          sources,
        },
        requestedModel: thinkingMode ? 'gemini-4-carbon' : 'gemini-4-hydrogen',
        allowModelFallback: true,
        maxAttempts: 3,
      });

      const createdRaw = completed.result?.project as StudioProject | undefined;
      if (!createdRaw) {
        throw new Error('Gateway dokončila běh bez vygenerovaného projektu.');
      }
      const created = {
        ...createdRaw,
        ownerId: user?.uid ?? 'local_workspace',
      };
      setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setActiveProjectId(created.id);
      if (typeof completed.result?.usedTodayTokens === 'number') {
        setUsedTodayTokens(completed.result.usedTodayTokens);
      }
      if (completed.result?.memory) {
        setMemory(completed.result.memory as MemoryTierSnapshot);
      }

      if (user) {
        await ProjectRepository.saveProject(user.uid, created);
      }

      setActiveTab('storyboard');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Nepodařilo se vygenerovat výstup.'
      );
    } finally {
      setGeneratingMode(null);
    }
  }

  async function handleIngestSmartInput(rawInput: string, fileName?: string) {
    setIngestingSmart(true);
    setErrorMessage(null);
    try {
      const completed = await gateway.dispatchAndWait({
        taskType: 'smart_ingest',
        label: `Smart Ingest: ${(fileName || rawInput).slice(0, 48)}`,
        payload: { rawInput, fileName },
      });
      const result = completed.result?.ingested as SmartIngestResult | undefined;
      if (!result) {
        throw new Error('Smart Ingest nevrátil výsledek analýzy.');
      }
      setSmartIngestResult(result);
      if (Array.isArray(completed.result?.sources)) {
        setSources(completed.result.sources as SourceItem[]);
      }
      setFormat(result.recommendedFormat);
      setStyle(result.recommendedStyle);
      setTemplateId(result.recommendedTemplate);
      setFocusMode(result.recommendedFocusMode);
      setTopicPrompt(result.suggestedTopic);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Nepodařilo se analyzovat vstup.'
      );
    } finally {
      setIngestingSmart(false);
    }
  }

  async function handleAutoShip(rawInput: string, fileName?: string) {
    setAutoShipping(true);
    setErrorMessage(null);
    try {
      const completed = await gateway.dispatchAndWait({
        taskType: 'auto_ship',
        label: `Auto-Ship: ${(fileName || rawInput || topicPrompt || 'Nové video').slice(0, 48)}`,
        payload: {
          rawInput: rawInput.trim() || undefined,
          fileName,
          autoRoute: true,
          language,
          format,
          style,
          customStylePrompt: style === 'vlastni' ? customStylePrompt : undefined,
          templateId,
          focusMode,
          topicPrompt,
          thinkingMode,
          sources,
        },
        requestedModel: thinkingMode ? 'gemini-4-carbon' : 'gemini-4-hydrogen',
        allowModelFallback: true,
        maxAttempts: 3,
      });

      if (completed.result?.ingested) {
        setSmartIngestResult(completed.result.ingested as SmartIngestResult);
      }
      if (Array.isArray(completed.result?.sources)) {
        setSources(completed.result.sources as SourceItem[]);
      }

      const createdRaw = completed.result?.project as StudioProject | undefined;
      if (!createdRaw) {
        throw new Error('Auto-Ship nedodal výsledný projekt.');
      }
      const created = {
        ...createdRaw,
        ownerId: user?.uid ?? 'local_workspace',
      };
      setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setActiveProjectId(created.id);
      if (typeof completed.result?.usedTodayTokens === 'number') {
        setUsedTodayTokens(completed.result.usedTodayTokens);
      }
      if (completed.result?.memory) {
        setMemory(completed.result.memory as MemoryTierSnapshot);
      }

      if (user) {
        await ProjectRepository.saveProject(user.uid, created);
      }

      setActiveTab('storyboard');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'All-in-One Auto-Ship selhal.'
      );
    } finally {
      setAutoShipping(false);
    }
  }

  async function handleUpdateProject(updated: StudioProject) {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    try {
      await fetch(`/api/vault/projects/${encodeURIComponent(updated.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      });
      if (user) {
        await ProjectRepository.saveProject(user.uid, updated);
      }
    } catch {
      // Optimistic state preserved
    }
  }

  function handleProjectCreated(createdRaw: StudioProject) {
    const created: StudioProject = {
      ...createdRaw,
      ownerId: user?.uid ?? 'local_workspace',
    };
    setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
    setActiveProjectId(created.id);
    if (user) {
      void ProjectRepository.saveProject(user.uid, created);
    }
    setActiveTab('storyboard');
  }

  async function handleCloneProject(sourceProject: StudioProject) {
    const cloned: StudioProject = {
      ...sourceProject,
      id: createStableId('proj'),
      title: `${sourceProject.title} (Kopie)`,
      createdAt: new Date().toISOString(),
      ownerId: user?.uid ?? 'local_workspace',
    };
    setProjects((prev) => [cloned, ...prev]);
    setActiveProjectId(cloned.id);
    try {
      await fetch(`/api/vault/projects/${encodeURIComponent(cloned.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cloned),
      });
      if (user) {
        await ProjectRepository.saveProject(user.uid, cloned);
      }
    } catch {
      // Optimistic copy preserved
    }
  }

  async function handleDeleteProject(id: string) {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (activeProjectId === id && next.length > 0) {
        setActiveProjectId(next[0].id);
      }
      return next;
    });
    try {
      await fetch(`/api/vault/projects/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (user) {
        await ProjectRepository.deleteProject(user.uid, id);
      }
    } catch {
      // Ignore
    }
  }

  const syncBatchCompletions = useCallback(async () => {
    try {
      const res = await fetch('/api/vault');
      if (!res.ok) return;
      const data = await res.json();
      const serverProjects = Array.isArray(data.projects) ? (data.projects as StudioProject[]) : [];
      if (serverProjects.length > 0) {
        setProjects((prev) => {
          const map = new Map<string, StudioProject>();
          for (const p of serverProjects) map.set(p.id, p);
          for (const p of prev) if (!map.has(p.id)) map.set(p.id, p);
          return Array.from(map.values());
        });
      }
      if (typeof data.usedTodayTokens === 'number') {
        setUsedTodayTokens(data.usedTodayTokens);
      }
      if (user && Array.isArray(data.batchQueue)) {
        for (const job of data.batchQueue) {
          if (job.ownerId === user.uid) {
            await TaskRepository.saveTask(user.uid, {
              id: job.id,
              ownerId: user.uid,
              projectId: job.resultProjectId || job.projectId,
              title: job.title,
              status: job.status,
            });
            if (
              job.status === 'completed' &&
              job.resultProjectId &&
              !syncedBatchProjectIds.current.has(job.resultProjectId)
            ) {
              const completedProj = serverProjects.find((p) => p.id === job.resultProjectId);
              if (completedProj) {
                syncedBatchProjectIds.current.add(job.resultProjectId);
                await ProjectRepository.saveProject(user.uid, {
                  ...completedProj,
                  ownerId: user.uid,
                });
              }
            }
          }
        }
      }
    } catch {
      // Ignore transient polling error
    }
  }, [user]);

  const avatarSrc = userProfile?.avatarDataUrl ?? user?.photoURL ?? undefined;
  const accountLabel = userProfile?.displayName ?? user?.displayName ?? 'Přihlásit se / Profil';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0E14] dark:text-slate-100 transition-colors">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewProject={handleNewProject}
      />

      {/* Workspace Utility Strip: Theme toggle (System/Light/Dark), YPP & Gateway shortcuts, Account/Profile */}
      <div className="border-b border-slate-200 dark:border-white/[0.06] bg-white/70 dark:bg-[#0F131C]/80">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('ypp')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                activeTab === 'ypp'
                  ? 'border-blue-500 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-300 hover:border-blue-500/40'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span className="tabular-nums">YPP Audit ({activeProject.yppAudit.score}/100)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap ${
                activeTab === 'analytics'
                  ? 'border-blue-500 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-300 hover:border-blue-500/40'
              }`}
            >
              <Activity
                className={`h-3.5 w-3.5 ${
                  gateway.transport === 'websocket' || gateway.transport === 'sse'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-500'
                }`}
                aria-hidden="true"
              />
              <span>
                Gateway:{' '}
                {gateway.transport === 'websocket'
                  ? 'WS Live'
                  : gateway.transport === 'sse'
                    ? 'SSE Live'
                    : 'Spojení…'}
                {gateway.activeRuns.length > 0 ? ` (${gateway.activeRuns.length})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'chat'
                  ? 'border-blue-500/45 bg-blue-600/15 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-300 hover:border-blue-500/40'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>ChatOS</span>
              {(activeProject.chatMessages?.length ?? 0) > 0 && (
                <span className="font-mono text-[10px] opacity-80">
                  ({activeProject.chatMessages?.length})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('chronos')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'chronos'
                  ? 'border-indigo-500/50 bg-indigo-600/20 text-indigo-700 dark:text-indigo-300 font-semibold'
                  : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-300 hover:border-indigo-500/40'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
              <span>ChronosForge</span>
            </button>

            <span className="hidden lg:inline text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
              Aktivní projekt: {activeProject.title}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Theme toggle: System / Light / Dark */}
            <div
              role="group"
              aria-label="Barevný motiv aplikace"
              className="inline-flex items-center rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#131822] p-0.5"
            >
              <button
                type="button"
                onClick={() => void handleThemeChange('system')}
                aria-pressed={themePreference === 'system'}
                title="Podle systému"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  themePreference === 'system'
                    ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Monitor className="h-3 w-3" aria-hidden="true" />
                <span className="hidden sm:inline">Systém</span>
              </button>
              <button
                type="button"
                onClick={() => void handleThemeChange('light')}
                aria-pressed={themePreference === 'light'}
                title="Světlý režim"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  themePreference === 'light'
                    ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Sun className="h-3 w-3" aria-hidden="true" />
                <span>Světlý</span>
              </button>
              <button
                type="button"
                onClick={() => void handleThemeChange('dark')}
                aria-pressed={themePreference === 'dark'}
                title="Tmavý režim"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  themePreference === 'dark'
                    ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Moon className="h-3 w-3" aria-hidden="true" />
                <span>Tmavý</span>
              </button>
            </div>

            {/* Auth / Profile trigger */}
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#131822] px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 transition-colors whitespace-nowrap"
            >
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={accountLabel}
                  className="h-4 w-4 rounded-full object-cover"
                />
              ) : (
                <UserCircle2 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              )}
              <span className="max-w-[140px] truncate">
                {authReady ? accountLabel : 'Účet…'}
              </span>
            </button>
          </div>
        </div>
      </div>

      <main className="flex-1">
        {activeTab === 'studio' && (
          <StudioView
            language={language}
            onChangeLanguage={setLanguage}
            format={format}
            onChangeFormat={setFormat}
            style={style}
            onChangeStyle={setStyle}
            customStylePrompt={customStylePrompt}
            onOpenCustomStyle={() => setCustomStyleOpen(true)}
            templateId={templateId}
            onSelectTemplate={handleSelectTemplate}
            focusMode={focusMode}
            onChangeFocusMode={setFocusMode}
            topicPrompt={topicPrompt}
            onChangeTopicPrompt={setTopicPrompt}
            thinkingMode={thinkingMode}
            onToggleThinkingMode={() => setThinkingMode((v) => !v)}
            sources={sources}
            onOpenSources={() => setSourceDrawerOpen(true)}
            usage={usage}
            generatingMode={generatingMode}
            ingestingSmart={ingestingSmart}
            autoShipping={autoShipping}
            activeGatewayRun={
              gateway.activeRuns.find(
                (r) => r.taskType === 'generate_package' || r.taskType === 'auto_ship'
              ) ?? null
            }
            smartIngestResult={smartIngestResult}
            queuingCurrent={queuingCurrent}
            queueSuccessMessage={queueSuccessMessage}
            errorMessage={errorMessage}
            onClearError={() => setErrorMessage(null)}
            onResetDefaults={handleResetDefaults}
            onGenerate={handleGenerate}
            onIngestSmartInput={handleIngestSmartInput}
            onAutoShip={handleAutoShip}
            onQueueCurrent={handleQueueCurrentTopic}
            onOpenBatchQueue={() => {
              setQueueSuccessMessage(null);
              setActiveTab('batch');
            }}
          />
        )}

        {activeTab === 'storyboard' && (
          <StoryboardView
            project={activeProject}
            requestedSubTab={storyboardSubTabRequest}
            onUpdateProject={handleUpdateProject}
            onGoToYpp={() => setActiveTab('ypp')}
            onGoToChat={() => setActiveTab('chat')}
            onDispatchAndWait={gateway.dispatchAndWait}
          />
        )}

        {activeTab === 'chat' && (
          <ChatOSView
            project={activeProject}
            sources={sources}
            thinkingMode={thinkingMode}
            transport={gateway.transport}
            wsPingMs={gateway.wsPingMs}
            wsSendCount={gateway.wsSendCount}
            messagesReceived={gateway.messagesReceived}
            chatStream={gateway.chatStream}
            onUpdateProject={handleUpdateProject}
            onSendChatWs={gateway.sendChatMessageWs}
            onCancelChatWs={gateway.cancelChatStreamWs}
            onClearChatWs={gateway.clearChatHistoryWs}
            onOpenStoryboard={() => {
              setStoryboardSubTabRequest({ tab: 'rezie', key: Date.now() });
              setActiveTab('storyboard');
            }}
            onOpenVideoStudio={() => {
              setStoryboardSubTabRequest({ tab: 'veo_wan_studio', key: Date.now() });
              setActiveTab('storyboard');
            }}
          />
        )}

        {activeTab === 'batch' && (
          <BatchQueuePanel
            ownerId={user?.uid ?? 'local_workspace'}
            defaultLanguage={language}
            defaultFormat={format}
            defaultStyle={style}
            defaultTemplateId={templateId}
            studioFocusMode={focusMode}
            studioTopicPrompt={topicPrompt}
            sources={sources}
            usedTodayTokens={usedTodayTokens}
            realtimeBatch={realtimeBatch}
            gatewayTransport={gateway.transport}
            onSyncCompleted={syncBatchCompletions}
            onOpenProject={(projId) => {
              setActiveProjectId(projId);
              setActiveTab('storyboard');
            }}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView
            runs={gateway.runs}
            modelProbes={gateway.modelProbes}
            transport={gateway.transport}
            probingModels={gateway.probingModels}
            wsPingMs={gateway.wsPingMs}
            wsPingHistory={gateway.wsPingHistory}
            lastHeartbeatAt={gateway.lastHeartbeatAt}
            reconnectCount={gateway.reconnectCount}
            messagesReceived={gateway.messagesReceived}
            projects={projects}
            activeProjectId={activeProject.id}
            onTriggerPing={gateway.triggerPing}
            onProbeModels={gateway.probeModels}
            onDispatchRun={gateway.dispatchRun}
            onRetryRun={gateway.retryRun}
            onCancelRun={gateway.cancelRun}
            onClearFinishedRuns={gateway.clearFinishedRuns}
            onOpenProject={(projId) => {
              setActiveProjectId(projId);
              setActiveTab('storyboard');
            }}
          />
        )}

        {activeTab === 'ypp' && (
          <YppAuditView
            project={activeProject}
            onUpdateProject={handleUpdateProject}
            onProjectCreated={handleProjectCreated}
            onDispatchAndWait={gateway.dispatchAndWait}
          />
        )}

        {activeTab === 'vault' && (
          <VaultMemoryView
            projects={projects}
            activeProjectId={activeProject.id}
            memory={memory}
            onLoadProject={(proj) => {
              setActiveProjectId(proj.id);
              setActiveTab('storyboard');
            }}
            onDeleteProject={handleDeleteProject}
            onCloneProject={handleCloneProject}
            onUpdateMemory={setMemory}
            onDispatchAndWait={gateway.dispatchAndWait}
          />
        )}

        {activeTab === 'chronos' && (
          <ChronosForgeView
            activeProject={activeProject}
            onUpdateProject={handleUpdateProject}
            onOpenStoryboard={() => setActiveTab('storyboard')}
          />
        )}

        {activeTab === 'memory' && (
          <MemoryExplorer
            activeProject={activeProject}
            onUpdateProject={handleUpdateProject}
            onOpenStoryboard={() => setActiveTab('storyboard')}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-white/[0.06] py-4 px-4 sm:px-6 text-center text-xs text-slate-500">
        EDC-VideoNexus · Osobní AI video studio pro pipeline wedikcz/video a pravidla YPP 2025–2027
      </footer>

      <SourceDrawer
        open={sourceDrawerOpen}
        sources={sources}
        onClose={() => setSourceDrawerOpen(false)}
        onToggleSource={handleToggleSource}
        onAddSource={handleAddSource}
        onIngestLiveUrl={handleIngestLiveUrl}
        onDeleteSource={handleDeleteSource}
      />

      <CustomStyleModal
        open={customStyleOpen}
        initialPrompt={customStylePrompt}
        onClose={() => setCustomStyleOpen(false)}
        onSave={setCustomStylePrompt}
      />

      <AuthProfileModal
        open={profileModalOpen}
        user={user}
        profile={userProfile}
        currentTheme={themePreference}
        currentStyle={style}
        currentFormat={format}
        currentLanguage={language}
        onClose={() => setProfileModalOpen(false)}
        onSaveProfile={handleSaveProfileSettings}
      />
    </div>
  );
}
