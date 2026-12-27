/**
 * Hub Olympos V6.3 — Adaptador Lazy Chart.js (Tree-Shaken)
 * Registra apenas BarController, BarElement, DoughnutController, ArcElement,
 * CategoryScale, LinearScale, Tooltip e Legend sob demanda.
 */
import type { Chart as ChartInstance } from 'chart.js';

export interface HorizontalBarDataset {
  label: string;
  data: number[];
  backgroundColor: string;
}

export interface HorizontalBarChartConfig {
  labels: string[];
  datasets: HorizontalBarDataset[];
  ariaLabel: string;
}

export interface DoughnutChartConfig {
  labels: string[];
  values: number[];
  colors: string[];
  ariaLabel: string;
}

export interface LineChartDataset {
  label: string;
  data: Array<number | null>;
  borderColor: string;
  backgroundColor?: string;
}

export interface LineChartConfig {
  labels: string[];
  datasets: LineChartDataset[];
  ariaLabel: string;
  yMin?: number;
  yMax?: number;
}

export interface ScatterPoint {
  x: number;
  y: number;
  label: string;
}

export interface ScatterChartConfig {
  points: ScatterPoint[];
  datasetLabel: string;
  xLabel: string;
  yLabel: string;
  pointColor: string;
  ariaLabel: string;
}

let registered = false;
const activeCharts = new WeakMap<HTMLElement, ChartInstance>();

async function ensureChartModule() {
  const mod = await import('chart.js');
  if (!registered) {
    mod.Chart.register(
      mod.BarController,
      mod.BarElement,
      mod.DoughnutController,
      mod.ArcElement,
      mod.LineController,
      mod.LineElement,
      mod.PointElement,
      mod.ScatterController,
      mod.CategoryScale,
      mod.LinearScale,
      mod.Tooltip,
      mod.Legend,
    );
    registered = true;
  }
  return mod.Chart;
}

export function destroyChartInContainer(container: HTMLElement | null): void {
  if (!container) return;
  const prev = activeCharts.get(container);
  if (prev) {
    try {
      prev.destroy();
    } catch {
      // ignora
    }
    activeCharts.delete(container);
  }
}

function getThemeColors() {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') {
    return { textColor: '#0f172a', gridColor: 'rgba(148, 163, 184, 0.25)' };
  }
  const style = getComputedStyle(document.documentElement);
  const textColor = style.getPropertyValue('--text-main').trim() || '#0f172a';
  const gridColor = style.getPropertyValue('--border-color').trim() || 'rgba(148, 163, 184, 0.25)';
  return { textColor, gridColor };
}

export async function renderHorizontalBarChart(
  container: HTMLElement | null,
  config: HorizontalBarChartConfig,
): Promise<boolean> {
  if (!container || typeof document === 'undefined') return false;
  if (!config.labels.length) {
    destroyChartInContainer(container);
    return false;
  }

  try {
    const ChartCtor = await ensureChartModule();
    destroyChartInContainer(container);

    const svgEl = container.querySelector('svg');
    if (svgEl) {
      svgEl.setAttribute('aria-hidden', 'true');
      svgEl.style.display = 'none';
    }

    let canvasWrap = container.querySelector('.olympos-chart-canvas-wrap') as HTMLElement | null;
    if (!canvasWrap) {
      canvasWrap = document.createElement('div');
      canvasWrap.className = 'olympos-chart-canvas-wrap';
      container.prepend(canvasWrap);
    }
    const heightPx = Math.max(210, config.labels.length * 36 + 50);
    canvasWrap.style.height = `${heightPx}px`;
    canvasWrap.replaceChildren();

    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', config.ariaLabel);
    canvasWrap.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      if (svgEl) {
        svgEl.removeAttribute('aria-hidden');
        svgEl.style.display = '';
      }
      canvasWrap.remove();
      return false;
    }

    const { textColor, gridColor } = getThemeColors();
    const chart = new ChartCtor(ctx, {
      type: 'bar',
      data: {
        labels: config.labels,
        datasets: config.datasets.map((ds) => ({
          label: ds.label,
          data: ds.data,
          backgroundColor: ds.backgroundColor,
          borderRadius: 6,
          barThickness: 18,
        })),
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: config.datasets.length > 1,
            labels: { color: textColor },
          },
          tooltip: {
            enabled: true,
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: { precision: 0, color: textColor },
            grid: { color: gridColor },
          },
          y: {
            ticks: { color: textColor },
            grid: { display: false },
          },
        },
      },
    });

    activeCharts.set(container, chart);
    return true;
  } catch {
    return false;
  }
}

export async function renderDoughnutChart(
  container: HTMLElement | null,
  config: DoughnutChartConfig,
): Promise<boolean> {
  if (!container || typeof document === 'undefined') return false;
  const total = config.values.reduce((acc, n) => acc + Number(n || 0), 0);
  if (total <= 0) {
    destroyChartInContainer(container);
    container.replaceChildren();
    return false;
  }

  try {
    const ChartCtor = await ensureChartModule();
    destroyChartInContainer(container);

    container.replaceChildren();
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', config.ariaLabel);
    container.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      container.replaceChildren();
      return false;
    }

    const { textColor } = getThemeColors();
    const chart = new ChartCtor(ctx, {
      type: 'doughnut',
      data: {
        labels: config.labels,
        datasets: [
          {
            data: config.values,
            backgroundColor: config.colors,
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: {
          legend: {
            position: 'right',
            labels: {
              color: textColor,
              boxWidth: 12,
              font: { size: 11 },
            },
          },
        },
      },
    });

    activeCharts.set(container, chart);
    return true;
  } catch {
    return false;
  }
}

export async function renderLineChart(
  container: HTMLElement | null,
  config: LineChartConfig,
): Promise<boolean> {
  if (!container || typeof document === 'undefined') return false;
  if (!config.labels.length || !config.datasets.length) {
    destroyChartInContainer(container);
    container.replaceChildren();
    return false;
  }

  try {
    const ChartCtor = await ensureChartModule();
    destroyChartInContainer(container);
    container.replaceChildren();

    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', config.ariaLabel);
    container.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      container.replaceChildren();
      return false;
    }

    const { textColor, gridColor } = getThemeColors();
    const chart = new ChartCtor(ctx, {
      type: 'line',
      data: {
        labels: config.labels,
        datasets: config.datasets.map((ds) => ({
          label: ds.label,
          data: ds.data,
          borderColor: ds.borderColor,
          backgroundColor: ds.backgroundColor || ds.borderColor,
          spanGaps: false,
          tension: 0.2,
          pointRadius: 5,
          pointHoverRadius: 7,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: textColor } },
          tooltip: { enabled: true },
        },
        scales: {
          x: {
            ticks: { color: textColor },
            grid: { display: false },
          },
          y: {
            min: config.yMin,
            max: config.yMax,
            ticks: { color: textColor },
            grid: { color: gridColor },
          },
        },
      },
    });

    activeCharts.set(container, chart);
    return true;
  } catch {
    return false;
  }
}

export async function renderScatterChart(
  container: HTMLElement | null,
  config: ScatterChartConfig,
): Promise<boolean> {
  if (!container || typeof document === 'undefined') return false;
  if (!config.points.length) {
    destroyChartInContainer(container);
    container.replaceChildren();
    return false;
  }

  try {
    const ChartCtor = await ensureChartModule();
    destroyChartInContainer(container);
    container.replaceChildren();

    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', config.ariaLabel);
    container.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      container.replaceChildren();
      return false;
    }

    const { textColor, gridColor } = getThemeColors();
    const chart = new ChartCtor(ctx, {
      type: 'scatter',
      data: {
        datasets: [
          {
            label: config.datasetLabel,
            data: config.points.map((p) => ({ x: p.x, y: p.y })),
            backgroundColor: config.pointColor,
            pointRadius: 7,
            pointHoverRadius: 9,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: textColor } },
          tooltip: {
            callbacks: {
              label(ctxItem) {
                const pt = config.points[ctxItem.dataIndex];
                if (!pt) return '';
                return `${pt.label}: ${pt.x} chamado(s) • ${pt.y}%`;
              },
            },
          },
        },
        scales: {
          x: {
            title: { display: true, text: config.xLabel, color: textColor },
            beginAtZero: true,
            ticks: { precision: 0, color: textColor },
            grid: { color: gridColor },
          },
          y: {
            title: { display: true, text: config.yLabel, color: textColor },
            min: 0,
            max: 100,
            ticks: { color: textColor },
            grid: { color: gridColor },
          },
        },
      },
    });

    activeCharts.set(container, chart);
    return true;
  } catch {
    return false;
  }
}
