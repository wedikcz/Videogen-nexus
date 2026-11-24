import { useState, useEffect } from 'react';
import { GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import { X, LogIn, LogOut, Upload, Check, UserCheck, AlertCircle } from 'lucide-react';
import { auth } from '../firebase';
import type {
  LanguageCode,
  ThemePreference,
  UserProfile,
  VideoFormatId,
  VisualStyleId,
} from '../types/studio';
import { FORMAT_SPECS, LANGUAGES, VISUAL_STYLES } from '../utils/studioEngine';

interface AuthProfileModalProps {
  open: boolean;
  user: User | null;
  profile: UserProfile | null;
  currentTheme: ThemePreference;
  currentStyle: VisualStyleId;
  currentFormat: VideoFormatId;
  currentLanguage: LanguageCode;
  onClose: () => void;
  onSaveProfile: (draft: {
    displayName: string;
    avatarDataUrl?: string;
    preferredStyle: VisualStyleId;
    defaultFormat: VideoFormatId;
    language: LanguageCode;
    themePreference: ThemePreference;
  }) => Promise<void>;
}

async function resizeAvatarToDataUrl(file: File): Promise<string> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Soubor není platný obrázek.'));
      el.src = imageUrl;
    });

    const maxSize = 192;
    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Nelze zpracovat avatar v prohlížeči.');
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 180000) {
      return canvas.toDataURL('image/jpeg', 0.6);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

export function AuthProfileModal({
  open,
  user,
  profile,
  currentTheme,
  currentStyle,
  currentFormat,
  currentLanguage,
  onClose,
  onSaveProfile,
}: AuthProfileModalProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? user?.displayName ?? '');
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | undefined>(
    profile?.avatarDataUrl ?? user?.photoURL ?? undefined
  );
  const [preferredStyle, setPreferredStyle] = useState<VisualStyleId>(
    profile?.preferredStyle ?? currentStyle
  );
  const [defaultFormat, setDefaultFormat] = useState<VideoFormatId>(
    profile?.defaultFormat ?? currentFormat
  );
  const [language, setLanguage] = useState<LanguageCode>(profile?.language ?? currentLanguage);
  const [themePreference, setThemePreference] = useState<ThemePreference>(
    profile?.themePreference ?? currentTheme
  );

  const [authBusy, setAuthBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDisplayName(profile?.displayName ?? user?.displayName ?? 'Tvůrce');
    setAvatarDataUrl(profile?.avatarDataUrl ?? user?.photoURL ?? undefined);
    setPreferredStyle(profile?.preferredStyle ?? currentStyle);
    setDefaultFormat(profile?.defaultFormat ?? currentFormat);
    setLanguage(profile?.language ?? currentLanguage);
    setThemePreference(profile?.themePreference ?? currentTheme);
    setError(null);
    setSavedNotice(false);
  }, [open, user, profile, currentStyle, currentFormat, currentLanguage, currentTheme]);

  if (!open) return null;

  async function handleGoogleSignIn() {
    setAuthBusy(true);
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Přihlášení přes Google selhalo nebo bylo zavřeno.'
      );
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    setAuthBusy(true);
    setError(null);
    try {
      await signOut(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Odhlášení selhalo.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const resized = await resizeAvatarToDataUrl(file);
      setAvatarDataUrl(resized);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Obrázek avataru se nepodařilo načíst.');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Vyplňte prosím zobrazované jméno.');
      return;
    }
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      await onSaveProfile({
        displayName: displayName.trim(),
        avatarDataUrl,
        preferredStyle,
        defaultFormat,
        language,
        themePreference,
      });
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Uložení profilu selhalo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-profile-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#131822]">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/[0.08] px-5 py-4">
          <div>
            <h2
              id="auth-profile-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-50"
            >
              Účet tvůrce & Předvolby studia
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Ukládání projektů, úloh a předvoleb do osobního účtu Firebase Firestore
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zavřít profil a přihlášení"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 studio-scroll">
          {/* Authentication section */}
          {!user ? (
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14] p-4 space-y-3">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Přihlášení / Registrace přes Google
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Po přihlášení se všechny nově vygenerované storyboardy, JSON projekty a vaše uživatelské předvolby ukládají přímo do vašeho cloudového účtu.
              </p>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{authBusy ? 'Přihlašuji…' : 'Přihlásit se účtem Google'}</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07] p-4">
              <div className="flex items-center gap-3">
                {avatarDataUrl ? (
                  <img
                    src={avatarDataUrl}
                    alt={displayName || 'Avatar uživatele'}
                    className="h-11 w-11 rounded-full object-cover border border-slate-200 dark:border-white/15"
                  />
                ) : (
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                    {(displayName || user.email || 'T').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>{profile?.displayName ?? user.displayName ?? 'Přihlášený tvůrce'}</span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {user.email}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Odhlásit se</span>
              </button>
            </div>
          )}

          {/* Profile & Preferences form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                {avatarDataUrl ? (
                  <img
                    src={avatarDataUrl}
                    alt="Náhled avataru"
                    className="h-14 w-14 rounded-xl object-cover border border-slate-200 dark:border-white/15"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-white/10 text-base font-bold text-slate-600 dark:text-slate-300">
                    {(displayName || 'T').slice(0, 1).toUpperCase()}
                  </div>
                )}

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 transition-colors">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Nahrát avatar</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleAvatarUpload(e)}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="flex-1">
                <label
                  htmlFor="profile-display-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Zobrazované jméno
                </label>
                <input
                  id="profile-display-name"
                  type="text"
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Např. Jan Novák"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-style"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Výchozí vizuální styl
                </label>
                <select
                  id="profile-style"
                  value={preferredStyle}
                  onChange={(e) => setPreferredStyle(e.target.value as VisualStyleId)}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {VISUAL_STYLES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="profile-format"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Výchozí délka / formát
                </label>
                <select
                  id="profile-format"
                  value={defaultFormat}
                  onChange={(e) => setDefaultFormat(e.target.value as VideoFormatId)}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {(Object.keys(FORMAT_SPECS) as VideoFormatId[]).map((id) => (
                    <option key={id} value={id}>
                      {FORMAT_SPECS[id].label} ({FORMAT_SPECS[id].durationRange})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="profile-language"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Výchozí jazyk výstupu
                </label>
                <select
                  id="profile-language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="profile-theme"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Barevný motiv rozhraní
                </label>
                <select
                  id="profile-theme"
                  value={themePreference}
                  onChange={(e) => setThemePreference(e.target.value as ThemePreference)}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="system">Systémový (podle OS)</option>
                  <option value="dark">Tmavý režim</option>
                  <option value="light">Světlý režim</option>
                </select>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {savedNotice && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {user
                    ? 'Profil i předvolby byly uloženy do vašeho účtu Firestore a ihned aplikovány.'
                    : 'Předvolby byly aplikovány lokálně. Přihlaste se přes Google pro cloudovou synchronizaci.'}
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-white/[0.08] pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 dark:border-white/10 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
              >
                Zavřít
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
              >
                {saving ? 'Ukládám…' : user ? 'Uložit do účtu' : 'Použít předvolby'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
