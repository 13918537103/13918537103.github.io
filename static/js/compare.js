/* 小哆说量化 — 策略对比页 */

renderTabBar('compare');

let compareChart = null;
let strategies = [];
let curves = [];
let benchmarks = {};
let compareRange = 'all';

function renderCompareChart(range) {
    if (!curves.length) return;
    const filtered = curves.map(c => filterCurveByRange(c, range));
    const longest = filtered.reduce((a, b) => a.length >= b.length ? a : b);
    const dates = longest.map(d => d.date);

    const series = filtered.map((c, i) => ({
        name: strategies[i].short_name,
        color: STRATEGY_COLORS[strategies[i].id],
        width: 2.2,
        data: alignToDates(c, dates),
    }));
    for (const [key, info] of Object.entries(benchmarks)) {
        series.push({
            name: info.name,
            color: BENCH_COLORS[key] || '#78909C',
            width: 1.3, dashed: true,
            data: alignToDates(info.data, dates),
        });
    }
    if (!compareChart) compareChart = echarts.init(document.getElementById('compareChart'));
    compareChart.setOption(navChartOption(dates, series), true);
}

function setCompareRange(range) {
    compareRange = range;
    document.querySelectorAll('.time-btn').forEach(b =>
        b.classList.toggle('active', b.dataset.range === range));
    renderCompareChart(range);
}

window.addEventListener('resize', () => { if (compareChart) compareChart.resize(); });
// 断点切换（移动↔PC）后按新主题重绘
window.matchMedia('(min-width: 900px)').addEventListener('change', () => renderCompareChart(compareRange));

(async () => {
    try {
        const manifest = await fetchManifest();
        strategies = manifest.strategies;

        document.querySelector('#compareTable tbody').innerHTML = strategies.map(s => {
            const st = s.stats;
            return `<tr>
                <td><span class="ct-dot" style="background:${STRATEGY_COLORS[s.id]}"></span>${s.short_name}</td>
                <td class="${returnClass(st.ann_return)}">${formatPercent(st.ann_return, 1)}</td>
                <td>${formatNumber(st.sharpe, 2)}</td>
                <td class="negative">${formatPercent(-st.max_drawdown, 1)}</td>
                <td>${formatPercent(st.win_rate, 1)}</td>
            </tr>`;
        }).join('');

        document.getElementById('featureCards').innerHTML = strategies.map(s => `
            <a class="feature-card" href="/static/strategy.html?s=${s.id}">
                <div class="fc-name" style="color:${STRATEGY_COLORS[s.id]}">${s.name}</div>
                <div class="fc-row"><span>标的</span><b>${s.asset_type} · ${s.stats.universe_label || '--'}</b></div>
                <div class="fc-row"><span>节奏</span><b>${s.cadence}</b></div>
                <div class="fc-row"><span>累计收益</span><b class="${returnClass(s.stats.total_return)}">${signPrefix(s.stats.total_return)}${formatPercent(s.stats.total_return, 0)}</b></div>
            </a>`).join('');

        [curves, benchmarks] = await Promise.all([
            Promise.all(strategies.map(s => fetchAPI(`/api/${s.id}/nav-curve`))),
            fetchAPI('/api/benchmarks'),
        ]);
        renderCompareChart('all');
    } catch (e) {
        document.querySelector('#compareTable tbody').innerHTML =
            '<tr><td colspan="5" class="loading">数据加载失败</td></tr>';
        console.error(e);
    }
})();