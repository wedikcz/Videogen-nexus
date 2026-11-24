import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface CustomStyleModalProps {
  open: boolean;
  initialPrompt: string;
  onClose: () => void;
  onSave: (prompt: string) => void;
}

export function CustomStyleModal({
  open,
  initialPrompt,
  onClose,
  onSave,
}: CustomStyleModalProps) {
  const [value, setValue] = useState(initialPrompt);

  useEffect(() => {
    if (open) {
      setValue(initialPrompt);
    }
  }, [open, initialPrompt]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-style-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#131822]">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/[0.08] px-5 py-4">
          <h2 id="custom-style-title" className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
            Vlastní vizuální styl / LoRA profil
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zavřít editor vlastního stylu"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          <label htmlFor="custom-style-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Definujte kameru, barevnou paletu, osvětlení nebo odkaz na referenční LoRA model
          </label>
          <textarea
            id="custom-style-input"
            rows={4}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Např. 35mm anamorfní objektiv, teplé wolframové světlo, tmavě břidlicové pozadí, bez neonových odlesků, konzistentní LTX 2.5 avatar..."
            className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 dark:border-white/10 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
            >
              Zrušit
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(value.trim());
                onClose();
              }}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
            >
              Uložit styl
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
