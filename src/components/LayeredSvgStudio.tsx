import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  Layers,
  Palette,
  Sparkles,
  Type as TypeIcon,
} from 'lucide-react';
import type { Lang } from '../types/store';
import { ownerFetch, parseJsonSafe } from '../lib/api';

interface LayeredSvgStudioProps {
  lang: Lang;
  ownerToken: string;
  onApplyToHeroBanner: (svgMarkup: string) => Promise<void>;
}

interface ParsedLayer {
  index: number;
  id: string;
  visible: boolean;
  fill: string;
}

interface ParsedTextNode {
  index: number;
  text: string;
  fill: string;
}

const STARTER_LIQUID_BANNER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 600" width="1200" height="600">
  <defs>
    <linearGradient id="tampaBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090d16"/>
      <stop offset="55%" stop-color="#111827"/>
      <stop offset="100%" stop-color="#0f2942"/>
    </linearGradient>
    <linearGradient id="glassCard" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.06"/>
    </linearGradient>
  </defs>
  <g id="Layer_Background">
    <rect x="0" y="0" width="1200" height="600" fill="url(#tampaBg)"/>
    <circle cx="930" cy="180" r="220" fill="#0284c7" opacity="0.22"/>
  </g>
  <g id="Layer_Glass_Geometry">
    <rect x="640" y="95" width="460" height="390" rx="36" fill="url(#glassCard)" stroke="#ffffff" stroke-opacity="0.28" stroke-width="1.5"/>
    <circle cx="870" cy="290" r="115" fill="#e2e8f0" opacity="0.14"/>
  </g>
  <g id="Layer_Typography">
    <text x="80" y="210" fill="#38bdf8" font-family="Plus Jakarta Sans, sans-serif" font-size="22" font-weight="600">APPLE - TAMPA · WESTSHORE BOUTIQUE</text>
    <text x="80" y="280" fill="#ffffff" font-family="Plus Jakarta Sans, sans-serif" font-size="56" font-weight="700">Liquid Glass Edition</text>
    <text x="80" y="340" fill="#cbd5e1" font-family="DM Sans, sans-serif" font-size="24">15% iPhone · 25% Audífonos · 30% Vision Pro</text>
  </g>
</svg>`;

export function LayeredSvgStudio({ lang, ownerToken, onApplyToHeroBanner }: LayeredSvgStudioProps) {
  const [prompt, setPrompt] = useState(
    'Luxury minimalist Liquid Glass promotional vector banner for Apple - Tampa featuring titanium smartphone silhouette and coastal Tampa horizon',
  );
  const [rawSvg, setRawSvg] = useState<string>(STARTER_LIQUID_BANNER_SVG);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingBanner, setSavingBanner] = useState(false);

  const sanitizedSvg = useMemo(
    () => DOMPurify.sanitize(rawSvg, { USE_PROFILES: { svg: true } }),
    [rawSvg],
  );

  // Parse <g> layers and <text> nodes from sanitized SVG
  const { layers, textNodes } = useMemo(() => {
    if (typeof window === 'undefined' || !sanitizedSvg) {
      return { layers: [] as ParsedLayer[], textNodes: [] as ParsedTextNode[] };
    }
    const doc = new DOMParser().parseFromString(sanitizedSvg, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) return { layers: [], textNodes: [] };

    const gEls = Array.from(svgEl.children).filter((el) => el.tagName.toLowerCase() === 'g');
    const parsedLayers: ParsedLayer[] = gEls.map((g, idx) => {
      const style = g.getAttribute('style') || '';
      const displayAttr = g.getAttribute('display');
      const visible = displayAttr !== 'none' && !style.includes('display: none');
      const firstShape = g.querySelector('rect, circle, path, polygon, text');
      const fill = g.getAttribute('fill') || firstShape?.getAttribute('fill') || '#ffffff';
      return {
        index: idx,
        id: g.getAttribute('id') || `Layer ${idx + 1}`,
        visible,
        fill: fill.startsWith('#') ? fill : '#38bdf8',
      };
    });

    const tEls = Array.from(svgEl.querySelectorAll('text'));
    const parsedTexts: ParsedTextNode[] = tEls.map((tEl, idx) => {
      const fill = tEl.getAttribute('fill') || '#ffffff';
      return {
        index: idx,
        text: tEl.textContent || '',
        fill: fill.startsWith('#') ? fill : '#ffffff',
      };
    });

    return { layers: parsedLayers, textNodes: parsedTexts };
  }, [sanitizedSvg]);

  const mutateSvg = (mutator: (svgEl: SVGSVGElement) => void) => {
    const doc = new DOMParser().parseFromString(sanitizedSvg, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) return;
    mutator(svgEl);
    const serialized = new XMLSerializer().serializeToString(svgEl);
    setRawSvg(DOMPurify.sanitize(serialized, { USE_PROFILES: { svg: true } }));
  };

  const toggleLayerVisibility = (layerIndex: number) => {
    mutateSvg((svgEl) => {
      const gEls = Array.from(svgEl.children).filter((el) => el.tagName.toLowerCase() === 'g');
      const target = gEls[layerIndex];
      if (!target) return;
      const isHidden = target.getAttribute('display') === 'none';
      if (isHidden) target.removeAttribute('display');
      else target.setAttribute('display', 'none');
    });
  };

  const moveLayer = (layerIndex: number, direction: -1 | 1) => {
    mutateSvg((svgEl) => {
      const gEls = Array.from(svgEl.children).filter((el) => el.tagName.toLowerCase() === 'g');
      const targetIdx = layerIndex + direction;
      if (targetIdx < 0 || targetIdx >= gEls.length) return;
      const a = gEls[layerIndex];
      const b = gEls[targetIdx];
      if (direction === -1) {
        svgEl.insertBefore(a, b);
      } else {
        svgEl.insertBefore(b, a);
      }
    });
  };

  const recolorLayer = (layerIndex: number, color: string) => {
    mutateSvg((svgEl) => {
      const gEls = Array.from(svgEl.children).filter((el) => el.tagName.toLowerCase() === 'g');
      const target = gEls[layerIndex];
      if (!target) return;
      target.setAttribute('fill', color);
      target.querySelectorAll('rect, circle, path, polygon, text').forEach((child) => {
        const currentFill = child.getAttribute('fill');
        if (currentFill && !currentFill.startsWith('url(')) {
          child.setAttribute('fill', color);
        }
      });
    });
  };

  const updateTextNode = (textIndex: number, newText: string, newColor?: string) => {
    mutateSvg((svgEl) => {
      const tEls = Array.from(svgEl.querySelectorAll('text'));
      const target = tEls[textIndex];
      if (!target) return;
      target.textContent = newText;
      if (newColor) target.setAttribute('fill', newColor);
    });
  };

  const handleGenerateAiSvg = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await ownerFetch('/api/admin/generate-layered-svg', ownerToken, {
        method: 'POST',
        body: JSON.stringify({ prompt, aspectRatio: '16:9' }),
      });
      const data = await parseJsonSafe<{ svgMarkup?: string; error?: string }>(res);
      if (!res.ok || !data?.svgMarkup) {
        setError(data?.error || 'Failed to generate layered SVG');
      } else {
        setRawSvg(DOMPurify.sanitize(data.svgMarkup, { USE_PROFILES: { svg: true } }));
      }
    } catch {
      setError('Request failed while generating layered SVG.');
    } finally {
      setGenerating(false);
    }
  };

  const handleExportSvg = () => {
    const blob = new Blob([sanitizedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'apple-tampa-banner-layered.svg';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveToHero = async () => {
    setSavingBanner(true);
    try {
      await onApplyToHeroBanner(sanitizedSvg);
    } finally {
      setSavingBanner(false);
    }
  };

  return (
    <div className="liquid-glass rounded-3xl p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white flex items-center gap-2">
            <Layers className="w-5 h-5 text-sky-600" />
            <span>
              {lang === 'es'
                ? 'Estudio de Capas SVG Editables (Nano Banana 3)'
                : 'Editable SVG Layer Studio (Nano Banana 3)'}
            </span>
          </h3>
          <p className="text-xs text-zinc-500">
            {lang === 'es'
              ? 'Genera gráficos vectoriales por capas o edita la plantilla actual: activa/reordena grupos <g>, cambia textos y colores, y publica en el banner.'
              : 'Generate layered vectors or edit the active canvas: toggle/reorder <g> groups, edit live text copy, restyle colors, and publish to hero.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRawSvg(STARTER_LIQUID_BANNER_SVG)}
            className="px-3 py-2 rounded-xl liquid-glass-subtle text-xs font-semibold cursor-pointer"
          >
            {lang === 'es' ? 'Cargar Plantilla Base' : 'Load Base Template'}
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl liquid-glass-subtle text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .svg</span>
          </button>
          <button
            type="button"
            disabled={savingBanner}
            onClick={handleSaveToHero}
            className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold cursor-pointer"
          >
            {savingBanner
              ? '...'
              : lang === 'es'
                ? 'Publicar en Banner Hero'
                : 'Publish to Hero Banner'}
          </button>
        </div>
      </div>

      {/* Nano Banana 3 Generation Bar */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Prompt for Nano Banana 3 layered SVG..."
          className="flex-1 px-4 py-2.5 rounded-xl liquid-glass-subtle text-xs text-zinc-950 dark:text-white"
        />
        <button
          type="button"
          disabled={generating}
          onClick={handleGenerateAiSvg}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold whitespace-nowrap cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>
            {generating
              ? lang === 'es'
                ? 'Generando capas...'
                : 'Generating layers...'
              : lang === 'es'
                ? 'Generar SVG con IA'
                : 'Generate AI Layered SVG'}
          </span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Live Preview + Layer & Text Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-zinc-950 aspect-[2/1] flex items-center justify-center">
          <div
            className="w-full h-full [&>svg]:w-full [&>svg]:h-full [&>svg]:object-contain"
            dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
          />
        </div>

        <div className="lg:col-span-5 space-y-4">
          {/* <g> Layers */}
          <div className="p-4 rounded-2xl liquid-glass-subtle space-y-2.5">
            <p className="text-xs font-bold text-zinc-950 dark:text-white flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              <span>{lang === 'es' ? 'Capas (<g>)' : 'Layers (<g>)'}</span>
            </p>
            {layers.length === 0 ? (
              <p className="text-xs text-zinc-500">No &lt;g&gt; layers detected.</p>
            ) : (
              layers.map((layer) => (
                <div
                  key={`${layer.id}-${layer.index}`}
                  className="flex items-center justify-between gap-2 text-xs p-2 rounded-xl bg-black/5 dark:bg-white/5"
                >
                  <span className="font-medium truncate flex-1">{layer.id}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <label className="inline-flex items-center cursor-pointer" title="Restyle color">
                      <Palette className="w-3.5 h-3.5 mr-1 text-zinc-500" />
                      <input
                        type="color"
                        value={layer.fill}
                        onChange={(e) => recolorLayer(layer.index, e.target.value)}
                        className="w-5 h-5 p-0 border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => moveLayer(layer.index, -1)}
                      className="p-1 hover:bg-black/10 rounded cursor-pointer"
                      title="Move down"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveLayer(layer.index, 1)}
                      className="p-1 hover:bg-black/10 rounded cursor-pointer"
                      title="Move up"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleLayerVisibility(layer.index)}
                      className="p-1 hover:bg-black/10 rounded cursor-pointer"
                      title="Toggle visibility"
                    >
                      {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-zinc-400" />}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Live <text> copy editor */}
          <div className="p-4 rounded-2xl liquid-glass-subtle space-y-2.5">
            <p className="text-xs font-bold text-zinc-950 dark:text-white flex items-center gap-1.5">
              <TypeIcon className="w-3.5 h-3.5" />
              <span>{lang === 'es' ? 'Textos Editables (<text>)' : 'Editable Copy (<text>)'}</span>
            </p>
            {textNodes.map((tn) => (
              <div key={tn.index} className="flex items-center gap-2">
                <input
                  type="text"
                  value={tn.text}
                  onChange={(e) => updateTextNode(tn.index, e.target.value)}
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-white/10 text-xs"
                />
                <input
                  type="color"
                  value={tn.fill}
                  onChange={(e) => updateTextNode(tn.index, tn.text, e.target.value)}
                  className="w-6 h-6 p-0 border-0 bg-transparent cursor-pointer"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
