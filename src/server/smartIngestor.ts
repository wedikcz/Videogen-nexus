import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  SmartIngestResult,
  SmartInputKind,
  SourceItem,
} from '../types/studio';
import { createStableId } from '../utils/studioEngine';
import {
  classifySmartInput,
  isPublicHttpUrl,
  recommendRoutingForInput,
} from '../utils/hardcoreEngines';

function stripHtmlToText(html: string): { title: string; description: string; bodyText: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch = html.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i
  );

  const cleanBody = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title: titleMatch?.[1]?.replace(/\s+/g, ' ').trim() ?? '',
    description: descMatch?.[1]?.replace(/\s+/g, ' ').trim() ?? '',
    bodyText: cleanBody.slice(0, 6000),
  };
}

async function fetchLiveUrlContext(
  rawUrl: string,
  kind: SmartInputKind
): Promise<{
  title: string;
  extractedText: string;
  fetchedLive: boolean;
  warning?: string;
}> {
  if (!isPublicHttpUrl(rawUrl)) {
    return {
      title: 'Neplatná nebo soukromá URL adresa',
      extractedText: rawUrl,
      fetchedLive: false,
      warning: 'Soukromé a lokální síťové adresy jsou z bezpečnostních důvodů blokovány.',
    };
  }

  try {
    if (kind === 'github_repo') {
      const ghMatch = rawUrl
        .trim()
        .match(/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)/i);
      if (ghMatch) {
        const owner = ghMatch[1];
        const repo = ghMatch[2].replace(/\.git$/, '');
        const apiRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'EDC-VideoNexus-SmartIngest',
          },
          signal: AbortSignal.timeout(7000),
        });

        let repoTitle = `GitHub: ${owner}/${repo}`;
        let repoMeta = '';
        if (apiRes.ok) {
          const meta = (await apiRes.json()) as {
            full_name?: string;
            description?: string;
            language?: string;
            stargazers_count?: number;
            topics?: string[];
          };
          repoTitle = `GitHub: ${meta.full_name || `${owner}/${repo}`}`;
          repoMeta = [
            meta.description ? `Popis: ${meta.description}` : '',
            meta.language ? `Jazyk: ${meta.language}` : '',
            typeof meta.stargazers_count === 'number'
              ? `Hvězdy: ${meta.stargazers_count}`
              : '',
            meta.topics?.length ? `Témata: ${meta.topics.join(', ')}` : '',
          ]
            .filter(Boolean)
            .join(' | ');
        }

        let readmeSnippet = '';
        for (const branch of ['main', 'master']) {
          const readmeRes = await fetch(
            `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/README.md`,
            {
              headers: { 'User-Agent': 'EDC-VideoNexus-SmartIngest' },
              signal: AbortSignal.timeout(5000),
            }
          );
          if (readmeRes.ok) {
            readmeSnippet = (await readmeRes.text()).slice(0, 4500);
            break;
          }
        }

        const combined = [repoMeta, readmeSnippet].filter(Boolean).join('\n\n');
        if (combined) {
          return {
            title: repoTitle,
            extractedText: combined,
            fetchedLive: true,
          };
        }
      }
    }

    const res = await fetch(rawUrl.trim(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; EDC-VideoNexus/1.0)',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
      },
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      return {
        title: new URL(rawUrl).hostname,
        extractedText: rawUrl,
        fetchedLive: false,
        warning: `Cílová stránka vrátila HTTP ${res.status}. Pracuji se samotnou URL adresou.`,
      };
    }

    const contentType = res.headers.get('content-type') ?? '';
    const rawBody = await res.text();
    if (contentType.includes('text/html')) {
      const parsed = stripHtmlToText(rawBody);
      return {
        title: parsed.title || new URL(rawUrl).hostname,
        extractedText: [parsed.description, parsed.bodyText].filter(Boolean).join('\n\n'),
        fetchedLive: true,
      };
    }

    return {
      title: new URL(rawUrl).hostname,
      extractedText: rawBody.slice(0, 5000),
      fetchedLive: true,
    };
  } catch (err) {
    return {
      title: rawUrl.slice(0, 80),
      extractedText: rawUrl,
      fetchedLive: false,
      warning: `Nepodařilo se živě stáhnout obsah URL (${err instanceof Error ? err.message : 'timeout'}).`,
    };
  }
}

export async function ingestSmartSource(input: {
  rawInput: string;
  fileName?: string;
}): Promise<SmartIngestResult> {
  const trimmed = input.rawInput.trim();
  const inputKind = classifySmartInput(trimmed, input.fileName);

  let sourceTitle = input.fileName?.trim() || trimmed.slice(0, 64);
  let extractedText = trimmed.slice(0, 8000);
  let fetchedLive = false;
  let warning: string | undefined;

  if (inputKind === 'github_repo' || inputKind === 'web_url' || inputKind === 'youtube_url') {
    const live = await fetchLiveUrlContext(trimmed, inputKind);
    sourceTitle = live.title || sourceTitle;
    extractedText = live.extractedText;
    fetchedLive = live.fetchedLive;
    warning = live.warning;
  }

  const routing = recommendRoutingForInput(inputKind, `${sourceTitle}\n${extractedText}`);

  const plainForSummary =
    inputKind === 'srt_or_transcript'
      ? extractedText
          .replace(/^WEBVTT\s*/i, '')
          .replace(/^\d+\s*$/gm, '')
          .replace(/\d{2}:\d{2}:\d{2}[,.]\d{3}\s+-->\s+\d{2}:\d{2}:\d{2}[,.]\d{3}[^\n]*/g, '')
          .trim()
      : extractedText;

  let summary = plainForSummary.slice(0, 260).replace(/\s+/g, ' ').trim();
  let keyPoints = plainForSummary
    .split(/[\n.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12)
    .slice(0, 4);
  let suggestedTopic =
    inputKind === 'github_repo'
      ? `Reverzní inženýrství ${sourceTitle}: jak funguje v praxi a na čem šetří náklady`
      : `Rozbor a video zpracování: ${sourceTitle}`;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey && extractedText.length >= 25) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyzuj tento vstup pro produkci YouTube videa (Smart-All-to-Video) a vrať stručné české shrnutí, 3–4 klíčové body a úderný námět videa (topicPrompt).
Typ vstupu: ${inputKind}
Název: ${sourceTitle}
Obsah:
${extractedText.slice(0, 4500)}`,
        config: {
          systemInstruction:
            'Jsi Smart-All-to-Video analytik. Odpovídej česky, věcně a bez vaty ve validním JSON.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              keyPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              suggestedTopic: { type: Type.STRING },
            },
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        title?: string;
        summary?: string;
        keyPoints?: string[];
        suggestedTopic?: string;
      };
      if (parsed.title?.trim()) sourceTitle = parsed.title.trim();
      if (parsed.summary?.trim()) summary = parsed.summary.trim();
      if (Array.isArray(parsed.keyPoints) && parsed.keyPoints.length > 0) {
        keyPoints = parsed.keyPoints.slice(0, 4);
      }
      if (parsed.suggestedTopic?.trim()) suggestedTopic = parsed.suggestedTopic.trim();
    } catch {
      // Keep deterministic extraction if Gemini synthesis fails
    }
  }

  const sourceKind: SourceItem['kind'] =
    inputKind === 'github_repo'
      ? 'repo'
      : inputKind === 'web_url' || inputKind === 'youtube_url'
        ? 'url'
        : 'document';

  const sourceItem: SourceItem = {
    id: createStableId('src'),
    title: sourceTitle.slice(0, 90),
    kind: sourceKind,
    uriOrSnippet: `${summary}\n${extractedText.slice(0, 1200)}`.trim(),
    tokenEstimate: Math.max(300, Math.round(extractedText.length / 3.2)),
    selected: true,
    addedAt: new Date().toISOString().slice(0, 10),
  };

  return {
    inputKind,
    title: sourceTitle,
    summary,
    keyPoints,
    recommendedTemplate: routing.recommendedTemplate,
    recommendedFormat: routing.recommendedFormat,
    recommendedStyle: routing.recommendedStyle,
    recommendedFocusMode: routing.recommendedFocusMode,
    suggestedTopic,
    fetchedLive,
    sourceItem,
    warning,
  };
}
