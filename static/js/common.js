/* 小哆说量化 — 公共工具 */

const API_BASE = '';
const STATIC_DATA = '/static/data';

/* API路径 → 静态JSON路径映射（纯静态部署无API进程，直接读文件） */
const API_FILE_MAP = {
    'stats': 'stats.json',
    'nav-curve': 'nav_curve.json',
    'today': 'today_signal.json',
    'history': 'history_signals.json',
    'drawdown': 'drawdown.json',
    'groups': 'groups.json',
    'factor-meta': 'factor_meta.json',
};

function apiToStatic(path) {
    const [p, query] = path.split('?');
    const seg = p.replace(/^\/api\//, '').split('/');
    let file = null;
    if (seg[0] === 'manifest') file = 'manifest.json';
    else if (seg[0] === 'benchmarks') file = 'benchmarks.json';
    else if (seg.length === 1 && API_FILE_MAP[seg[0]]) file = `etf_rotation/${API_FILE_MAP[seg[0]]}`;
    else if (seg.length >= 2 && API_FILE_MAP[seg[1]]) file = `${seg[0]}/${API_FILE_MAP[seg[1]]}`;
    if (!file) return null;
    const days = query ? parseInt(new URLSearchParams(query).get('days')) : NaN;
    return { url: `${STATIC_DATA}/${file}`, days: Number.isFinite(days) ? days : null };
}

async function fetchAPI(path) {
    // 静态JSON优先（兼容纯静态部署），失败再回退API进程
    const st = apiToStatic(path);
    if (st) {
        try {
            const res = await fetch(st.url, { cache: 'no-cache' });
            if (res.ok) {
                const data = await res.json();
                return st.days ? data.slice(0, st.days) : data;
            }
        } catch (e) { /* 回退API */ }
    }
    const res = await fetch(`${API_BASE}${path}`);
    if (!res.ok) throw new Error(`API ${path} failed: ${res.status}`);
    return res.json();
}

function formatPercent(value, digits = 2) {
    if (value === null || value === undefined) return '--';
    return (value * 100).toFixed(digits) + '%';
}

function formatNumber(value, digits = 2) {
    if (value === null || value === undefined) return '--';
    return value.toFixed(digits);
}

function returnClass(value) {
    if (value === null || value === undefined) return '';
    return value >= 0 ? 'positive' : 'negative';
}

function signPrefix(value) {
    if (value === null || value === undefined) return '';
    return value >= 0 ? '+' : '';
}

function getParam(name, fallback = null) {
    const v = new URLSearchParams(location.search).get(name);
    return v === null ? fallback : v;
}

/* ── 策略注册表 ─────────────────────────────────────────────── */

const STRATEGY_COLORS = {
    etf_rotation: '#C5A55A',
    gtht_multifactor: '#4FC3F7',
    style_rotation: '#AB47BC',
};
const BENCH_COLORS = { hs300: '#78909C', zz500: '#26A69A' };

let _manifestPromise = null;
function fetchManifest() {
    if (!_manifestPromise) _manifestPromise = fetchAPI('/api/manifest');
    return _manifestPromise;
}

function badgeClass(state) {
    if (state === '防守') return 'badge badge-defense';
    if (state === '空仓') return 'badge badge-cash';
    return 'badge badge-holding';
}

function badgeHTML(state) {
    return `<span class="${badgeClass(state)}">${state || '持仓中'}</span>`;
}

/* ── 净值叠加图（首页/对比页/策略净值tab共用） ───────────────── */

function filterCurveByRange(data, range) {
    if (range === 'all' || !data.length) return data;
    const now = new Date(data[data.length - 1].date);
    const cutoff = new Date(now);
    cutoff.setFullYear(cutoff.getFullYear() - parseInt(range));
    const cutoffStr = cutoff.toISOString().slice(0, 10);
    return data.filter(d => d.date >= cutoffStr);
}

/* 把一条净值曲线对齐到给定日期轴，并按轴上首个有效点归一化 */
function alignToDates(data, dates) {
    const map = new Map(data.map(d => [d.date, d.nav]));
    let base = null;
    return dates.map(d => {
        const v = map.get(d);
        if (v === null || v === undefined) return null;
        if (base === null) base = v;
        return +(v / base).toFixed(6);
    });
}

/* 图表主题：PC浅色 / 移动深色 */
function isPCLayout() { return window.matchMedia('(min-width: 900px)').matches; }

function chartTheme() {
    return isPCLayout()
        ? { split: '#e5e7eb', axis: '#d1d5db', label: '#6b7280', legend: '#6b7280',
            tipBg: '#1f2937', tipBorder: '#374151', tipText: '#f9fafb' }
        : { split: '#1A1A2E', axis: '#2A2A3E', label: '#5A5A6A', legend: '#8A8A9A',
            tipBg: '#1A1A2E', tipBorder: '#2A2A3E', tipText: '#F0E6D2' };
}

/* series: [{name, color, data(值数组), dashed, area, width}] */
function navChartOption(dates, series) {
    const T = chartTheme();
    return {
        backgroundColor: 'transparent',
        tooltip: {
            trigger: 'axis',
            backgroundColor: T.tipBg,
            borderColor: T.tipBorder,
            textStyle: { color: T.tipText, fontSize: 12 },
            formatter: function(params) {
                let html = `<div style="font-size:11px;color:#8A8A9A;margin-bottom:4px">${params[0].axisValue}</div>`;
                for (const p of params) {
                    if (p.value === null || p.value === undefined) continue;
                    const val = (+p.value).toFixed(4);
                    html += `<div style="display:flex;align-items:center;gap:6px;margin:2px 0">
                        <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color}"></span>
                        <span style="flex:1">${p.seriesName}</span>
                        <span style="font-weight:600">${val}</span>
                    </div>`;
                }
                return html;
            },
        },
        legend: {
            data: series.map(s => s.name),
            bottom: 0,
            textStyle: { color: T.legend, fontSize: 11 },
            itemWidth: 16, itemHeight: 2,
        },
        grid: { left: 50, right: 16, top: 16, bottom: 56 },
        xAxis: {
            type: 'category', data: dates, boundaryGap: false,
            axisLine: { lineStyle: { color: T.axis } },
            axisLabel: { color: T.label, fontSize: 10, formatter: v => v.slice(2, 7) },
            axisTick: { show: false },
        },
        yAxis: {
            type: 'log',
            min: v => +(v.min * 0.95).toFixed(4),
            axisLine: { show: false },
            splitLine: { lineStyle: { color: T.split } },
            axisLabel: { color: T.label, fontSize: 10 },
        },
        series: series.map(s => ({
            name: s.name, type: 'line', data: s.data, smooth: true,
            showSymbol: false, sampling: 'lttb',
            lineStyle: { width: s.width || 2, color: s.color, type: s.dashed ? 'dashed' : 'solid' },
            itemStyle: { color: s.color },
            areaStyle: s.area ? { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                colorStops: [{ offset: 0, color: s.color + '4D' },
                             { offset: 1, color: s.color + '05' }] } } : undefined,
        })),
    };
}

/* 底部导航（首页/策略/对比/关于） */
function renderTabBar(active) {
    const items = [
        { key: 'home', href: '/static/index.html', icon: '🏠', label: '首页' },
        { key: 'course', href: '/static/course.html', icon: '🎓', label: '课程' },
        { key: 'strategy', href: '/static/strategy.html', icon: '🎯', label: '策略' },
        { key: 'compare', href: '/static/compare.html', icon: '⚖️', label: '对比' },
        { key: 'about', href: '/static/about.html', icon: '💡', label: '关于' },
    ];
    const nav = document.querySelector('.tab-bar');
    if (!nav) return;
    nav.innerHTML = items.map(it =>
        `<a href="${it.href}" class="tab-item ${it.key === active ? 'active' : ''}">
            <span class="tab-icon">${it.icon}</span>${it.label}
        </a>`).join('');
}