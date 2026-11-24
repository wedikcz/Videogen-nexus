import { useState } from 'react';
import { chronosApi } from '../services/chronosApi';
import {
  ArrowUpRight,
  BookOpen,
  Bot,
  Camera,
  Clock,
  Edit3,
  Film,
  Globe,
  HardDrive,
  KeyRound,
  Lock,
  MapPin,
  Package,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Video,
  Wand2,
  XCircle,
} from 'lucide-react';
import type {
  AIAgentInstance,
  AssetItem,
  AuditLogEntry,
  ChronosCharacter,
  ChronosPromptTemplate,
  ChronosShot,
  ChronosStoryArc,
  GenerationJob,
  GPUWorkerNode,
  LoreEntry,
  PromptScoreBreakdown,
  SecurityUserContext,
  VideoProviderType,
  WorldModel,
  WorldObject,
  ProductionReasoningTrace,
} from '../types/chronos';

// ==========================================
// 1. WORLDS PANEL
// ==========================================
interface ChronosWorldsPanelProps {
  worlds: WorldModel[];
  onCreateWorld: (payload: {
    name: string;
    genre: WorldModel['genre'];
    description: string;
    physicsRules: string;
  }) => Promise<void>;
  onAddLocation: (
    worldId: string,
    loc: { name: string; lightingType: string; architecturalStyle: string; climate: string }
  ) => Promise<void>;
  onAddLore: (
    worldId: string,
    lore: { title: string; category: LoreEntry['category']; canonStatus: LoreEntry['canonStatus']; content: string }
  ) => Promise<void>;
  onAddObject: (
    worldId: string,
    obj: { name: string; category: WorldObject['category']; consistencyPromptToken: string }
  ) => Promise<void>;
  onAddTimelineEvent: (
    worldId: string,
    evt: { worldEra: string; yearIndex: number; title: string; eventSummary: string }
  ) => Promise<void>;
  onUseWorldInGenerator: (worldId: string, locationId?: string) => void;
}

export function ChronosWorldsPanel({
  worlds,
  onCreateWorld,
  onAddLocation,
  onAddLore,
  onAddObject,
  onAddTimelineEvent,
  onUseWorldInGenerator,
}: ChronosWorldsPanelProps) {
  const [showNewWorldForm, setShowNewWorldForm] = useState(false);
  const [newWorldName, setNewWorldName] = useState('');
  const [newWorldGenre, setNewWorldGenre] = useState<WorldModel['genre']>('cyberpunk');
  const [newWorldDesc, setNewWorldDesc] = useState('');
  const [newWorldPhysics, setNewWorldPhysics] = useState('');

  // Per-world sub-entity inline drawer
  const [activeToolWorldId, setActiveToolWorldId] = useState<string | null>(null);
  const [activeEntityTab, setActiveEntityTab] = useState<'location' | 'lore' | 'object' | 'timeline'>('location');

  const [locName, setLocName] = useState('');
  const [locLight, setLocLight] = useState('2700K sodíkové lampy + chladné LED odlesky');
  const [locArch, setLocArch] = useState('Průmyslový brutalismus a optická kabeláž');

  const [loreTitle, setLoreTitle] = useState('');
  const [loreCanon, setLoreCanon] = useState<LoreEntry['canonStatus']>('immutable_canon');
  const [loreContent, setLoreContent] = useState('');

  const [objName, setObjName] = useState('');
  const [objCategory, setObjCategory] = useState<WorldObject['category']>('prop');
  const [objToken, setObjToken] = useState('');

  const [tlEra, setTlEra] = useState('Glitch Éra');
  const [tlYear, setTlYear] = useState(2185);
  const [tlTitle, setTlTitle] = useState('');
  const [tlSummary, setTlSummary] = useState('');

  async function submitWorld(e: React.FormEvent) {
    e.preventDefault();
    if (!newWorldName.trim()) return;
    await onCreateWorld({
      name: newWorldName.trim(),
      genre: newWorldGenre,
      description: newWorldDesc.trim(),
      physicsRules: newWorldPhysics.trim(),
    });
    setNewWorldName('');
    setNewWorldDesc('');
    setNewWorldPhysics('');
    setShowNewWorldForm(false);
  }

  async function submitSubEntity(e: React.FormEvent, worldId: string) {
    e.preventDefault();
    if (activeEntityTab === 'location' && locName.trim()) {
      await onAddLocation(worldId, {
        name: locName.trim(),
        lightingType: locLight.trim(),
        architecturalStyle: locArch.trim(),
        climate: 'Mírný déšť, atmosférická mlha',
      });
      setLocName('');
    } else if (activeEntityTab === 'lore' && loreTitle.trim()) {
      await onAddLore(worldId, {
        title: loreTitle.trim(),
        category: 'technology',
        canonStatus: loreCanon,
        content: loreContent.trim() || 'Pravidlo zapsáno do neměnného kánonu.',
      });
      setLoreTitle('');
      setLoreContent('');
    } else if (activeEntityTab === 'object' && objName.trim()) {
      await onAddObject(worldId, {
        name: objName.trim(),
        category: objCategory,
        consistencyPromptToken: objToken.trim() || `${objName.trim()}, consistent prop anchor`,
      });
      setObjName('');
      setObjToken('');
    } else if (activeEntityTab === 'timeline' && tlTitle.trim()) {
      await onAddTimelineEvent(worldId, {
        worldEra: tlEra.trim() || 'Současná éra',
        yearIndex: tlYear,
        title: tlTitle.trim(),
        eventSummary: tlSummary.trim() || 'Klíčová změna stavu světa.',
      });
      setTlTitle('');
      setTlSummary('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            World Engine: Modely, Lokace, Kánon & Časová osa
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Persistentní světové zákony, lokace, rekvizity a neměnný kánon propojený přímo s Generátorem.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewWorldForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Přidat Svět</span>
        </button>
      </div>

      {showNewWorldForm && (
        <form
          onSubmit={(e) => void submitWorld(e)}
          className="rounded-xl border border-indigo-500/30 bg-white dark:bg-[#121622] p-5 space-y-3"
        >
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Nový světový model pro World Engine
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              value={newWorldName}
              onChange={(e) => setNewWorldName(e.target.value)}
              placeholder="Název světa (např. Orbital Prague 2099)"
              className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <select
              value={newWorldGenre}
              onChange={(e) => setNewWorldGenre(e.target.value as WorldModel['genre'])}
              className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="cyberpunk">Cyberpunk</option>
              <option value="tech_satire">Tech Satire</option>
              <option value="hard_scifi">Hard Sci-Fi</option>
              <option value="dark_fantasy">Dark Fantasy</option>
              <option value="documentary">Documentary</option>
            </select>
          </div>
          <input
            type="text"
            value={newWorldDesc}
            onChange={(e) => setNewWorldDesc(e.target.value)}
            placeholder="Popis prostředí a estetiky světa…"
            className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={newWorldPhysics}
            onChange={(e) => setNewWorldPhysics(e.target.value)}
            placeholder="Fyzikální a světelná pravidla (např. 2700K praktické světlo)…"
            className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewWorldForm(false)}
              className="rounded-lg px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400"
            >
              Zrušit
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Uložit Svět
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {worlds.map((world) => {
          const isEditingThis = activeToolWorldId === world.id;
          return (
            <div
              key={world.id}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 shadow-xs space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                    <span className="uppercase font-semibold text-indigo-700 dark:text-indigo-400">
                      {world.genre}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{world.locations.length} lokací</span>
                    <span aria-hidden="true">·</span>
                    <span>{world.loreArchive.length} kánonů</span>
                  </div>
                  <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                    {world.name}
                  </h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveToolWorldId(isEditingThis ? null : world.id)}
                    className="rounded-lg border border-slate-300 dark:border-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 whitespace-nowrap shrink-0"
                  >
                    {isEditingThis ? 'Zavřít editor' : '+ Doplnit svět'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUseWorldInGenerator(world.id, world.locations[0]?.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
                  >
                    <Video className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Do Generátoru</span>
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300">{world.description}</p>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 border-t border-slate-200 dark:border-white/10 pt-3 text-xs">
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Atmosféra & Tón:</span>
                  <p className="text-slate-800 dark:text-slate-200 font-medium">{world.atmosphereTone}</p>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Fyzikální pravidla:</span>
                  <p className="text-slate-800 dark:text-slate-200 font-medium">{world.physicsRules}</p>
                </div>
              </div>

              {/* Inline Sub-Entity Creator Drawer */}
              {isEditingThis && (
                <form
                  onSubmit={(e) => void submitSubEntity(e, world.id)}
                  className="rounded-lg border border-indigo-500/30 bg-slate-50 dark:bg-[#0E121B] p-4 space-y-3"
                >
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'location', label: 'Lokace', icon: MapPin },
                        { id: 'lore', label: 'Kánon / Lore', icon: BookOpen },
                        { id: 'object', label: 'Rekvizita', icon: Package },
                        { id: 'timeline', label: 'Časová osa', icon: Clock },
                      ] as const
                    ).map((t) => {
                      const Icon = t.icon;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setActiveEntityTab(t.id)}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                            activeEntityTab === t.id
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white dark:bg-[#121622] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10'
                          }`}
                        >
                          <Icon className="h-3 w-3" aria-hidden="true" />
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {activeEntityTab === 'location' && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        required
                        value={locName}
                        onChange={(e) => setLocName(e.target.value)}
                        placeholder="Název lokace (např. Stanice Vltavská)"
                        className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={locLight}
                        onChange={(e) => setLocLight(e.target.value)}
                        placeholder="Typ osvětlení"
                        className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={locArch}
                        onChange={(e) => setLocArch(e.target.value)}
                        placeholder="Architektonický styl"
                        className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}

                  {activeEntityTab === 'lore' && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          required
                          value={loreTitle}
                          onChange={(e) => setLoreTitle(e.target.value)}
                          placeholder="Název kánonového pravidla"
                          className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <select
                          value={loreCanon}
                          onChange={(e) => setLoreCanon(e.target.value as LoreEntry['canonStatus'])}
                          className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        >
                          <option value="immutable_canon">Immutable Canon (Neměnné)</option>
                          <option value="soft_canon">Soft Canon</option>
                          <option value="rumor">Rumor</option>
                        </select>
                      </div>
                      <input
                        type="text"
                        value={loreContent}
                        onChange={(e) => setLoreContent(e.target.value)}
                        placeholder="Pravidlo nebo historická událost…"
                        className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}

                  {activeEntityTab === 'object' && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        required
                        value={objName}
                        onChange={(e) => setObjName(e.target.value)}
                        placeholder="Název rekvizity (např. Holo-čtečka K4)"
                        className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <select
                        value={objCategory}
                        onChange={(e) => setObjCategory(e.target.value as WorldObject['category'])}
                        className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="prop">Rekvizita (Prop)</option>
                        <option value="artifact">Artefakt</option>
                        <option value="vehicle">Vozidlo</option>
                        <option value="weapon">Zbraň / Nástroj</option>
                        <option value="structure">Struktura</option>
                      </select>
                      <input
                        type="text"
                        value={objToken}
                        onChange={(e) => setObjToken(e.target.value)}
                        placeholder="Prompt token pro zachování vzhledu"
                        className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}

                  {activeEntityTab === 'timeline' && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <input
                        type="text"
                        value={tlEra}
                        onChange={(e) => setTlEra(e.target.value)}
                        placeholder="Éra"
                        className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="number"
                        value={tlYear}
                        onChange={(e) => setTlYear(Number(e.target.value) || 2184)}
                        placeholder="Rok"
                        className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        required
                        value={tlTitle}
                        onChange={(e) => setTlTitle(e.target.value)}
                        placeholder="Název události"
                        className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={tlSummary}
                        onChange={(e) => setTlSummary(e.target.value)}
                        placeholder="Dopad události na stav světa…"
                        className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                    >
                      Uložit do světa
                    </button>
                  </div>
                </form>
              )}

              {/* Locations, Objects, Timeline Overview */}
              <div className="space-y-3 border-t border-slate-200 dark:border-white/10 pt-3 text-xs">
                <div>
                  <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                    Lokace ({world.locations.length})
                  </h4>
                  <ul className="space-y-1.5">
                    {world.locations.map((loc) => (
                      <li
                        key={loc.id}
                        className="flex items-center justify-between gap-2 rounded bg-slate-50 dark:bg-[#0E121B] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-indigo-700 dark:text-indigo-400 truncate">
                            {loc.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {loc.lightingType}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onUseWorldInGenerator(world.id, loc.id)}
                          className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
                        >
                          Generovat zde
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                {world.objects.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                      Kánonové rekvizity ({world.objects.length})
                    </h4>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                      {world.objects.map((obj) => (
                        <div key={obj.id}>
                          <span className="font-semibold">{obj.name}</span> ·{' '}
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            {obj.consistencyPromptToken}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {world.timeline.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                      Časová osa ({world.timeline.length})
                    </h4>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                      {world.timeline.map((t) => (
                        <div key={t.id} className="tabular-nums">
                          <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                            {t.yearIndex}
                          </span>{' '}
                          · <span className="font-medium">{t.title}</span> — {t.eventSummary}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ==========================================
// 2. CHARACTERS PANEL
// ==========================================
interface ChronosCharactersPanelProps {
  characters: ChronosCharacter[];
  worlds: WorldModel[];
  onSaveCharacter: (payload: Partial<ChronosCharacter> & { name: string }) => Promise<void>;
  onAddCharacterMemory: (
    characterId: string,
    entry: { eventReference: string; emotionalImpression: string; impactOnMotivation: string }
  ) => Promise<void>;
  onLockInGenerator: (character: ChronosCharacter) => void;
}

export function ChronosCharactersPanel({
  characters,
  worlds,
  onSaveCharacter,
  onAddCharacterMemory,
  onLockInGenerator,
}: ChronosCharactersPanelProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [role, setRole] = useState<ChronosCharacter['role']>('specialist');
  const [archetype, setArchetype] = useState('');
  const [backstory, setBackstory] = useState('');
  const [facialStructure, setFacialStructure] = useState('');
  const [signatureOutfit, setSignatureOutfit] = useState('');
  const [seedAnchor, setSeedAnchor] = useState(7741029);
  const [accent, setAccent] = useState('Čeština — precizní studiový projev');

  const [memoryCharId, setMemoryCharId] = useState<string | null>(null);
  const [memEvent, setMemEvent] = useState('');
  const [memEmotion, setMemEmotion] = useState('Analytický klid');

  function openNewForm() {
    setEditingId(undefined);
    setName('');
    setRole('specialist');
    setArchetype('The Autonomous Strategist');
    setBackstory('');
    setFacialStructure('');
    setSignatureOutfit('');
    setSeedAnchor(Math.floor(1000000 + Math.random() * 8999999));
    setShowForm(true);
  }

  function openEditForm(c: ChronosCharacter) {
    setEditingId(c.id);
    setName(c.name);
    setRole(c.role);
    setArchetype(c.archetype);
    setBackstory(c.backstory);
    setFacialStructure(c.appearance.facialStructure);
    setSignatureOutfit(c.appearance.signatureOutfit);
    setSeedAnchor(c.appearance.seedAnchor);
    setAccent(c.voice.accent);
    setShowForm(true);
  }

  async function submitCharacter(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const existing = editingId ? characters.find((c) => c.id === editingId) : undefined;
    await onSaveCharacter({
      ...existing,
      id: editingId,
      worldId: existing?.worldId || worlds[0]?.id || 'world_aethelgard',
      name: name.trim(),
      role,
      archetype: archetype.trim() || 'Character Specialist',
      backstory: backstory.trim() || 'Ukotvená postava v ChronosForge Character Bible.',
      appearance: {
        seedAnchor,
        facialStructure: facialStructure.trim() || 'Výrazné filmové rysy, stabilní pohled',
        hairStyleAndColor: existing?.appearance.hairStyleAndColor || 'Přírodní struktura',
        eyeColor: existing?.appearance.eyeColor || 'Hluboká jantarová',
        signatureOutfit: signatureOutfit.trim() || 'Minimalistický technický kabát',
        accessories: existing?.appearance.accessories || ['Studijní mikrofon'],
        referenceImageUrls: existing?.appearance.referenceImageUrls || [],
        loraTriggerWord: existing?.appearance.loraTriggerWord,
        negativePromptTokens: existing?.appearance.negativePromptTokens || ['blurry eyes', 'plastic skin'],
      },
      voice: {
        voiceModelId: existing?.voice.voiceModelId || 'edc_cz_voice_v1',
        timbre: existing?.voice.timbre || 'authoritative',
        pitchShift: existing?.voice.pitchShift ?? 0,
        paceWpm: existing?.voice.paceWpm ?? 155,
        accent: accent.trim(),
      },
    });
    setShowForm(false);
  }

  async function submitMemory(e: React.FormEvent, charId: string) {
    e.preventDefault();
    if (!memEvent.trim()) return;
    await onAddCharacterMemory(charId, {
      eventReference: memEvent.trim(),
      emotionalImpression: memEmotion.trim(),
      impactOnMotivation: 'Zapsáno do epizodní paměti postavy.',
    });
    setMemEvent('');
    setMemoryCharId(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Character Engine & Seed Identity Lock ({characters.length})
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Zámky tváře, kostýmu, hlasu a persistentní paměť postav napříč scénami.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Nová Postava</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(e) => void submitCharacter(e)}
          className="rounded-xl border border-indigo-500/30 bg-white dark:bg-[#121622] p-5 space-y-3"
        >
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            {editingId ? 'Upravit Character Bible' : 'Vytvořit novou postavu s pevným Seedem'}
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jméno postavy"
              className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as ChronosCharacter['role'])}
              className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="protagonist">Protagonist</option>
              <option value="satirist_glosser">Satirist / Glosser</option>
              <option value="antagonist">Antagonist</option>
              <option value="mentor">Mentor</option>
              <option value="specialist">Specialist</option>
            </select>
            <input
              type="number"
              value={seedAnchor}
              onChange={(e) => setSeedAnchor(Number(e.target.value) || 9481726)}
              placeholder="Seed Anchor"
              className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={archetype}
              onChange={(e) => setArchetype(e.target.value)}
              placeholder="Archetyp postavy"
              className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={accent}
              onChange={(e) => setAccent(e.target.value)}
              placeholder="Hlasový projev & přízvuk"
              className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <input
            type="text"
            value={facialStructure}
            onChange={(e) => setFacialStructure(e.target.value)}
            placeholder="Vizuální struktura tváře (Facial Lock)…"
            className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={signatureOutfit}
            onChange={(e) => setSignatureOutfit(e.target.value)}
            placeholder="Signature kostým…"
            className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={backstory}
            onChange={(e) => setBackstory(e.target.value)}
            placeholder="Krátký backstory postavy…"
            className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400"
            >
              Zrušit
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Uložit postavu
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {characters.map((char) => (
          <div
            key={char.id}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                    Stabilita {char.consistencyScore} %
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Seed {char.appearance.seedAnchor}</span>
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                  {char.name}
                </h3>
                <p className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                  {char.role} · {char.archetype}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditForm(char)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/10 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:border-slate-400"
                >
                  <Edit3 className="h-3 w-3" aria-hidden="true" />
                  <span>Upravit</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLockInGenerator(char)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span>Ukotvit v Generátoru</span>
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">{char.backstory}</p>

            <div className="rounded-lg bg-slate-50 dark:bg-[#0E121B] p-3 text-xs space-y-1.5">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Podoba:</span>{' '}
                <span className="text-slate-800 dark:text-slate-200 font-medium">
                  {char.appearance.facialStructure}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Kostým:</span>{' '}
                <span className="text-slate-800 dark:text-slate-200 font-medium">
                  {char.appearance.signatureOutfit}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Hlas & Rytmus:</span>{' '}
                <span className="text-indigo-700 dark:text-indigo-400 font-mono">
                  {char.voice.accent} ({char.voice.paceWpm} WPM)
                </span>
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Epizodní paměť ({char.memories.length})
                </span>
                <button
                  type="button"
                  onClick={() => setMemoryCharId(memoryCharId === char.id ? null : char.id)}
                  className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  {memoryCharId === char.id ? 'Zavřít' : '+ Přidat vzpomínku'}
                </button>
              </div>

              {memoryCharId === char.id && (
                <form onSubmit={(e) => void submitMemory(e, char.id)} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    required
                    value={memEvent}
                    onChange={(e) => setMemEvent(e.target.value)}
                    placeholder="Nová událost v ději…"
                    className="flex-1 min-w-[180px] rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={memEmotion}
                    onChange={(e) => setMemEmotion(e.target.value)}
                    placeholder="Emoční otisk"
                    className="w-36 rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Zapsat
                  </button>
                </form>
              )}

              {char.memories.slice(0, 2).map((m) => (
                <div key={m.id} className="text-[11px] text-slate-600 dark:text-slate-400">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{m.eventReference}</span>{' '}
                  · {m.emotionalImpression}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ==========================================
// 3. PROMPT STUDIO PANEL
// ==========================================
interface ChronosPromptStudioPanelProps {
  templates: ChronosPromptTemplate[];
  selectedProvider: VideoProviderType;
  optInputPrompt: string;
  onChangeOptInput: (v: string) => void;
  optResult: {
    optimizedPrompt: string;
    negativePrompt: string;
    score: PromptScoreBreakdown;
    explanation: string;
  } | null;
  isOptimizing: boolean;
  onOptimize: () => Promise<void>;
  onSendToGenerator: (promptText: string, negativeText?: string, provider?: VideoProviderType) => void;
}

export function ChronosPromptStudioPanel({
  templates,
  selectedProvider,
  optInputPrompt,
  onChangeOptInput,
  optResult,
  isOptimizing,
  onOptimize,
  onSendToGenerator,
}: ChronosPromptStudioPanelProps) {
  function applyTemplate(tpl: ChronosPromptTemplate) {
    let filled = tpl.templateString;
    for (const ph of tpl.variablePlaceholders) {
      if (ph.includes('CHARACTER')) filled = filled.replaceAll(`{{${ph}}}`, 'Makak Prime');
      else if (ph.includes('LOCATION')) filled = filled.replaceAll(`{{${ph}}}`, 'Neo-Prague Studio Deck');
      else if (ph.includes('PROP')) filled = filled.replaceAll(`{{${ph}}}`, '2700K žlutá lampa a hrnek PROD');
      else filled = filled.replaceAll(`{{${ph}}}`, 'dynamický odhalující pohled kamery');
    }
    onChangeOptInput(filled);
  }

  return (
    <div className="space-y-6">
      {/* Templates Library */}
      {templates.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Knihovna verzovaných šablon ({templates.length})
            </h3>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              1-klik naplnění proměnných
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <strong className="text-slate-900 dark:text-white">{tpl.name}</strong>
                  <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 uppercase">
                    {tpl.targetEngine} · v{tpl.activeVersion}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                  {tpl.templateString}
                </p>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tpl.tags.join(' · ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
                  >
                    Načíst šablonu
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Prompt Optimizer & Scoring Radar */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-6 shadow-xs space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Wand2 className="h-5 w-5 text-indigo-500" aria-hidden="true" />
            <span>Prompt Optimizer & 5-Axis Scoring Radar</span>
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Vkládá optické kotvy aktivního světa a postavy a ověřuje shodu s pravidly YPP.
          </p>
        </div>

        <textarea
          rows={3}
          value={optInputPrompt}
          onChange={(e) => onChangeOptInput(e.target.value)}
          placeholder="Vložte hrubý popis záběru…"
          aria-label="Vstupní prompt k optimalizaci"
          className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] p-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            Cílový Provider: {selectedProvider}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onOptimize()}
              disabled={isOptimizing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {isOptimizing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Optimalizovat & Ohodnotit</span>
            </button>
          </div>
        </div>

        {optResult && (
          <div className="mt-4 rounded-xl border border-indigo-500/30 bg-slate-50 dark:bg-[#0E121B] p-4 text-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                Výsledek optimalizace ({optResult.explanation})
              </span>
              <button
                type="button"
                onClick={() =>
                  onSendToGenerator(optResult.optimizedPrompt, optResult.negativePrompt, selectedProvider)
                }
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Odeslat do Generátoru</span>
              </button>
            </div>

            <p className="font-mono text-slate-900 dark:text-slate-100 bg-white dark:bg-[#121622] p-3 rounded-lg border border-slate-200 dark:border-white/10">
              {optResult.optimizedPrompt}
            </p>
            <p className="font-mono text-rose-700 dark:text-rose-300 bg-white dark:bg-[#121622] p-2.5 rounded-lg border border-slate-200 dark:border-white/10">
              Negative: {optResult.negativePrompt}
            </p>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-center font-mono tabular-nums">
              {[
                { label: 'Vizuální čistota', value: optResult.score.visualClarity },
                { label: 'Plynulost pohybu', value: optResult.score.temporalMotionSafety },
                { label: 'Kontrola tváře', value: optResult.score.characterConsistencyGuard },
                { label: 'YPP Soulad', value: optResult.score.yppPolicySafety },
                { label: 'Celkové Skóre', value: optResult.score.overallScore },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-2.5"
                >
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">{m.label}</span>
                  <strong className="text-sm text-emerald-700 dark:text-emerald-400">{m.value} %</strong>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ==========================================
// 4. SCENES & SHOTS PANEL (with Edit, Delete, Batch Render, Open in Generator)
// ==========================================
interface ChronosScenesPanelProps {
  stories: ChronosStoryArc[];
  allShots: Array<{ storyId: string; actName: string; subsceneTitle: string; shot: ChronosShot }>;
  isDispatching: boolean;
  onRenderShot: (shot: ChronosShot) => Promise<void>;
  onOpenShotInGenerator: (shot: ChronosShot) => void;
  onEditShot: (storyId: string, shotId: string, patch: Partial<ChronosShot>) => Promise<void>;
  onDeleteShot: (storyId: string, shotId: string) => Promise<void>;
  onBatchRenderStory: (storyId: string) => Promise<void>;
  onSyncAllToStoryboard?: () => void;
}

export function ChronosScenesPanel({
  stories,
  allShots,
  isDispatching,
  onRenderShot,
  onOpenShotInGenerator,
  onEditShot,
  onDeleteShot,
  onBatchRenderStory,
  onSyncAllToStoryboard,
}: ChronosScenesPanelProps) {
  const [editingShotId, setEditingShotId] = useState<string | null>(null);
  const [draftPrompt, setDraftPrompt] = useState('');
  const [draftDialogue, setDraftDialogue] = useState('');
  const [draftLighting, setDraftLighting] = useState('');
  const [draftProvider, setDraftProvider] = useState<VideoProviderType>('wan2.2');

  function startEdit(shot: ChronosShot) {
    setEditingShotId(shot.id);
    setDraftPrompt(shot.visualPrompt);
    setDraftDialogue(shot.dialogueScript || '');
    setDraftLighting(shot.lightingCue);
    setDraftProvider(shot.targetProvider);
  }

  async function saveEdit(storyId: string, shotId: string) {
    await onEditShot(storyId, shotId, {
      visualPrompt: draftPrompt,
      dialogueScript: draftDialogue,
      lightingCue: draftLighting,
      targetProvider: draftProvider,
    });
    setEditingShotId(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Scene Engine & Shot List ({allShots.length} záběrů)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Kamera, světelná kotva, přímá úprava záběrů, dávkový render a synchronizace se Storyboardem.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stories[0] && (
            <button
              type="button"
              disabled={isDispatching}
              onClick={() => void onBatchRenderStory(stories[0].id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Film className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Vyrenderovat celý příběh</span>
            </button>
          )}
          {onSyncAllToStoryboard && (
            <button
              type="button"
              onClick={onSyncAllToStoryboard}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/20 whitespace-nowrap shrink-0"
            >
              <span>Synchronizovat do Storyboardu</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-4">
        {allShots.map(({ storyId, actName, subsceneTitle, shot }) => {
          const isEditing = editingShotId === shot.id;
          return (
            <div
              key={shot.id}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 shadow-xs space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                      Záběr #{shot.sequenceIndex}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{actName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{subsceneTitle}</span>
                    {shot.generatedVideoUrl && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">MP4 připraveno</span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                    {shot.title}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    {shot.durationSeconds} s · {shot.targetProvider}
                  </span>
                  <button
                    type="button"
                    onClick={() => (isEditing ? setEditingShotId(null) : startEdit(shot))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/10 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:border-slate-400"
                  >
                    <Edit3 className="h-3 w-3" aria-hidden="true" />
                    <span>{isEditing ? 'Zavřít' : 'Upravit'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenShotInGenerator(shot)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/35 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10"
                  >
                    <Video className="h-3 w-3" aria-hidden="true" />
                    <span>Do Generátoru</span>
                  </button>
                  <button
                    type="button"
                    disabled={isDispatching}
                    onClick={() => void onRenderShot(shot)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Renderovat</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Smazat ${shot.title}`}
                    onClick={() => void onDeleteShot(storyId, shot.id)}
                    className="inline-flex items-center rounded-lg border border-rose-500/30 p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {isEditing ? (
                <div className="rounded-lg border border-indigo-500/30 bg-slate-50 dark:bg-[#0E121B] p-4 space-y-3 text-xs">
                  <textarea
                    rows={2}
                    value={draftPrompt}
                    onChange={(e) => setDraftPrompt(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] p-2.5 font-mono text-slate-900 dark:text-slate-100"
                  />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      value={draftDialogue}
                      onChange={(e) => setDraftDialogue(e.target.value)}
                      placeholder="Český dabing…"
                      className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-2.5 py-1.5"
                    />
                    <input
                      type="text"
                      value={draftLighting}
                      onChange={(e) => setDraftLighting(e.target.value)}
                      placeholder="Světlo…"
                      className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-2.5 py-1.5"
                    />
                    <select
                      value={draftProvider}
                      onChange={(e) => setDraftProvider(e.target.value as VideoProviderType)}
                      className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-2.5 py-1.5 font-mono"
                    >
                      <option value="wan2.2">wan2.2</option>
                      <option value="hunyuan">hunyuan</option>
                      <option value="cogvideox">cogvideox</option>
                      <option value="comfyui">comfyui</option>
                      <option value="flux">flux</option>
                      <option value="chronos_model">chronos_model</option>
                    </select>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void saveEdit(storyId, shot.id)}
                      className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      Uložit změny záběru
                    </button>
                  </div>
                </div>
              ) : (
                <p className="rounded-lg bg-slate-50 dark:bg-[#0E121B] p-3 font-mono text-xs text-slate-800 dark:text-slate-200">
                  {shot.visualPrompt}
                </p>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-white/10 p-2.5">
                  <div className="flex items-center gap-1 font-mono text-[10px] text-slate-500">
                    <Camera className="h-3 w-3" aria-hidden="true" />
                    <span>Kamera & Optika</span>
                  </div>
                  <div className="mt-1 font-mono text-slate-800 dark:text-slate-200">
                    {shot.camera.type} · {shot.camera.focalLengthMm}mm · {shot.camera.depthOfField}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-white/10 p-2.5">
                  <div className="font-mono text-[10px] text-slate-500">Světlo & Foley</div>
                  <div className="mt-1 text-slate-800 dark:text-slate-200">
                    {shot.lightingCue} · {shot.soundFoleyCue}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-white/10 p-2.5">
                  <div className="font-mono text-[10px] text-slate-500">Dabing (CZ)</div>
                  <div className="mt-1 text-slate-800 dark:text-slate-200">
                    {shot.dialogueScript || 'Bez mluveného slova'}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ==========================================
// 5. ASSETS PANEL (Filter, Register, Preview, Delete, Use as Reference)
// ==========================================
interface ChronosAssetsPanelProps {
  assets: AssetItem[];
  onRegisterAsset: (payload: { name: string; kind: AssetItem['kind']; s3Url: string }) => Promise<void>;
  onDeleteAsset: (assetId: string) => Promise<void>;
  onUseInGenerator: (asset: AssetItem) => void;
}

export function ChronosAssetsPanel({
  assets,
  onRegisterAsset,
  onDeleteAsset,
  onUseInGenerator,
}: ChronosAssetsPanelProps) {
  const [kindFilter, setKindFilter] = useState<'all' | 'video' | 'image' | 'audio'>('all');
  const [showRegister, setShowRegister] = useState(false);
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<AssetItem['kind']>('image');
  const [newUrl, setNewUrl] = useState('');

  const visible =
    kindFilter === 'all'
      ? assets
      : assets.filter((a) =>
          kindFilter === 'audio' ? a.kind === 'audio_foley' || a.kind === 'voice_sample' : a.kind === kindFilter
        );

  async function submitRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newUrl.trim()) return;
    await onRegisterAsset({ name: newName.trim(), kind: newKind, s3Url: newUrl.trim() });
    setNewName('');
    setNewUrl('');
    setShowRegister(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-indigo-500" aria-hidden="true" />
            <span>S3 / MinIO Asset Manager ({assets.length})</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Vygenerované MP4 klipy, referenční snímky a hlasové stopy pro multi-provider přenos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0E121B] p-1">
            {(['all', 'video', 'image', 'audio'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  kindFilter === k
                    ? 'bg-white dark:bg-[#121622] text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {k === 'all' ? 'Vše' : k === 'video' ? 'Video MP4' : k === 'image' ? 'Snímky' : 'Audio'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowRegister((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Registrovat Asset</span>
          </button>
        </div>
      </div>

      {showRegister && (
        <form
          onSubmit={(e) => void submitRegister(e)}
          className="rounded-xl border border-indigo-500/30 bg-white dark:bg-[#121622] p-4 grid grid-cols-1 gap-3 sm:grid-cols-4"
        >
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Název assetu"
            className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs"
          />
          <select
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as AssetItem['kind'])}
            className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs"
          >
            <option value="image">Reference Image</option>
            <option value="video">Video MP4</option>
            <option value="audio_foley">Audio Foley</option>
            <option value="voice_sample">Voice Sample</option>
          </select>
          <input
            type="text"
            required
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder="URL / S3 cesta (/api/media/…)"
            className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs font-mono"
          />
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Uložit do S3
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((ast) => {
          const isPlayableUrl =
            ast.s3Url.startsWith('/') ||
            ast.s3Url.startsWith('http://') ||
            ast.s3Url.startsWith('https://') ||
            ast.s3Url.startsWith('blob:');
          return (
            <div
              key={ast.id}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4 shadow-xs space-y-2.5 flex flex-col justify-between"
            >
              <div className="space-y-2">
                {ast.kind === 'video' && isPlayableUrl ? (
                  <video
                    src={ast.s3Url}
                    poster={ast.thumbnailUrl}
                    controls
                    muted
                    preload="metadata"
                    className="w-full h-36 rounded-lg bg-black border border-slate-200 dark:border-white/10 object-cover"
                  />
                ) : ast.thumbnailUrl ? (
                  <img
                    src={ast.thumbnailUrl}
                    alt={ast.name}
                    className="w-full h-36 object-cover rounded-lg border border-slate-200 dark:border-white/10"
                  />
                ) : (
                  <div className="w-full h-36 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0E121B] flex items-center justify-center font-mono text-[11px] text-slate-500">
                    {ast.s3Url}
                  </div>
                )}

                <div className="font-mono text-xs font-semibold text-indigo-700 dark:text-indigo-400 truncate">
                  {ast.name}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {ast.kind} · {(ast.fileSizeBytes / 1024 / 1024).toFixed(2)} MB
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => onUseInGenerator(ast)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-500"
                >
                  <Video className="h-3 w-3" aria-hidden="true" />
                  <span>Použít v Generátoru</span>
                </button>
                <button
                  type="button"
                  aria-label={`Smazat asset ${ast.name}`}
                  onClick={() => void onDeleteAsset(ast.id)}
                  className="rounded-lg border border-rose-500/30 p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ==========================================
// 6. AGENTS PANEL (Single Agent + 7-Stage Pipeline)
// ==========================================
interface ChronosAgentsPanelProps {
  agents: AIAgentInstance[];
  selectedAgentId: string;
  onSelectAgentId: (id: string) => void;
  agentTaskPrompt: string;
  onChangeAgentTaskPrompt: (v: string) => void;
  isExecutingAgent: boolean;
  onExecuteAgent: () => Promise<void>;
  onRunPipeline: (directive: string, dispatchRender: boolean) => Promise<{
    agents: AIAgentInstance[];
    traceSteps: Array<{ agentName: string; role: string; summary: string }>;
    dispatchedJob: GenerationJob | null;
    reasoningTrace?: ProductionReasoningTrace;
    traces?: ProductionReasoningTrace[];
  }>;
}

export function ChronosAgentsPanel({
  agents,
  selectedAgentId,
  onSelectAgentId,
  agentTaskPrompt,
  onChangeAgentTaskPrompt,
  isExecutingAgent,
  onExecuteAgent,
  onRunPipeline,
}: ChronosAgentsPanelProps) {
  const [pipelineDirective, setPipelineDirective] = useState(
    'Navrhni a zkontroluj 4sekundový úvodní záběr Makak Prime v Neo-Prague podle kánonu a YPP pravidel.'
  );
  const [pipelineDispatchRender, setPipelineDispatchRender] = useState(true);
  const [isRunningPipeline, setIsRunningPipeline] = useState(false);
  const [pipelineTrace, setPipelineTrace] = useState<Array<{ agentName: string; role: string; summary: string }>>([]);
  const [isSmartSuggesting, setIsSmartSuggesting] = useState(false);
  const [smartSuggestion, setSmartSuggestion] = useState<{
    recommendedAgent: string;
    role: string;
    taskPrompt: string;
    rationale: string;
    expectedConfidence: number;
  } | null>(null);

  async function handlePipelineClick() {
    if (!pipelineDirective.trim()) return;
    setIsRunningPipeline(true);
    try {
      const res = await onRunPipeline(pipelineDirective.trim(), pipelineDispatchRender);
      setPipelineTrace(res.traceSteps);
    } finally {
      setIsRunningPipeline(false);
    }
  }

  async function handleSmartSuggest() {
    setIsSmartSuggesting(true);
    try {
      const res = await chronosApi.smartSuggestNextAgentStep();
      setSmartSuggestion(res);
      const matchedAgent = agents.find(
        (a) =>
          a.displayName.toLowerCase().includes(res.recommendedAgent.toLowerCase()) ||
          a.role === res.role
      );
      if (matchedAgent) {
        onSelectAgentId(matchedAgent.id);
      }
      onChangeAgentTaskPrompt(res.taskPrompt);
    } finally {
      setIsSmartSuggesting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Multi-Agent Orchestration ({agents.length} Specializovaných Agentů)
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Samostatní agenti i plná 7-stupňová autonomní pipeline napříč World Keeper, Writer, Camera a Consistency Keeper.
        </p>
      </div>

      {/* 7-Stage Autonomous Pipeline Card */}
      <div className="rounded-xl border border-indigo-500/30 bg-white dark:bg-[#121622] p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            7-stupňová autonomní produkční pipeline
          </h3>
          <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
            World Keeper → Character Keeper → Writer → Storyboarder → Camera → Consistency → Producer
          </span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={pipelineDirective}
            onChange={(e) => setPipelineDirective(e.target.value)}
            aria-label="Zadání pro 7-stupňovou pipeline"
            className="flex-1 rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer">
            <input
              type="checkbox"
              checked={pipelineDispatchRender}
              onChange={(e) => setPipelineDispatchRender(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Spustit GPU render</span>
          </label>
          <button
            type="button"
            data-testid="chronos-run-pipeline-btn"
            onClick={() => void handlePipelineClick()}
            disabled={isRunningPipeline}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isRunningPipeline ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Spustit celou pipeline</span>
          </button>
        </div>

        {pipelineTrace.length > 0 && (
          <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            {pipelineTrace.map((step, i) => (
              <div
                key={`${step.role}_${i}`}
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] p-2.5"
              >
                <div className="font-mono text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
                  {i + 1}. {step.agentName}
                </div>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{step.summary}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Single Agent Execution */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Cílený úkol konkrétnímu agentovi
          </h3>
          <button
            type="button"
            onClick={() => void handleSmartSuggest()}
            disabled={isSmartSuggesting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-50 shrink-0"
          >
            {isSmartSuggesting ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Smart Suggest (Gemini AI)</span>
          </button>
        </div>

        {smartSuggestion && (
          <div className="rounded-lg border border-purple-500/30 bg-purple-50/50 dark:bg-purple-950/20 p-3 text-xs space-y-1">
            <div className="flex items-center justify-between font-mono font-semibold text-purple-700 dark:text-purple-300">
              <span>Doporučený agent: {smartSuggestion.recommendedAgent}</span>
              <span>Důvěra: {Math.round(smartSuggestion.expectedConfidence * 100)} %</span>
            </div>
            <p className="text-slate-600 dark:text-slate-300">{smartSuggestion.rationale}</p>
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          <select
            value={selectedAgentId}
            onChange={(e) => onSelectAgentId(e.target.value)}
            aria-label="Vybrat AI agenta"
            className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.displayName} ({a.role})
              </option>
            ))}
          </select>
          <input
            type="text"
            value={agentTaskPrompt}
            onChange={(e) => onChangeAgentTaskPrompt(e.target.value)}
            aria-label="Zadání úkolu pro agenta"
            className="flex-1 rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => void onExecuteAgent()}
            disabled={isExecutingAgent}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 shrink-0"
          >
            {isExecutingAgent ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Zadat úkol agentovi</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {agents.map((agent) => (
          <div
            key={agent.id}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-indigo-700 dark:text-indigo-400">{agent.displayName}</span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{agent.status}</span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono">{agent.specialization}</p>
            <div className="mt-3 rounded bg-slate-50 dark:bg-[#0E121B] p-2.5 text-[11px] text-slate-700 dark:text-slate-300">
              <span className="text-slate-500 dark:text-slate-400 block font-mono text-[10px]">
                Poslední krok uvažování:
              </span>
              <p className="mt-0.5 line-clamp-2">
                {agent.recentLogs[0]?.thought || 'Připraven ke zpracování režijní směrnice.'}
              </p>
            </div>
            <div className="mt-3 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-white/10 pt-2 tabular-nums">
              <span>Úkolů: {agent.metrics.tasksCompleted}</span>
              <span className="text-emerald-700 dark:text-emerald-400">
                Důvěra: {Math.round(agent.metrics.avgConfidence * 100)} %
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ==========================================
// 7. GPU CLUSTER & SECURITY PANELS
// ==========================================
interface ChronosGpuClusterPanelProps {
  gpuNodes: GPUWorkerNode[];
  onControlWorker: (workerId: string, action: 'online' | 'standby' | 'restart') => Promise<void>;
}

export function ChronosGpuClusterPanel({ gpuNodes, onControlWorker }: ChronosGpuClusterPanelProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          GPU Orchestration & Cluster Scheduler
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Živý monitoring VRAM, teploty, příkonu a přímé řízení worker uzlů.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {gpuNodes.map((node) => (
          <div
            key={node.id}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4 shadow-xs font-mono text-xs tabular-nums flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-indigo-700 dark:text-indigo-400 truncate">{node.name}</span>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                  {node.status}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{node.gpuModel}</div>

              <div className="mt-4 space-y-2">
                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">VRAM Zátěž:</span>
                    <span className="text-slate-900 dark:text-slate-200 font-semibold">
                      {node.allocatedVramGb} / {node.totalVramGb} GB
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 dark:bg-indigo-500 rounded-full"
                      style={{ width: `${Math.min(100, (node.allocatedVramGb / node.totalVramGb) * 100)}%` }}
                    />
                  </div>
                </div>

                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">Teplota / Příkon:</span>
                  <span className="text-slate-900 dark:text-slate-200">
                    {node.temperatureCelsius}°C · {node.powerWatts}W
                  </span>
                </div>
                <div className="flex justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Modely:</span>
                  <span className="text-indigo-700 dark:text-indigo-400 text-right">
                    {node.supportedEngines.join(', ')}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 border-t border-slate-200 dark:border-white/10 pt-3 font-sans">
              <button
                type="button"
                onClick={() => void onControlWorker(node.id, node.status === 'warm_standby' ? 'online' : 'standby')}
                className="flex-1 rounded-lg border border-slate-300 dark:border-white/10 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-slate-400"
              >
                {node.status === 'warm_standby' ? 'Aktivovat' : 'Standby'}
              </button>
              <button
                type="button"
                onClick={() => void onControlWorker(node.id, 'restart')}
                className="flex-1 rounded-lg border border-indigo-500/35 py-1.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10"
              >
                Restartovat
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ChronosSecurityPanelProps {
  securityContext: SecurityUserContext | null;
  auditLogs: AuditLogEntry[];
  onRotateKey: () => Promise<void>;
}

export function ChronosSecurityPanel({
  securityContext,
  auditLogs,
  onRotateKey,
}: ChronosSecurityPanelProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-6 shadow-xs text-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Zero-Trust Security, RBAC & Rotace Klíčů</span>
          </h2>
          <button
            type="button"
            data-testid="chronos-rotate-key-btn"
            onClick={() => void onRotateKey()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Rotovat API Klíč</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 font-mono text-slate-700 dark:text-slate-300">
          <div className="rounded-lg bg-slate-50 dark:bg-[#0E121B] p-3">
            <span className="text-[10px] text-slate-500 block">Uživatel & Role</span>
            <strong className="text-slate-900 dark:text-white">
              {securityContext?.username || 'lead_architect'} ({securityContext?.role || 'super_admin'})
            </strong>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-[#0E121B] p-3">
            <span className="text-[10px] text-slate-500 block">Aktivní Key Prefix</span>
            <strong data-testid="chronos-api-key-prefix" className="text-indigo-700 dark:text-indigo-400">
              {securityContext?.activeApiKeyPrefix || 'cf_live_9481****'}
            </strong>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-[#0E121B] p-3">
            <span className="text-[10px] text-slate-500 block">MFA / WebAuthn</span>
            <strong className="text-emerald-700 dark:text-emerald-400">
              {securityContext?.mfaEnabled ? 'Aktivní (Hardware TOTP)' : 'Neaktivní'}
            </strong>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-[#0E121B] p-3">
            <span className="text-[10px] text-slate-500 block">Platnost Tokenu</span>
            <strong className="tabular-nums">
              {securityContext?.tokenExpiresAt?.slice(0, 10) || '2026-12-31'}
            </strong>
          </div>
        </div>

        <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
          Oprávnění:{' '}
          <span className="text-slate-800 dark:text-slate-200">
            {(securityContext?.permissions || ['world:write', 'character:lock', 'gpu:schedule', 'video:render']).join(
              ' · '
            )}
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 shadow-xs space-y-3">
        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
          Kompletní Audit Log ({auditLogs.length} událostí)
        </h3>
        <div className="space-y-2">
          {auditLogs.slice(0, 8).map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs"
            >
              <div>
                <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                  {log.action}
                </span>{' '}
                <span className="text-slate-700 dark:text-slate-300">· {log.details}</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {log.actor} · {log.timestamp.slice(11, 19)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
